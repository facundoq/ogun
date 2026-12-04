use image::{DynamicImage, codecs::jpeg::JpegEncoder};
use lopdf::{Document, Object, ObjectId, Stream, dictionary};
use ogun_common::{BinaryOutput, OgunError, Result};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::io::{Cursor, Write};
use zip::{ZipWriter, write::SimpleFileOptions};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfInfo {
    pub version: String,
    pub page_count: usize,
    pub encrypted: bool,
    pub file_size: usize,
}

fn save_doc(doc: &mut Document) -> Result<Vec<u8>> {
    let mut buf = Vec::new();
    doc.save_to(&mut buf)
        .map_err(|e| OgunError::Processing(format!("Failed to write PDF: {e}")))?;
    Ok(buf)
}

pub fn inspect_pdf(bytes: &[u8]) -> Result<PdfInfo> {
    let doc = Document::load_mem(bytes)
        .map_err(|e| OgunError::UnsupportedFormat(format!("Failed to parse PDF: {e}")))?;
    Ok(PdfInfo {
        version: doc.version.clone(),
        page_count: doc.get_pages().len(),
        encrypted: doc.is_encrypted(),
        file_size: bytes.len(),
    })
}

/// Merge multiple PDF files into a single PDF document preserving page order.
pub fn merge_pdfs(inputs: &[&[u8]]) -> Result<BinaryOutput> {
    if inputs.is_empty() {
        return Err(OgunError::InvalidInput(
            "Provide at least one PDF to merge".to_string(),
        ));
    }

    let mut max_id = 1u32;
    let mut documents_pages: BTreeMap<ObjectId, Object> = BTreeMap::new();
    let mut documents_objects: BTreeMap<ObjectId, Object> = BTreeMap::new();
    let mut merged = Document::with_version("1.5");

    for (idx, raw) in inputs.iter().enumerate() {
        let mut doc = Document::load_mem(raw).map_err(|e| {
            OgunError::UnsupportedFormat(format!("Failed to load PDF #{}: {e}", idx + 1))
        })?;
        doc.renumber_objects_with(max_id);
        max_id = doc.max_id + 1;

        for (_, object_id) in doc.get_pages() {
            if let Ok(obj) = doc.get_object(object_id).cloned() {
                documents_pages.insert(object_id, obj);
            }
        }
        documents_objects.extend(doc.objects);
    }

    let mut catalog_object: Option<(ObjectId, Object)> = None;
    let mut pages_object: Option<(ObjectId, Object)> = None;

    for (object_id, object) in documents_objects {
        match object.type_name().unwrap_or(b"") {
            b"Catalog" => {
                if catalog_object.is_none() {
                    catalog_object = Some((object_id, object));
                }
            }
            b"Pages" => {
                if let Ok(dict) = object.as_dict() {
                    let mut dict = dict.clone();
                    if let Some((_, Object::Dictionary(prev))) = &pages_object {
                        dict.extend(prev);
                    }
                    pages_object = Some((
                        pages_object
                            .as_ref()
                            .map(|(id, _)| *id)
                            .unwrap_or(object_id),
                        Object::Dictionary(dict),
                    ));
                }
            }
            b"Page" | b"Outlines" | b"Outline" => {}
            _ => {
                merged.objects.insert(object_id, object);
            }
        }
    }

    let (pages_id, pages_obj) = pages_object
        .ok_or_else(|| OgunError::Processing("Merged PDFs missing Pages root".to_string()))?;
    let (catalog_id, catalog_obj) = catalog_object
        .ok_or_else(|| OgunError::Processing("Merged PDFs missing Catalog root".to_string()))?;

    let mut page_refs = Vec::with_capacity(documents_pages.len());
    for (page_id, mut page_obj) in documents_pages {
        if let Ok(dict) = page_obj.as_dict_mut() {
            dict.set("Parent", pages_id);
        }
        merged.objects.insert(page_id, page_obj);
        page_refs.push(Object::Reference(page_id));
    }

    let mut pages_dict = pages_obj
        .as_dict()
        .map_err(|_| OgunError::Processing("Invalid Pages dictionary".to_string()))?
        .clone();
    pages_dict.set("Count", page_refs.len() as u32);
    pages_dict.set("Kids", Object::Array(page_refs.clone()));
    merged
        .objects
        .insert(pages_id, Object::Dictionary(pages_dict));

    let mut catalog_dict = catalog_obj
        .as_dict()
        .map_err(|_| OgunError::Processing("Invalid Catalog dictionary".to_string()))?
        .clone();
    catalog_dict.set("Pages", pages_id);
    catalog_dict.remove(b"Outlines");
    merged
        .objects
        .insert(catalog_id, Object::Dictionary(catalog_dict));

    merged.trailer.set("Root", catalog_id);
    merged.max_id = merged.objects.len() as u32;
    merged.renumber_objects();
    merged.compress();

    let out = save_doc(&mut merged)?;
    Ok(BinaryOutput::new(out, "application/pdf", "pdf")
        .with_stat("pageCount", page_refs.len())
        .with_stat("mergedFiles", inputs.len()))
}

fn parse_page_range(spec: &str, total: u32) -> Result<Vec<u32>> {
    let mut keep = Vec::new();
    for part in spec.split(',') {
        let p = part.trim();
        if p.is_empty() {
            continue;
        }
        if let Some((a, b)) = p.split_once('-') {
            let start: u32 = a
                .trim()
                .parse()
                .map_err(|_| OgunError::InvalidInput(format!("Invalid page number '{a}'")))?;
            let end: u32 = b
                .trim()
                .parse()
                .map_err(|_| OgunError::InvalidInput(format!("Invalid page number '{b}'")))?;
            if start == 0 || end > total || start > end {
                return Err(OgunError::InvalidInput(format!(
                    "Page range {start}-{end} out of bounds (1..={total})"
                )));
            }
            keep.extend(start..=end);
        } else {
            let n: u32 = p
                .parse()
                .map_err(|_| OgunError::InvalidInput(format!("Invalid page number '{p}'")))?;
            if n == 0 || n > total {
                return Err(OgunError::InvalidInput(format!(
                    "Page {n} out of bounds (1..={total})"
                )));
            }
            keep.push(n);
        }
    }
    if keep.is_empty() {
        return Err(OgunError::InvalidInput("No pages selected".to_string()));
    }
    Ok(keep)
}

/// Extract a subset of 1-based pages (e.g. `"1-2,4"`) from a PDF.
pub fn split_pdf(bytes: &[u8], range_spec: &str) -> Result<BinaryOutput> {
    let mut doc = Document::load_mem(bytes)
        .map_err(|e| OgunError::UnsupportedFormat(format!("Failed to parse PDF: {e}")))?;
    let total = doc.get_pages().len() as u32;
    let keep = parse_page_range(range_spec, total)?;

    let to_delete: Vec<u32> = (1..=total).filter(|p| !keep.contains(p)).collect();
    if !to_delete.is_empty() {
        doc.delete_pages(&to_delete);
    }
    doc.prune_objects();
    doc.compress();
    let out = save_doc(&mut doc)?;
    Ok(BinaryOutput::new(out, "application/pdf", "pdf")
        .with_stat("inputBytes", bytes.len())
        .with_stat("pageCount", keep.len()))
}

/// Rotate every page in a PDF by `degrees` (90, 180, or 270).
pub fn rotate_pdf(bytes: &[u8], degrees: i64) -> Result<BinaryOutput> {
    let deg = degrees.rem_euclid(360);
    if !matches!(deg, 0 | 90 | 180 | 270) {
        return Err(OgunError::InvalidInput(
            "PDF rotation must be 0, 90, 180, or 270 degrees".to_string(),
        ));
    }
    let mut doc = Document::load_mem(bytes)
        .map_err(|e| OgunError::UnsupportedFormat(format!("Failed to parse PDF: {e}")))?;
    let pages = doc.get_pages();
    for page_id in pages.values() {
        if let Ok(Object::Dictionary(dict)) = doc.get_object_mut(*page_id) {
            let current = dict
                .get(b"Rotate")
                .ok()
                .and_then(|o| o.as_i64().ok())
                .unwrap_or(0);
            dict.set("Rotate", (current + deg) % 360);
        }
    }
    let out = save_doc(&mut doc)?;
    Ok(BinaryOutput::new(out, "application/pdf", "pdf")
        .with_stat("inputBytes", bytes.len())
        .with_stat("pageCount", pages.len()))
}

/// Compress PDF streams and prune unreferenced objects.
pub fn compress_pdf(bytes: &[u8]) -> Result<BinaryOutput> {
    let mut doc = Document::load_mem(bytes)
        .map_err(|e| OgunError::UnsupportedFormat(format!("Failed to parse PDF: {e}")))?;
    doc.prune_objects();
    doc.compress();
    let out = save_doc(&mut doc)?;
    Ok(BinaryOutput::new(out, "application/pdf", "pdf")
        .with_stat("inputBytes", bytes.len())
        .with_stat("pageCount", doc.get_pages().len()))
}

/// Stamp page numbers and/or a watermark onto every page of a PDF.
pub fn stamp_pdf(
    bytes: &[u8],
    watermark: Option<&str>,
    page_numbers: bool,
) -> Result<BinaryOutput> {
    let mut doc = Document::load_mem(bytes)
        .map_err(|e| OgunError::UnsupportedFormat(format!("Failed to parse PDF: {e}")))?;

    let font_id = doc.add_object(dictionary! {
        "Type" => "Font",
        "Subtype" => "Type1",
        "BaseFont" => "Helvetica-Bold",
    });

    let pages: Vec<(u32, ObjectId)> = doc.get_pages().into_iter().collect();
    let total = pages.len();

    for (page_num, page_id) in pages {
        let mut ops = String::from("q\n");
        if let Some(wm) = watermark
            && !wm.trim().is_empty()
        {
            let clean = wm.replace(['(', ')', '\\'], "");
            ops.push_str(&format!(
                "0.75 0.75 0.75 rg BT /F_OGUN 36 Tf 0.707 0.707 -0.707 0.707 140 280 Tm ({clean}) Tj ET\n"
            ));
        }
        if page_numbers {
            ops.push_str(&format!(
                "0.3 0.3 0.3 rg BT /F_OGUN 10 Tf 1 0 0 1 280 24 Tm (Page {page_num} / {total}) Tj ET\n"
            ));
        }
        ops.push_str("Q\n");

        let stream_id = doc.add_object(Stream::new(dictionary! {}, ops.into_bytes()));

        // Attach /F_OGUN font and append stream to page /Contents
        if let Ok(Object::Dictionary(page_dict)) = doc.get_object_mut(page_id) {
            match page_dict.get_mut(b"Resources") {
                Ok(Object::Dictionary(res)) => {
                    if let Ok(Object::Dictionary(fonts)) = res.get_mut(b"Font") {
                        fonts.set("F_OGUN", font_id);
                    } else {
                        res.set("Font", dictionary! { "F_OGUN" => font_id });
                    }
                }
                _ => {
                    page_dict.set(
                        "Resources",
                        dictionary! { "Font" => dictionary! { "F_OGUN" => font_id } },
                    );
                }
            }

            let new_contents = match page_dict.get(b"Contents").ok().cloned() {
                Some(Object::Array(mut arr)) => {
                    arr.push(Object::Reference(stream_id));
                    Object::Array(arr)
                }
                Some(Object::Reference(existing)) => Object::Array(vec![
                    Object::Reference(existing),
                    Object::Reference(stream_id),
                ]),
                _ => Object::Reference(stream_id),
            };
            page_dict.set("Contents", new_contents);
        }
    }

    doc.compress();
    let out = save_doc(&mut doc)?;
    Ok(BinaryOutput::new(out, "application/pdf", "pdf")
        .with_stat("inputBytes", bytes.len())
        .with_stat("pageCount", total))
}

/// Extract embedded JPEG/image XObject streams from a PDF into a downloadable `.zip`.
pub fn extract_pdf_images(bytes: &[u8]) -> Result<BinaryOutput> {
    let doc = Document::load_mem(bytes)
        .map_err(|e| OgunError::UnsupportedFormat(format!("Failed to parse PDF: {e}")))?;

    let mut cursor = Cursor::new(Vec::new());
    let mut extracted = 0usize;
    {
        let mut zip = ZipWriter::new(&mut cursor);
        let opts =
            SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);

        for (id, obj) in &doc.objects {
            if let Object::Stream(stream) = obj {
                let is_img = stream
                    .dict
                    .get(b"Subtype")
                    .ok()
                    .and_then(|o| o.as_name().ok())
                    .map(|n| n == b"Image")
                    .unwrap_or(false);
                if !is_img {
                    continue;
                }
                let filter = stream
                    .dict
                    .get(b"Filter")
                    .ok()
                    .and_then(|o| o.as_name().ok())
                    .unwrap_or(b"");
                if filter == b"DCTDecode" {
                    extracted += 1;
                    zip.start_file(format!("image_{}_{}.jpg", extracted, id.0), opts)
                        .map_err(|e| OgunError::Processing(e.to_string()))?;
                    zip.write_all(&stream.content)?;
                }
            }
        }
        zip.finish()
            .map_err(|e| OgunError::Processing(e.to_string()))?;
    }

    Ok(
        BinaryOutput::new(cursor.into_inner(), "application/zip", "zip")
            .with_stat("extractedImages", extracted),
    )
}

/// Bundle 1..N PNG/JPEG/WebP/GIF images into a single multi-page PDF document (A4 portrait or Fit).
pub fn images_to_pdf(images: &[&[u8]], fit_page: bool) -> Result<BinaryOutput> {
    if images.is_empty() {
        return Err(OgunError::InvalidInput(
            "Provide at least one image".to_string(),
        ));
    }

    let mut doc = Document::with_version("1.5");
    let pages_id = doc.new_object_id();
    let mut kids = Vec::with_capacity(images.len());

    for (idx, raw) in images.iter().enumerate() {
        let dyn_img = image::load_from_memory(raw).map_err(|e| {
            OgunError::UnsupportedFormat(format!("Failed to decode image #{}: {e}", idx + 1))
        })?;
        let rgb = dyn_img.to_rgb8();
        let (iw, ih) = rgb.dimensions();

        let mut jpg = Cursor::new(Vec::new());
        JpegEncoder::new_with_quality(&mut jpg, 88)
            .encode_image(&DynamicImage::ImageRgb8(rgb))
            .map_err(|e| OgunError::Processing(format!("JPEG encode failed: {e}")))?;
        let jpg_bytes = jpg.into_inner();

        let img_id = doc.add_object(Stream::new(
            dictionary! {
                "Type" => "XObject",
                "Subtype" => "Image",
                "Width" => iw as i64,
                "Height" => ih as i64,
                "ColorSpace" => "DeviceRGB",
                "BitsPerComponent" => 8,
                "Filter" => "DCTDecode",
            },
            jpg_bytes,
        ));

        let (page_w, page_h, draw_w, draw_h, ox, oy) = if fit_page {
            (
                f64::from(iw),
                f64::from(ih),
                f64::from(iw),
                f64::from(ih),
                0.0,
                0.0,
            )
        } else {
            // A4 in points: 595 x 842 with 36pt margin
            let pw = 595.0;
            let ph = 842.0;
            let max_w = pw - 72.0;
            let max_h = ph - 72.0;
            let scale = (max_w / f64::from(iw)).min(max_h / f64::from(ih));
            let dw = f64::from(iw) * scale;
            let dh = f64::from(ih) * scale;
            (pw, ph, dw, dh, (pw - dw) * 0.5, (ph - dh) * 0.5)
        };

        let content_ops = format!("q {draw_w:.2} 0 0 {draw_h:.2} {ox:.2} {oy:.2} cm /Im0 Do Q\n");
        let content_id = doc.add_object(Stream::new(dictionary! {}, content_ops.into_bytes()));

        let page_id = doc.add_object(dictionary! {
            "Type" => "Page",
            "Parent" => pages_id,
            "MediaBox" => vec![0.into(), 0.into(), (page_w as i64).into(), (page_h as i64).into()],
            "Resources" => dictionary! {
                "XObject" => dictionary! { "Im0" => img_id },
            },
            "Contents" => content_id,
        });
        kids.push(Object::Reference(page_id));
    }

    doc.objects.insert(
        pages_id,
        Object::Dictionary(dictionary! {
            "Type" => "Pages",
            "Kids" => kids.clone(),
            "Count" => kids.len() as i64,
        }),
    );

    let catalog_id = doc.add_object(dictionary! {
        "Type" => "Catalog",
        "Pages" => pages_id,
    });
    doc.trailer.set("Root", catalog_id);
    doc.compress();

    let out = save_doc(&mut doc)?;
    Ok(BinaryOutput::new(out, "application/pdf", "pdf").with_stat("pageCount", kids.len()))
}

/// Unlock/decrypt a password-protected PDF (RC4/AES supported by lopdf).
pub fn unlock_pdf(bytes: &[u8], password: &str) -> Result<BinaryOutput> {
    let mut doc = Document::load_mem(bytes)
        .map_err(|e| OgunError::UnsupportedFormat(format!("Failed to parse PDF: {e}")))?;
    if doc.is_encrypted() {
        doc.decrypt(password)
            .map_err(|e| OgunError::InvalidInput(format!("Could not unlock PDF: {e}")))?;
    }
    doc.trailer.remove(b"Encrypt");
    let out = save_doc(&mut doc)?;
    Ok(BinaryOutput::new(out, "application/pdf", "pdf")
        .with_stat("pageCount", doc.get_pages().len()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_png() -> Vec<u8> {
        let img = image::RgbaImage::from_pixel(24, 24, image::Rgba([234, 88, 12, 255]));
        let mut buf = Cursor::new(Vec::new());
        DynamicImage::ImageRgba8(img)
            .write_to(&mut buf, image::ImageFormat::Png)
            .unwrap();
        buf.into_inner()
    }

    #[test]
    fn img_to_pdf_merge_split_rotate_stamp_and_extract_images_work() {
        let png = sample_png();
        let pdf1 = images_to_pdf(&[&png], false).unwrap();
        let pdf2 = images_to_pdf(&[&png, &png], true).unwrap();

        assert_eq!(inspect_pdf(&pdf1.bytes).unwrap().page_count, 1);
        assert_eq!(inspect_pdf(&pdf2.bytes).unwrap().page_count, 2);

        let merged = merge_pdfs(&[&pdf1.bytes, &pdf2.bytes]).unwrap();
        assert_eq!(inspect_pdf(&merged.bytes).unwrap().page_count, 3);

        let split = split_pdf(&merged.bytes, "1,3").unwrap();
        assert_eq!(inspect_pdf(&split.bytes).unwrap().page_count, 2);

        let rotated = rotate_pdf(&split.bytes, 90).unwrap();
        let stamped = stamp_pdf(&rotated.bytes, Some("CONFIDENTIAL"), true).unwrap();
        assert_eq!(inspect_pdf(&stamped.bytes).unwrap().page_count, 2);

        let imgs = extract_pdf_images(&merged.bytes).unwrap();
        assert_eq!(imgs.stats["extractedImages"], serde_json::json!(3));
    }
}
