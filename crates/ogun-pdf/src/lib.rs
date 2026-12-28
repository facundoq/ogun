//! Local PDF inspection, merging, splitting, rotation, compression, stamping, image extraction, and unlocking.
//!
//! # Examples
//!
//! ```
//! use ogun_pdf::inspect_pdf;
//!
//! let err = inspect_pdf(b"not a pdf");
//! assert!(err.is_err());
//! # Ok::<(), ogun_common::OgunError>(())
//! ```

use image::{DynamicImage, codecs::jpeg::JpegEncoder};
use lopdf::{Document, Object, ObjectId, Stream, dictionary};
use ogun_common::{BinaryOutput, OgunError, Result};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashSet};
use std::io::{Cursor, Write};
use zip::{ZipWriter, write::SimpleFileOptions};

/// Dimensions of a single PDF page in PostScript points (`1/72` in).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfPageSize {
    /// Page width in PostScript points (`1/72` in).
    pub width: f64,
    /// Page height in PostScript points (`1/72` in).
    pub height: f64,
}

/// Version, page count, encryption flag, byte size, and page dimensions for a PDF.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfInfo {
    /// Format or protocol version string.
    pub version: String,
    /// Total number of pages in the PDF.
    pub page_count: usize,
    /// Whether the PDF contains an `/Encrypt` dictionary.
    pub encrypted: bool,
    /// Total input file size in bytes.
    pub file_size: usize,
    /// Dimensions of each page in points.
    pub page_sizes: Vec<PdfPageSize>,
}

/// Normalized page placement options for stamping an image onto a PDF page.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfImageStampOptions {
    /// 1-based page number to stamp the image onto
    pub page: u32,
    /// Normalized left edge position (0.0 = left, 1.0 = right)
    pub x_ratio: f64,
    /// Normalized top edge position (0.0 = top, 1.0 = bottom)
    pub y_ratio: f64,
    /// Normalized width relative to the visible page width (0.02..=1.0)
    pub width_ratio: f64,
}

fn save_doc(doc: &mut Document) -> Result<Vec<u8>> {
    // Normalize binary_mark so PDFs whose line-2 comment contains ASCII bytes (< 128)
    // never fail lopdf's ISO 19005 validation on save ("Invalid binary mark").
    if doc.binary_mark.len() < 4 || !doc.binary_mark.iter().all(|&b| b >= 128) {
        doc.binary_mark = vec![0xE2, 0xE3, 0xCF, 0xD3];
    }
    doc.trailer.remove(b"Prev");
    doc.trailer.remove(b"XRefStm");
    doc.trailer.remove(b"DecodeParms");
    let mut buf = Vec::new();
    doc.save_to(&mut buf)
        .map_err(|e| OgunError::Processing(format!("Failed to write PDF: {e}")))?;
    Ok(buf)
}

/// Parses a PDF buffer and returns version, page count, encryption status, and page sizes.
pub fn inspect_pdf(bytes: &[u8]) -> Result<PdfInfo> {
    let doc = Document::load_mem(bytes)
        .map_err(|e| OgunError::UnsupportedFormat(format!("Failed to parse PDF: {e}")))?;
    let pages = doc.get_pages();
    let mut page_sizes = Vec::with_capacity(pages.len());
    for page_id in pages.values() {
        let (x0, y0, x1, y1) = get_page_box(&doc, *page_id);
        let raw_w = (x1 - x0).max(1.0);
        let raw_h = (y1 - y0).max(1.0);
        let rot = get_page_rotation(&doc, *page_id);
        let (width, height) = if matches!(rot, 90 | 270) {
            (raw_h, raw_w)
        } else {
            (raw_w, raw_h)
        };
        page_sizes.push(PdfPageSize { width, height });
    }
    Ok(PdfInfo {
        version: doc.version.clone(),
        page_count: pages.len(),
        encrypted: doc.is_encrypted(),
        file_size: bytes.len(),
        page_sizes,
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
                        pages_object.as_ref().map_or(object_id, |(id, _)| *id),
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

fn escape_pdf_literal(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for ch in text.chars() {
        match ch {
            '\\' => out.push_str("\\\\"),
            '(' => out.push_str("\\("),
            ')' => out.push_str("\\)"),
            '\x20'..='\x7e' => out.push(ch),
            '\u{00a0}'..='\u{00ff}' => out.push_str(&format!("\\{:03o}", ch as u32)),
            _ => out.push(' '),
        }
    }
    out
}

fn pdf_number(obj: &Object) -> Option<f64> {
    match obj {
        Object::Real(v) => Some(f64::from(*v)),
        Object::Integer(v) => Some(*v as f64),
        _ => None,
    }
}

fn parse_pdf_rect(doc: &Document, obj: &Object) -> Option<(f64, f64, f64, f64)> {
    let resolved = match obj {
        Object::Reference(id) => doc.get_object(*id).ok()?,
        other => other,
    };
    let arr = resolved.as_array().ok()?;
    if arr.len() < 4 {
        return None;
    }
    let x0 = pdf_number(&arr[0])?;
    let y0 = pdf_number(&arr[1])?;
    let x1 = pdf_number(&arr[2])?;
    let y1 = pdf_number(&arr[3])?;
    Some((x0.min(x1), y0.min(y1), x0.max(x1), y0.max(y1)))
}

fn get_page_box(doc: &Document, page_id: ObjectId) -> (f64, f64, f64, f64) {
    let mut seen = HashSet::new();
    let mut current = Some(page_id);
    while let Some(id) = current {
        if !seen.insert(id) {
            break;
        }
        let Ok(dict) = doc.get_dictionary(id) else {
            break;
        };
        if let Ok(crop) = dict.get(b"CropBox")
            && let Some(rect) = parse_pdf_rect(doc, crop)
        {
            return rect;
        }
        if let Ok(media) = dict.get(b"MediaBox")
            && let Some(rect) = parse_pdf_rect(doc, media)
        {
            return rect;
        }
        current = dict.get(b"Parent").and_then(Object::as_reference).ok();
    }
    (0.0, 0.0, 595.0, 842.0)
}

fn get_page_rotation(doc: &Document, page_id: ObjectId) -> i64 {
    let mut seen = HashSet::new();
    let mut current = Some(page_id);
    while let Some(id) = current {
        if !seen.insert(id) {
            break;
        }
        let Ok(dict) = doc.get_dictionary(id) else {
            break;
        };
        if let Ok(rot) = dict.get(b"Rotate")
            && let Ok(deg) = rot.as_i64()
        {
            return deg.rem_euclid(360);
        }
        current = dict.get(b"Parent").and_then(Object::as_reference).ok();
    }
    0
}

fn register_xobject_in_dict(xobjs: &mut lopdf::Dictionary, xobj_id: ObjectId) -> String {
    if !xobjs.has(b"Im_OGUN_SIGN") {
        xobjs.set("Im_OGUN_SIGN", xobj_id);
        return "Im_OGUN_SIGN".to_string();
    }
    let mut idx = 1usize;
    loop {
        let candidate = format!("Im_OGUN_SIGN_{idx}");
        if !xobjs.has(candidate.as_bytes()) {
            xobjs.set(candidate.as_str(), xobj_id);
            return candidate;
        }
        idx += 1;
    }
}

fn attach_xobject_to_resources_dict(
    doc: &mut Document,
    res_owner: ResourceTarget,
    page_id: ObjectId,
    xobj_id: ObjectId,
) -> String {
    let indirect_xobj_dict_id = match &res_owner {
        ResourceTarget::Indirect(res_id) => doc
            .get_dictionary(*res_id)
            .ok()
            .and_then(|res| res.get(b"XObject").ok())
            .and_then(|o| o.as_reference().ok())
            .filter(|xid| doc.get_dictionary(*xid).is_ok()),
        ResourceTarget::DirectOnNode(node_id) => doc
            .get_dictionary(*node_id)
            .ok()
            .and_then(|node| node.get(b"Resources").ok())
            .and_then(|o| o.as_dict().ok())
            .and_then(|res| res.get(b"XObject").ok())
            .and_then(|o| o.as_reference().ok())
            .filter(|xid| doc.get_dictionary(*xid).is_ok()),
        ResourceTarget::None => None,
    };

    if let Some(xobj_dict_id) = indirect_xobj_dict_id
        && let Ok(xobjs) = doc.get_dictionary_mut(xobj_dict_id)
    {
        return register_xobject_in_dict(xobjs, xobj_id);
    }

    match res_owner {
        ResourceTarget::Indirect(res_id) => {
            if let Ok(res) = doc.get_dictionary_mut(res_id) {
                if let Ok(Object::Dictionary(xobjs)) = res.get_mut(b"XObject") {
                    return register_xobject_in_dict(xobjs, xobj_id);
                }
                res.set("XObject", dictionary! { "Im_OGUN_SIGN" => xobj_id });
                return "Im_OGUN_SIGN".to_string();
            }
        }
        ResourceTarget::DirectOnNode(node_id) => {
            if let Ok(node) = doc.get_dictionary_mut(node_id)
                && let Ok(Object::Dictionary(res)) = node.get_mut(b"Resources")
            {
                if let Ok(Object::Dictionary(xobjs)) = res.get_mut(b"XObject") {
                    return register_xobject_in_dict(xobjs, xobj_id);
                }
                res.set("XObject", dictionary! { "Im_OGUN_SIGN" => xobj_id });
                return "Im_OGUN_SIGN".to_string();
            }
        }
        ResourceTarget::None => {}
    }

    if let Ok(page_dict) = doc.get_dictionary_mut(page_id) {
        page_dict.set(
            "Resources",
            dictionary! { "XObject" => dictionary! { "Im_OGUN_SIGN" => xobj_id } },
        );
    }
    "Im_OGUN_SIGN".to_string()
}

fn register_font_in_dict(fonts: &mut lopdf::Dictionary, font_id: ObjectId) -> String {
    for (name, val) in fonts.iter() {
        if *val == Object::Reference(font_id)
            && let Ok(s) = std::str::from_utf8(name)
            && s.starts_with("F_OGUN")
        {
            return s.to_string();
        }
    }
    if !fonts.has(b"F_OGUN") {
        fonts.set("F_OGUN", font_id);
        return "F_OGUN".to_string();
    }
    let mut idx = 1usize;
    loop {
        let candidate = format!("F_OGUN_{idx}");
        if !fonts.has(candidate.as_bytes()) {
            fonts.set(candidate.as_str(), font_id);
            return candidate;
        }
        idx += 1;
    }
}

#[derive(Clone, Copy)]
enum ResourceTarget {
    Indirect(ObjectId),
    DirectOnNode(ObjectId),
    None,
}

fn find_page_resource_target(doc: &Document, page_id: ObjectId) -> ResourceTarget {
    let mut seen = HashSet::new();
    let mut current = Some(page_id);
    while let Some(id) = current {
        if !seen.insert(id) {
            break;
        }
        let Ok(dict) = doc.get_dictionary(id) else {
            break;
        };
        if let Ok(res) = dict.get(b"Resources") {
            match res {
                Object::Reference(res_id) if doc.get_dictionary(*res_id).is_ok() => {
                    return ResourceTarget::Indirect(*res_id);
                }
                Object::Dictionary(_) => {
                    return ResourceTarget::DirectOnNode(id);
                }
                _ => {}
            }
        }
        current = dict.get(b"Parent").and_then(Object::as_reference).ok();
    }
    ResourceTarget::None
}

fn attach_font_to_resources_dict(
    doc: &mut Document,
    res_owner: ResourceTarget,
    page_id: ObjectId,
    font_id: ObjectId,
) -> String {
    // First determine if /Font inside the target /Resources is an indirect reference.
    let indirect_font_dict_id = match &res_owner {
        ResourceTarget::Indirect(res_id) => doc
            .get_dictionary(*res_id)
            .ok()
            .and_then(|res| res.get(b"Font").ok())
            .and_then(|o| o.as_reference().ok())
            .filter(|fid| doc.get_dictionary(*fid).is_ok()),
        ResourceTarget::DirectOnNode(node_id) => doc
            .get_dictionary(*node_id)
            .ok()
            .and_then(|node| node.get(b"Resources").ok())
            .and_then(|o| o.as_dict().ok())
            .and_then(|res| res.get(b"Font").ok())
            .and_then(|o| o.as_reference().ok())
            .filter(|fid| doc.get_dictionary(*fid).is_ok()),
        ResourceTarget::None => None,
    };

    if let Some(font_dict_id) = indirect_font_dict_id
        && let Ok(fonts) = doc.get_dictionary_mut(font_dict_id)
    {
        return register_font_in_dict(fonts, font_id);
    }

    match res_owner {
        ResourceTarget::Indirect(res_id) => {
            if let Ok(res) = doc.get_dictionary_mut(res_id) {
                if let Ok(Object::Dictionary(fonts)) = res.get_mut(b"Font") {
                    return register_font_in_dict(fonts, font_id);
                }
                res.set("Font", dictionary! { "F_OGUN" => font_id });
                return "F_OGUN".to_string();
            }
        }
        ResourceTarget::DirectOnNode(node_id) => {
            if let Ok(node) = doc.get_dictionary_mut(node_id)
                && let Ok(Object::Dictionary(res)) = node.get_mut(b"Resources")
            {
                if let Ok(Object::Dictionary(fonts)) = res.get_mut(b"Font") {
                    return register_font_in_dict(fonts, font_id);
                }
                res.set("Font", dictionary! { "F_OGUN" => font_id });
                return "F_OGUN".to_string();
            }
        }
        ResourceTarget::None => {}
    }

    if let Ok(page_dict) = doc.get_dictionary_mut(page_id) {
        page_dict.set(
            "Resources",
            dictionary! { "Font" => dictionary! { "F_OGUN" => font_id } },
        );
    }
    "F_OGUN".to_string()
}

fn collect_existing_content_streams(doc: &Document, page_id: ObjectId) -> Vec<Object> {
    let Ok(page_dict) = doc.get_dictionary(page_id) else {
        return Vec::new();
    };
    let Ok(contents) = page_dict.get(b"Contents") else {
        return Vec::new();
    };
    match contents {
        Object::Array(arr) => arr.clone(),
        Object::Reference(ref_id) => match doc.get_object(*ref_id) {
            Ok(Object::Array(arr)) => arr.clone(),
            Ok(Object::Null) => Vec::new(),
            _ => vec![Object::Reference(*ref_id)],
        },
        Object::Null => Vec::new(),
        other => vec![other.clone()],
    }
}

/// Stamp page numbers and/or a watermark onto every page of a PDF without disturbing existing
/// fonts, resources, content streams, or graphics state.
pub fn stamp_pdf(
    bytes: &[u8],
    watermark: Option<&str>,
    page_numbers: bool,
) -> Result<BinaryOutput> {
    let mut doc = Document::load_mem(bytes)
        .map_err(|e| OgunError::UnsupportedFormat(format!("Failed to parse PDF: {e}")))?;

    if doc.is_encrypted() {
        doc.decrypt("").map_err(|_| {
            OgunError::InvalidInput(
                "PDF is password-protected; unlock it first before watermarking".to_string(),
            )
        })?;
        doc.trailer.remove(b"Encrypt");
    }

    let wm_clean = watermark
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(escape_pdf_literal);

    let pages: Vec<(u32, ObjectId)> = doc.get_pages().into_iter().collect();
    let total = pages.len();

    if wm_clean.is_none() && !page_numbers {
        let out = save_doc(&mut doc)?;
        return Ok(BinaryOutput::new(out, "application/pdf", "pdf")
            .with_stat("inputBytes", bytes.len())
            .with_stat("pageCount", total));
    }

    let font_id = doc.add_object(dictionary! {
        "Type" => "Font",
        "Subtype" => "Type1",
        "BaseFont" => "Helvetica-Bold",
        "Encoding" => "WinAnsiEncoding",
    });

    // Shared stream that saves the graphics state before existing page contents run.
    let q_stream_id = doc.add_object(Stream::new(dictionary! {}, b"q\n".to_vec()));

    for (page_num, page_id) in pages {
        let res_target = find_page_resource_target(&doc, page_id);
        let font_name = attach_font_to_resources_dict(&mut doc, res_target, page_id, font_id);

        let (x0, y0, x1, y1) = get_page_box(&doc, page_id);
        let width = (x1 - x0).max(100.0);
        let height = (y1 - y0).max(100.0);

        let existing_contents = collect_existing_content_streams(&doc, page_id);

        let mut ops = String::new();
        if !existing_contents.is_empty() {
            ops.push_str("\nQ\n");
        }
        ops.push_str("q\n");

        if let Some(ref clean) = wm_clean {
            let font_size = (width.min(height) * 0.06).clamp(18.0, 48.0);
            let approx_w = (clean.len() as f64) * font_size * 0.55;
            let cos45 = std::f64::consts::FRAC_1_SQRT_2;
            let cx = (approx_w * 0.5).mul_add(-cos45, width.mul_add(0.5, x0));
            let cy = (approx_w * 0.5).mul_add(-cos45, height.mul_add(0.5, y0));
            ops.push_str(&format!(
                "0.75 0.75 0.75 rg BT /{font_name} {font_size:.1} Tf {cos45:.4} {cos45:.4} -{cos45:.4} {cos45:.4} {cx:.2} {cy:.2} Tm ({clean}) Tj ET\n"
            ));
        }

        if page_numbers {
            let label = format!("Page {page_num} / {total}");
            let px = (label.len() as f64)
                .mul_add(-5.2, width)
                .max(16.0)
                .mul_add(0.5, x0);
            let py = y0 + 24.0;
            ops.push_str(&format!(
                "0.3 0.3 0.3 rg BT /{font_name} 10 Tf 1 0 0 1 {px:.2} {py:.2} Tm ({label}) Tj ET\n"
            ));
        }

        ops.push_str("Q\n");

        let mut stamp_stream = Stream::new(dictionary! {}, ops.into_bytes());
        let _ = stamp_stream.compress();
        let stream_id = doc.add_object(stamp_stream);

        if let Ok(page_dict) = doc.get_dictionary_mut(page_id) {
            if existing_contents.is_empty() {
                page_dict.set("Contents", Object::Reference(stream_id));
            } else {
                let mut new_contents = Vec::with_capacity(existing_contents.len() + 2);
                new_contents.push(Object::Reference(q_stream_id));
                new_contents.extend(existing_contents);
                new_contents.push(Object::Reference(stream_id));
                page_dict.set("Contents", Object::Array(new_contents));
            }
        }
    }

    let out = save_doc(&mut doc)?;
    Ok(BinaryOutput::new(out, "application/pdf", "pdf")
        .with_stat("inputBytes", bytes.len())
        .with_stat("pageCount", total))
}

fn sanitize_image_prefix(prefix: Option<&str>) -> String {
    let raw = prefix.unwrap_or("").trim();
    let base = raw
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or("")
        .strip_suffix(".pdf")
        .or_else(|| {
            raw.rsplit(['/', '\\'])
                .next()
                .unwrap_or("")
                .strip_suffix(".PDF")
        })
        .unwrap_or_else(|| raw.rsplit(['/', '\\']).next().unwrap_or(""));
    let cleaned: String = base
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            c if c.is_control() => '_',
            c => c,
        })
        .collect();
    let trimmed = cleaned.trim().trim_matches('.');
    if trimmed.is_empty() {
        "image".to_string()
    } else {
        trimmed.to_string()
    }
}

/// Extract embedded JPEG/image XObject streams from a PDF into a downloadable `.zip`,
/// naming images after `prefix` when provided.
pub fn extract_pdf_images_with_prefix(bytes: &[u8], prefix: Option<&str>) -> Result<BinaryOutput> {
    let doc = Document::load_mem(bytes)
        .map_err(|e| OgunError::UnsupportedFormat(format!("Failed to parse PDF: {e}")))?;

    let mut image_streams: Vec<&[u8]> = Vec::new();
    for obj in doc.objects.values() {
        if let Object::Stream(stream) = obj {
            let is_img = stream
                .dict
                .get(b"Subtype")
                .ok()
                .and_then(|o| o.as_name().ok())
                .is_some_and(|n| n == b"Image");
            if !is_img {
                continue;
            }
            let is_dct = match stream.dict.get(b"Filter") {
                Ok(Object::Name(n)) => n == b"DCTDecode",
                Ok(Object::Array(arr)) => arr
                    .iter()
                    .any(|item| matches!(item, Object::Name(n) if n == b"DCTDecode")),
                _ => false,
            };
            if is_dct {
                image_streams.push(&stream.content);
            }
        }
    }

    let base = sanitize_image_prefix(prefix);
    let total = image_streams.len();
    if total == 0 {
        return Ok(
            BinaryOutput::new(Vec::new(), "application/zip", "zip").with_stat("extractedImages", 0)
        );
    }
    let mut cursor = Cursor::new(Vec::new());
    {
        let mut zip = ZipWriter::new(&mut cursor);
        let opts =
            SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);

        for (idx, content) in image_streams.into_iter().enumerate() {
            let entry_name = if total == 1 {
                format!("{base}.jpg")
            } else {
                format!("{base}_{}.jpg", idx + 1)
            };
            zip.start_file(entry_name, opts)
                .map_err(|e| OgunError::Processing(e.to_string()))?;
            zip.write_all(content)?;
        }
        zip.finish()
            .map_err(|e| OgunError::Processing(e.to_string()))?;
    }

    Ok(
        BinaryOutput::new(cursor.into_inner(), "application/zip", "zip")
            .with_stat("extractedImages", total),
    )
}

/// Extract embedded JPEG/image XObject streams from a PDF into a downloadable `.zip`.
pub fn extract_pdf_images(bytes: &[u8]) -> Result<BinaryOutput> {
    extract_pdf_images_with_prefix(bytes, None)
}

/// Bundle 1..N PNG/JPEG/WebP/GIF images into a single multi-page PDF document (A4 portrait or Fit).
pub fn images_to_pdf(images: &[&[u8]], fit_page: bool) -> Result<BinaryOutput> {
    images_to_pdf_with_page_sizes(images, fit_page, None)
}

/// Bundle 1..N PNG/JPEG/WebP/GIF images into a multi-page PDF, optionally specifying each page's
/// physical `(width_pt, height_pt)` MediaBox so high-DPI rasterized pages preserve true print size.
pub fn images_to_pdf_with_page_sizes(
    images: &[&[u8]],
    fit_page: bool,
    page_sizes_pt: Option<&[(f64, f64)]>,
) -> Result<BinaryOutput> {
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
                "Width" => i64::from(iw),
                "Height" => i64::from(ih),
                "ColorSpace" => "DeviceRGB",
                "BitsPerComponent" => 8,
                "Filter" => "DCTDecode",
            },
            jpg_bytes,
        ));

        let custom_size = page_sizes_pt
            .and_then(|sizes| sizes.get(idx).copied())
            .filter(|(pw, ph)| pw.is_finite() && ph.is_finite() && *pw > 0.0 && *ph > 0.0);

        let (page_w, page_h, draw_w, draw_h, ox, oy) = if let Some((pw, ph)) = custom_size {
            (pw, ph, pw, ph, 0.0, 0.0)
        } else if fit_page {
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
            "MediaBox" => vec![
                0.into(),
                0.into(),
                (page_w.round().max(1.0) as i64).into(),
                (page_h.round().max(1.0) as i64).into(),
            ],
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

/// Place an image (such as a signature or stamp, with full alpha transparency support)
/// at a specified normalized position and width on a given 1-based PDF page.
pub fn stamp_image_on_pdf(
    pdf_bytes: &[u8],
    image_bytes: &[u8],
    options: &PdfImageStampOptions,
) -> Result<BinaryOutput> {
    if !options.x_ratio.is_finite()
        || !options.y_ratio.is_finite()
        || !options.width_ratio.is_finite()
    {
        return Err(OgunError::InvalidInput(
            "Position and size values must be finite numbers".to_string(),
        ));
    }

    let mut doc = Document::load_mem(pdf_bytes)
        .map_err(|e| OgunError::UnsupportedFormat(format!("Failed to parse PDF: {e}")))?;

    if doc.is_encrypted() {
        doc.decrypt("").map_err(|_| {
            OgunError::InvalidInput(
                "PDF is password-protected; unlock it first before signing".to_string(),
            )
        })?;
        doc.trailer.remove(b"Encrypt");
    }

    let pages = doc.get_pages();
    let total = pages.len();
    let Some(&page_id) = pages.get(&options.page) else {
        return Err(OgunError::InvalidInput(format!(
            "Page {} is out of bounds (1..={total})",
            options.page
        )));
    };

    let dyn_img = image::load_from_memory(image_bytes)
        .map_err(|e| OgunError::UnsupportedFormat(format!("Failed to decode image: {e}")))?;
    let rgba = dyn_img.to_rgba8();
    let (iw, ih) = rgba.dimensions();
    if iw == 0 || ih == 0 {
        return Err(OgunError::InvalidInput(
            "Image dimensions must be greater than zero".to_string(),
        ));
    }

    let has_alpha = rgba.pixels().any(|p| p.0[3] < 255);
    let img_id = if has_alpha {
        let pixel_count = (iw as usize) * (ih as usize);
        let mut rgb_raw = Vec::with_capacity(pixel_count * 3);
        let mut alpha_raw = Vec::with_capacity(pixel_count);
        for p in rgba.pixels() {
            rgb_raw.extend_from_slice(&p.0[..3]);
            alpha_raw.push(p.0[3]);
        }

        let mut smask_stream = Stream::new(
            dictionary! {
                "Type" => "XObject",
                "Subtype" => "Image",
                "Width" => i64::from(iw),
                "Height" => i64::from(ih),
                "ColorSpace" => "DeviceGray",
                "BitsPerComponent" => 8,
            },
            alpha_raw,
        );
        let _ = smask_stream.compress();
        let smask_id = doc.add_object(smask_stream);

        let mut img_stream = Stream::new(
            dictionary! {
                "Type" => "XObject",
                "Subtype" => "Image",
                "Width" => i64::from(iw),
                "Height" => i64::from(ih),
                "ColorSpace" => "DeviceRGB",
                "BitsPerComponent" => 8,
                "SMask" => smask_id,
            },
            rgb_raw,
        );
        let _ = img_stream.compress();
        doc.add_object(img_stream)
    } else {
        let rgb = dyn_img.to_rgb8();
        let mut jpg = Cursor::new(Vec::new());
        JpegEncoder::new_with_quality(&mut jpg, 92)
            .encode_image(&DynamicImage::ImageRgb8(rgb))
            .map_err(|e| OgunError::Processing(format!("JPEG encode failed: {e}")))?;
        doc.add_object(Stream::new(
            dictionary! {
                "Type" => "XObject",
                "Subtype" => "Image",
                "Width" => i64::from(iw),
                "Height" => i64::from(ih),
                "ColorSpace" => "DeviceRGB",
                "BitsPerComponent" => 8,
                "Filter" => "DCTDecode",
            },
            jpg.into_inner(),
        ))
    };

    let res_target = find_page_resource_target(&doc, page_id);
    let xobj_name = attach_xobject_to_resources_dict(&mut doc, res_target, page_id, img_id);

    let (x0, y0, x1, y1) = get_page_box(&doc, page_id);
    let raw_w = (x1 - x0).max(10.0);
    let raw_h = (y1 - y0).max(10.0);
    let rot = get_page_rotation(&doc, page_id);
    let (disp_w, disp_h) = if matches!(rot, 90 | 270) {
        (raw_h, raw_w)
    } else {
        (raw_w, raw_h)
    };

    let width_ratio = options.width_ratio.clamp(0.02, 1.0);
    let mut vw = disp_w * width_ratio;
    let mut vh = vw * (f64::from(ih) / f64::from(iw));
    if vh > disp_h {
        let scale = disp_h / vh;
        vh = disp_h;
        vw *= scale;
    }

    let vx = (options.x_ratio.clamp(0.0, 1.0) * disp_w).clamp(0.0, (disp_w - vw).max(0.0));
    let vy = (options.y_ratio.clamp(0.0, 1.0) * disp_h).clamp(0.0, (disp_h - vh).max(0.0));

    let (a, b, c, d, e, f) = match rot {
        90 => (0.0, vw, -vh, 0.0, x0 + vy + vh, y0 + vx),
        180 => (-vw, 0.0, 0.0, -vh, x1 - vx, y0 + vy + vh),
        270 => (0.0, -vw, vh, 0.0, x1 - vy - vh, y1 - vx),
        _ => (vw, 0.0, 0.0, vh, x0 + vx, y1 - vy - vh),
    };

    let existing_contents = collect_existing_content_streams(&doc, page_id);
    let mut ops = String::new();
    if !existing_contents.is_empty() {
        ops.push_str("\nQ\n");
    }
    ops.push_str(&format!(
        "q\n{a:.2} {b:.2} {c:.2} {d:.2} {e:.2} {f:.2} cm\n/{xobj_name} Do\nQ\n"
    ));

    let mut overlay_stream = Stream::new(dictionary! {}, ops.into_bytes());
    let _ = overlay_stream.compress();
    let overlay_id = doc.add_object(overlay_stream);

    if existing_contents.is_empty() {
        if let Ok(page_dict) = doc.get_dictionary_mut(page_id) {
            page_dict.set("Contents", Object::Reference(overlay_id));
        }
    } else {
        let q_stream_id = doc.add_object(Stream::new(dictionary! {}, b"q\n".to_vec()));
        if let Ok(page_dict) = doc.get_dictionary_mut(page_id) {
            let mut new_contents = Vec::with_capacity(existing_contents.len() + 2);
            new_contents.push(Object::Reference(q_stream_id));
            new_contents.extend(existing_contents);
            new_contents.push(Object::Reference(overlay_id));
            page_dict.set("Contents", Object::Array(new_contents));
        }
    }

    let out = save_doc(&mut doc)?;
    Ok(BinaryOutput::new(out, "application/pdf", "pdf")
        .with_stat("inputBytes", pdf_bytes.len())
        .with_stat("pageCount", total)
        .with_stat("signedPage", options.page)
        .with_stat("hasTransparency", has_alpha))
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

// ── Page Organizer (Reorder, Delete, Duplicate, Rotate, Insert Blank) ──

/// Single page entry instruction for [`organize_pdf`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfPageOp {
    /// 1-based source page number, or `None` to insert a blank A4 page.
    pub page: Option<u32>,
    /// Additional rotation in degrees (multiple of 90) applied to this output page.
    #[serde(default)]
    pub rotate_deg: i64,
}

/// Reorders, deletes, duplicates, rotates individual pages, or inserts blank A4 pages in a PDF.
pub fn organize_pdf(bytes: &[u8], ops: &[PdfPageOp]) -> Result<BinaryOutput> {
    if ops.is_empty() {
        return Err(OgunError::InvalidInput(
            "Provide at least one page operation to organize the PDF".to_string(),
        ));
    }
    let mut doc = Document::load_mem(bytes)
        .map_err(|e| OgunError::UnsupportedFormat(format!("Failed to parse PDF: {e}")))?;
    let pages = doc.get_pages();
    let total = pages.len();
    if total == 0 {
        return Err(OgunError::InvalidInput("PDF contains no pages".to_string()));
    }

    let mut out_doc = Document::with_version(doc.version.clone());
    let pages_root_id = out_doc.new_object_id();
    let mut kids: Vec<Object> = Vec::with_capacity(ops.len());
    let mut max_id = pages_root_id.0;

    // Clone source pages selectively by cloning the doc objects per unique referenced page,
    // simpler and safer: duplicate via merge_pdfs-style object remapping.
    for op in ops {
        out_doc.max_id = max_id;
        match op.page {
            None => {
                let content_id = out_doc.add_object(Stream::new(dictionary! {}, Vec::new()));
                let page_id = out_doc.add_object(dictionary! {
                    "Type" => "Page",
                    "Parent" => pages_root_id,
                    "MediaBox" => vec![0.into(), 0.into(), 595.into(), 842.into()],
                    "Rotate" => op.rotate_deg.rem_euclid(360),
                    "Resources" => dictionary! {},
                    "Contents" => content_id,
                });
                max_id = max_id.max(page_id.0);
                kids.push(Object::Reference(page_id));
            }
            Some(page_num) => {
                let Some(&src_id) = pages.get(&page_num) else {
                    return Err(OgunError::InvalidInput(format!(
                        "Page {page_num} out of range (1..={total})"
                    )));
                };
                // Extract single page cleanly via split_pdf-compatible clone.
                let mut single = doc.clone();
                let keep_nums: Vec<u32> = (1..=total as u32).filter(|&n| n != page_num).collect();
                single.delete_pages(&keep_nums);
                single.prune_objects();
                single.renumber_objects_with(max_id + 1);
                let single_pages = single.get_pages();
                let Some(&cloned_page_id) = single_pages.values().next() else {
                    return Err(OgunError::Processing(format!(
                        "Failed to clone source page {page_num}"
                    )));
                };
                let (x0, y0, x1, y1) = get_page_box(&doc, src_id);
                let base_rot = get_page_rotation(&doc, src_id);
                let new_rot = (base_rot + op.rotate_deg).rem_euclid(360);

                for (obj_id, obj) in single.objects {
                    max_id = max_id.max(obj_id.0);
                    out_doc.objects.insert(obj_id, obj);
                }
                out_doc.max_id = max_id;
                if let Ok(dict) = out_doc.get_dictionary_mut(cloned_page_id) {
                    dict.set("Parent", Object::Reference(pages_root_id));
                    dict.set(
                        "MediaBox",
                        vec![
                            Object::Real(x0 as f32),
                            Object::Real(y0 as f32),
                            Object::Real(x1 as f32),
                            Object::Real(y1 as f32),
                        ],
                    );
                    dict.set("Rotate", Object::Integer(new_rot));
                }
                kids.push(Object::Reference(cloned_page_id));
            }
        }
    }

    out_doc.max_id = max_id;
    let pages_dict = dictionary! {
        "Type" => "Pages",
        "Kids" => kids.clone(),
        "Count" => kids.len() as i64,
    };
    out_doc
        .objects
        .insert(pages_root_id, Object::Dictionary(pages_dict));
    let catalog_id = out_doc.add_object(dictionary! {
        "Type" => "Catalog",
        "Pages" => pages_root_id,
    });
    out_doc.trailer.set("Root", catalog_id);
    // Drop unused intermediate source document borrow lints.
    doc.trailer.remove(b"Encrypt");
    out_doc.compress();
    let out = save_doc(&mut out_doc)?;
    Ok(BinaryOutput::new(out, "application/pdf", "pdf")
        .with_stat("sourcePages", total)
        .with_stat("outputPages", kids.len()))
}

// ── Metadata Inspector, Editor & Privacy Stripper ──

/// Metadata and security/privacy indicators extracted from a PDF.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfMetadataReport {
    /// Document `/Info` Title field.
    pub title: Option<String>,
    /// Document `/Info` Author field.
    pub author: Option<String>,
    /// Document `/Info` Subject field.
    pub subject: Option<String>,
    /// Document `/Info` Keywords field.
    pub keywords: Option<String>,
    /// Document `/Info` Creator application field.
    pub creator: Option<String>,
    /// Document `/Info` Producer field.
    pub producer: Option<String>,
    /// Raw PDF `/CreationDate` string.
    pub creation_date: Option<String>,
    /// Raw PDF `/ModDate` string.
    pub mod_date: Option<String>,
    /// Whether the catalog contains an XMP `/Metadata` stream.
    pub has_xmp_metadata: bool,
    /// Whether the PDF appears to contain JavaScript actions (`/JS` or `/JavaScript`).
    pub has_javascript: bool,
    /// Count of embedded file specifications (`/Filespec` / `/EmbeddedFile`).
    pub embedded_file_count: usize,
    /// Total count of `/Annot` objects across pages.
    pub annotation_count: usize,
    /// Total page count.
    pub page_count: usize,
    /// Whether the PDF contains an `/Encrypt` dictionary.
    pub encrypted: bool,
}

/// Editable fields for [`update_pdf_metadata`].
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfMetadataUpdate {
    /// Replacement Title (`None` leaves unchanged, `Some("")` clears).
    pub title: Option<String>,
    /// Replacement Author.
    pub author: Option<String>,
    /// Replacement Subject.
    pub subject: Option<String>,
    /// Replacement Keywords.
    pub keywords: Option<String>,
    /// Replacement Creator.
    pub creator: Option<String>,
    /// Replacement Producer.
    pub producer: Option<String>,
    /// Whether to also remove catalog XMP `/Metadata`.
    #[serde(default)]
    pub strip_xmp: bool,
}

fn pdf_string_to_rust(obj: &Object) -> Option<String> {
    match obj {
        Object::String(bytes, _) => {
            if bytes.len() >= 2 && bytes[0] == 0xFE && bytes[1] == 0xFF {
                let u16s: Vec<u16> = bytes[2..]
                    .as_chunks::<2>()
                    .0
                    .iter()
                    .copied()
                    .map(u16::from_be_bytes)
                    .collect();
                Some(String::from_utf16_lossy(&u16s))
            } else {
                Some(String::from_utf8_lossy(bytes).into_owned())
            }
        }
        _ => None,
    }
}

fn get_info_field(doc: &Document, info: Option<&lopdf::Dictionary>, key: &[u8]) -> Option<String> {
    let dict = info?;
    let val = dict.get(key).ok()?;
    let resolved = match val {
        Object::Reference(id) => doc.get_object(*id).ok()?,
        other => other,
    };
    pdf_string_to_rust(resolved).filter(|s| !s.is_empty())
}

/// Inspects `/Info`, XMP `/Metadata`, JavaScript, attachments, and annotation counts in a PDF.
pub fn inspect_pdf_metadata(bytes: &[u8]) -> Result<PdfMetadataReport> {
    let doc = Document::load_mem(bytes)
        .map_err(|e| OgunError::UnsupportedFormat(format!("Failed to parse PDF: {e}")))?;
    let info_dict = doc.trailer.get(b"Info").ok().and_then(|o| match o {
        Object::Reference(id) => doc.get_dictionary(*id).ok(),
        Object::Dictionary(d) => Some(d),
        _ => None,
    });
    let has_xmp_metadata = doc.catalog().is_ok_and(|cat| cat.has(b"Metadata"));

    let mut has_javascript = false;
    let mut embedded_file_count = 0usize;
    let mut annotation_count = 0usize;
    for obj in doc.objects.values() {
        let dict = match obj {
            Object::Dictionary(d) => Some(d),
            Object::Stream(s) => Some(&s.dict),
            _ => None,
        };
        let Some(d) = dict else { continue };
        if d.has(b"JS") || d.has(b"JavaScript") {
            has_javascript = true;
        }
        if let Ok(t) = d.get(b"Type").and_then(Object::as_name) {
            if t == b"Filespec" {
                embedded_file_count += 1;
            } else if t == b"Annot" {
                annotation_count += 1;
            }
        }
        if d.has(b"Subtype")
            && let Ok(st) = d.get(b"Subtype").and_then(Object::as_name)
            && st == b"EmbeddedFile"
        {
            embedded_file_count += 1;
        }
    }

    Ok(PdfMetadataReport {
        title: get_info_field(&doc, info_dict, b"Title"),
        author: get_info_field(&doc, info_dict, b"Author"),
        subject: get_info_field(&doc, info_dict, b"Subject"),
        keywords: get_info_field(&doc, info_dict, b"Keywords"),
        creator: get_info_field(&doc, info_dict, b"Creator"),
        producer: get_info_field(&doc, info_dict, b"Producer"),
        creation_date: get_info_field(&doc, info_dict, b"CreationDate"),
        mod_date: get_info_field(&doc, info_dict, b"ModDate"),
        has_xmp_metadata,
        has_javascript,
        embedded_file_count,
        annotation_count,
        page_count: doc.get_pages().len(),
        encrypted: doc.is_encrypted(),
    })
}

fn apply_info_update(dict: &mut lopdf::Dictionary, key: &str, value: Option<&String>) {
    let Some(v) = value else { return };
    if v.trim().is_empty() {
        dict.remove(key.as_bytes());
    } else {
        dict.set(key, Object::string_literal(v.trim()));
    }
}

/// Updates selected `/Info` metadata fields and optionally strips catalog XMP `/Metadata`.
pub fn update_pdf_metadata(bytes: &[u8], update: &PdfMetadataUpdate) -> Result<BinaryOutput> {
    let mut doc = Document::load_mem(bytes)
        .map_err(|e| OgunError::UnsupportedFormat(format!("Failed to parse PDF: {e}")))?;
    let info_id = match doc.trailer.get(b"Info").ok() {
        Some(Object::Reference(id)) if doc.get_dictionary(*id).is_ok() => *id,
        Some(Object::Dictionary(d)) => {
            let cloned = d.clone();
            let id = doc.add_object(Object::Dictionary(cloned));
            doc.trailer.set("Info", Object::Reference(id));
            id
        }
        _ => {
            let id = doc.add_object(dictionary! {});
            doc.trailer.set("Info", Object::Reference(id));
            id
        }
    };
    if let Ok(dict) = doc.get_dictionary_mut(info_id) {
        apply_info_update(dict, "Title", update.title.as_ref());
        apply_info_update(dict, "Author", update.author.as_ref());
        apply_info_update(dict, "Subject", update.subject.as_ref());
        apply_info_update(dict, "Keywords", update.keywords.as_ref());
        apply_info_update(dict, "Creator", update.creator.as_ref());
        apply_info_update(dict, "Producer", update.producer.as_ref());
    }
    if update.strip_xmp
        && let Ok(cat_id) = doc.trailer.get(b"Root").and_then(Object::as_reference)
        && let Ok(cat) = doc.get_dictionary_mut(cat_id)
    {
        cat.remove(b"Metadata");
    }
    let out = save_doc(&mut doc)?;
    Ok(BinaryOutput::new(out, "application/pdf", "pdf")
        .with_stat("pageCount", doc.get_pages().len()))
}

/// Strips `/Info`, catalog XMP `/Metadata`, and `/CreationDate`/`/ModDate` privacy metadata from a PDF.
pub fn strip_pdf_metadata(bytes: &[u8]) -> Result<BinaryOutput> {
    let mut doc = Document::load_mem(bytes)
        .map_err(|e| OgunError::UnsupportedFormat(format!("Failed to parse PDF: {e}")))?;
    let mut removed_info = false;
    if let Some(Object::Reference(id)) = doc.trailer.remove(b"Info") {
        doc.objects.remove(&id);
        removed_info = true;
    } else if doc.trailer.has(b"Info") {
        doc.trailer.remove(b"Info");
        removed_info = true;
    }
    let mut removed_xmp = false;
    if let Ok(cat_id) = doc.trailer.get(b"Root").and_then(Object::as_reference)
        && let Ok(cat) = doc.get_dictionary_mut(cat_id)
        && let Some(meta_obj) = cat.remove(b"Metadata")
    {
        if let Object::Reference(mid) = meta_obj {
            doc.objects.remove(&mid);
        }
        removed_xmp = true;
    }
    doc.prune_objects();
    let out = save_doc(&mut doc)?;
    Ok(BinaryOutput::new(out, "application/pdf", "pdf")
        .with_stat("pageCount", doc.get_pages().len())
        .with_stat("removedInfo", removed_info)
        .with_stat("removedXmp", removed_xmp))
}

// ── Crop Margins & N-Up Sheet Imposition ──

/// Percentage margins trimmed from each edge of every PDF page.
#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfCropMargins {
    /// Percentage trimmed from the top edge (`0.0..45.0`).
    pub top_pct: f64,
    /// Percentage trimmed from the right edge (`0.0..45.0`).
    pub right_pct: f64,
    /// Percentage trimmed from the bottom edge (`0.0..45.0`).
    pub bottom_pct: f64,
    /// Percentage trimmed from the left edge (`0.0..45.0`).
    pub left_pct: f64,
}

/// Crops every page of a PDF by adjusting `/CropBox` and `/MediaBox` using percentage margins.
pub fn crop_pdf(bytes: &[u8], margins: &PdfCropMargins) -> Result<BinaryOutput> {
    let top = margins.top_pct.clamp(0.0, 45.0) / 100.0;
    let right = margins.right_pct.clamp(0.0, 45.0) / 100.0;
    let bottom = margins.bottom_pct.clamp(0.0, 45.0) / 100.0;
    let left = margins.left_pct.clamp(0.0, 45.0) / 100.0;
    if left + right >= 0.9 || top + bottom >= 0.9 {
        return Err(OgunError::InvalidInput(
            "Combined horizontal or vertical crop margins must be less than 90%".to_string(),
        ));
    }
    let mut doc = Document::load_mem(bytes)
        .map_err(|e| OgunError::UnsupportedFormat(format!("Failed to parse PDF: {e}")))?;
    let pages = doc.get_pages();
    let count = pages.len();
    for page_id in pages.values().copied() {
        let (x0, y0, x1, y1) = get_page_box(&doc, page_id);
        let w = (x1 - x0).max(1.0);
        let h = (y1 - y0).max(1.0);
        let nx0 = w.mul_add(left, x0);
        let nx1 = w.mul_add(-right, x1);
        let ny0 = h.mul_add(bottom, y0);
        let ny1 = h.mul_add(-top, y1);
        let rect = vec![
            Object::Real(nx0 as f32),
            Object::Real(ny0 as f32),
            Object::Real(nx1 as f32),
            Object::Real(ny1 as f32),
        ];
        if let Ok(dict) = doc.get_dictionary_mut(page_id) {
            dict.set("CropBox", rect.clone());
            dict.set("MediaBox", rect);
        }
    }
    let out = save_doc(&mut doc)?;
    Ok(BinaryOutput::new(out, "application/pdf", "pdf").with_stat("pageCount", count))
}

fn collect_page_content_bytes(doc: &Document, page_id: ObjectId) -> Vec<u8> {
    let Ok(page_dict) = doc.get_dictionary(page_id) else {
        return Vec::new();
    };
    let Ok(contents) = page_dict.get(b"Contents") else {
        return Vec::new();
    };
    let mut combined = Vec::new();
    let push_stream = |buf: &mut Vec<u8>, id: ObjectId| {
        if let Ok(stream) = doc.get_object(id).and_then(Object::as_stream) {
            let mut decoded = stream.clone();
            if decoded.decompress().is_ok() {
                buf.extend_from_slice(&decoded.content);
            } else {
                buf.extend_from_slice(&stream.content);
            }
            buf.push(b'\n');
        }
    };
    match contents {
        Object::Reference(id) => match doc.get_object(*id) {
            Ok(Object::Array(arr)) => {
                for item in arr {
                    if let Ok(sid) = item.as_reference() {
                        push_stream(&mut combined, sid);
                    }
                }
            }
            Ok(Object::Stream(_)) => push_stream(&mut combined, *id),
            _ => {}
        },
        Object::Array(arr) => {
            for item in arr {
                if let Ok(sid) = item.as_reference() {
                    push_stream(&mut combined, sid);
                }
            }
        }
        _ => {}
    }
    combined
}

/// Arranges `cols * rows` PDF pages onto each output sheet (e.g. 2-up or 4-up) using Form XObjects.
pub fn nup_pdf(bytes: &[u8], cols: u32, rows: u32, landscape: bool) -> Result<BinaryOutput> {
    let cols = cols.clamp(1, 4);
    let rows = rows.clamp(1, 4);
    let per_sheet = (cols * rows) as usize;
    let doc = Document::load_mem(bytes)
        .map_err(|e| OgunError::UnsupportedFormat(format!("Failed to parse PDF: {e}")))?;
    let pages: Vec<(u32, ObjectId)> = doc.get_pages().into_iter().collect();
    if pages.is_empty() {
        return Err(OgunError::InvalidInput("PDF contains no pages".to_string()));
    }

    let (sheet_w, sheet_h) = if landscape {
        (842.0_f64, 595.0_f64)
    } else {
        (595.0_f64, 842.0_f64)
    };
    let margin = 18.0_f64;
    let gap = 10.0_f64;
    let cell_w = gap.mul_add(-f64::from(cols - 1), margin.mul_add(-2.0, sheet_w)) / f64::from(cols);
    let cell_h = gap.mul_add(-f64::from(rows - 1), margin.mul_add(-2.0, sheet_h)) / f64::from(rows);

    let mut out_doc = doc;
    let new_pages_id = out_doc.new_object_id();
    let mut form_ids: Vec<(ObjectId, (f64, f64, f64, f64))> = Vec::with_capacity(pages.len());

    for &(_, page_id) in &pages {
        let (x0, y0, x1, y1) = get_page_box(&out_doc, page_id);
        let content = collect_page_content_bytes(&out_doc, page_id);
        let resources = out_doc
            .get_page_resources(page_id)
            .ok()
            .and_then(|(opt_dict, opt_id)| {
                if let Some(d) = opt_dict {
                    Some(Object::Dictionary(d.clone()))
                } else {
                    opt_id.into_iter().next().map(Object::Reference)
                }
            })
            .unwrap_or_else(|| Object::Dictionary(dictionary! {}));

        let form_dict = dictionary! {
            "Type" => "XObject",
            "Subtype" => "Form",
            "FormType" => 1,
            "BBox" => vec![
                Object::Real(x0 as f32),
                Object::Real(y0 as f32),
                Object::Real(x1 as f32),
                Object::Real(y1 as f32),
            ],
            "Resources" => resources,
        };
        let mut form_stream = Stream::new(form_dict, content);
        let _ = form_stream.compress();
        let form_id = out_doc.add_object(Object::Stream(form_stream));
        form_ids.push((form_id, (x0, y0, x1, y1)));
    }

    let mut sheet_kids: Vec<Object> = Vec::new();
    for chunk in form_ids.chunks(per_sheet) {
        let mut xobjs = lopdf::Dictionary::new();
        let mut stream_ops = String::new();
        for (idx, &(form_id, (x0, y0, x1, y1))) in chunk.iter().enumerate() {
            let name = format!("Fm{idx}");
            xobjs.set(name.as_str(), Object::Reference(form_id));
            let col = (idx as u32) % cols;
            let row = (idx as u32) / cols;
            let src_w = (x1 - x0).max(1.0);
            let src_h = (y1 - y0).max(1.0);
            let scale = (cell_w / src_w).min(cell_h / src_h);
            let draw_w = src_w * scale;
            let draw_h = src_h * scale;
            let cell_x = f64::from(col).mul_add(cell_w + gap, margin);
            let cell_y =
                f64::from(row).mul_add(-gap, f64::from(row + 1).mul_add(-cell_h, sheet_h - margin));
            let tx = x0.mul_add(-scale, (cell_w - draw_w).mul_add(0.5, cell_x));
            let ty = y0.mul_add(-scale, (cell_h - draw_h).mul_add(0.5, cell_y));
            use std::fmt::Write as _;
            let _ = writeln!(
                stream_ops,
                "q {scale:.4} 0 0 {scale:.4} {tx:.2} {ty:.2} cm /{name} Do Q"
            );
        }
        let content_id = out_doc.add_object(Stream::new(dictionary! {}, stream_ops.into_bytes()));
        let sheet_id = out_doc.add_object(dictionary! {
            "Type" => "Page",
            "Parent" => new_pages_id,
            "MediaBox" => vec![0.into(), 0.into(), Object::Real(sheet_w as f32), Object::Real(sheet_h as f32)],
            "Resources" => dictionary! { "XObject" => xobjs },
            "Contents" => content_id,
        });
        sheet_kids.push(Object::Reference(sheet_id));
    }

    let pages_dict = dictionary! {
        "Type" => "Pages",
        "Kids" => sheet_kids.clone(),
        "Count" => sheet_kids.len() as i64,
    };
    out_doc
        .objects
        .insert(new_pages_id, Object::Dictionary(pages_dict));
    if let Ok(cat_id) = out_doc.trailer.get(b"Root").and_then(Object::as_reference)
        && let Ok(cat) = out_doc.get_dictionary_mut(cat_id)
    {
        cat.set("Pages", Object::Reference(new_pages_id));
    }
    out_doc.prune_objects();
    let out = save_doc(&mut out_doc)?;
    Ok(BinaryOutput::new(out, "application/pdf", "pdf")
        .with_stat("sourcePages", pages.len())
        .with_stat("outputSheets", sheet_kids.len()))
}

// ── Searchable Invisible OCR Text Layer ──

/// Appends an invisible selectable/searchable text layer (`3 Tr`) onto each PDF page from OCR output.
pub fn embed_ocr_text_layer(bytes: &[u8], page_texts: &[String]) -> Result<BinaryOutput> {
    let mut doc = Document::load_mem(bytes)
        .map_err(|e| OgunError::UnsupportedFormat(format!("Failed to parse PDF: {e}")))?;
    let pages: Vec<(u32, ObjectId)> = doc.get_pages().into_iter().collect();
    let font_id = doc.add_object(dictionary! {
        "Type" => "Font",
        "Subtype" => "Type1",
        "BaseFont" => "Helvetica",
    });

    let mut embedded_pages = 0usize;
    for (idx, &(_, page_id)) in pages.iter().enumerate() {
        let Some(text) = page_texts.get(idx) else {
            continue;
        };
        let cleaned_lines: Vec<String> = text
            .lines()
            .map(escape_pdf_literal)
            .filter(|l| !l.trim().is_empty())
            .collect();
        if cleaned_lines.is_empty() {
            continue;
        }
        let (x0, y0, x1, y1) = get_page_box(&doc, page_id);
        let top_y = (y1 - 14.0).max(y0 + 10.0);
        let font_size =
            (((y1 - y0) / (cleaned_lines.len().max(1) as f64)).clamp(4.0, 10.0)).min(10.0);
        // Attach font to page resources via existing helper.
        let res_target = find_page_resource_target(&doc, page_id);
        let font_name = attach_font_to_resources_dict(&mut doc, res_target, page_id, font_id);
        let mut ops = String::new();
        use std::fmt::Write as _;
        let _ = writeln!(
            ops,
            "q BT 3 Tr /{font_name} {font_size:.1} Tf {:.1} {top_y:.1} Td {font_size:.1} TL",
            (x0 + 8.0).min(x1)
        );
        for line in &cleaned_lines {
            let _ = writeln!(ops, "({line}) Tj T*");
        }
        ops.push_str("ET Q\n");
        let stream_id = doc.add_object(Stream::new(dictionary! {}, ops.into_bytes()));

        // Append stream to Contents.
        if let Ok(page_dict) = doc.get_dictionary_mut(page_id) {
            match page_dict.get(b"Contents").ok().cloned() {
                Some(Object::Array(mut arr)) => {
                    arr.push(Object::Reference(stream_id));
                    page_dict.set("Contents", Object::Array(arr));
                }
                Some(Object::Reference(existing_id)) => {
                    page_dict.set(
                        "Contents",
                        Object::Array(vec![
                            Object::Reference(existing_id),
                            Object::Reference(stream_id),
                        ]),
                    );
                }
                _ => {
                    page_dict.set("Contents", Object::Reference(stream_id));
                }
            }
        }
        embedded_pages += 1;
    }

    let out = save_doc(&mut doc)?;
    Ok(BinaryOutput::new(out, "application/pdf", "pdf")
        .with_stat("pageCount", pages.len())
        .with_stat("ocrPages", embedded_pages))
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

        // Named image extraction uses original PDF stem for ZIP entries
        let single_named =
            extract_pdf_images_with_prefix(&pdf1.bytes, Some("brochure.pdf")).unwrap();
        let mut single_zip = zip::ZipArchive::new(Cursor::new(&single_named.bytes)).unwrap();
        assert_eq!(single_zip.len(), 1);
        assert_eq!(single_zip.by_index(0).unwrap().name(), "brochure.jpg");

        let multi_named = extract_pdf_images_with_prefix(&pdf2.bytes, Some("catalog.pdf")).unwrap();
        let mut multi_zip = zip::ZipArchive::new(Cursor::new(&multi_named.bytes)).unwrap();
        assert_eq!(multi_zip.len(), 2);
        assert_eq!(multi_zip.by_index(0).unwrap().name(), "catalog_1.jpg");
        assert_eq!(multi_zip.by_index(1).unwrap().name(), "catalog_2.jpg");
    }

    #[test]
    fn organizes_metadata_crops_nups_and_embeds_ocr_layer() {
        let png = sample_png();
        let pdf = images_to_pdf(&[&png, &png, &png], false).unwrap();

        let organized = organize_pdf(
            &pdf.bytes,
            &[
                PdfPageOp {
                    page: Some(3),
                    rotate_deg: 90,
                },
                PdfPageOp {
                    page: None,
                    rotate_deg: 0,
                },
                PdfPageOp {
                    page: Some(1),
                    rotate_deg: 0,
                },
                PdfPageOp {
                    page: Some(1),
                    rotate_deg: 180,
                },
            ],
        )
        .unwrap();
        assert_eq!(inspect_pdf(&organized.bytes).unwrap().page_count, 4);

        let updated = update_pdf_metadata(
            &pdf.bytes,
            &PdfMetadataUpdate {
                title: Some("Quarterly Report".to_string()),
                author: Some("Ada Lovelace".to_string()),
                strip_xmp: true,
                ..Default::default()
            },
        )
        .unwrap();
        let meta = inspect_pdf_metadata(&updated.bytes).unwrap();
        assert_eq!(meta.title.as_deref(), Some("Quarterly Report"));
        assert_eq!(meta.author.as_deref(), Some("Ada Lovelace"));

        let stripped = strip_pdf_metadata(&updated.bytes).unwrap();
        let meta_after = inspect_pdf_metadata(&stripped.bytes).unwrap();
        assert!(meta_after.title.is_none());
        assert!(meta_after.author.is_none());

        let cropped = crop_pdf(
            &pdf.bytes,
            &PdfCropMargins {
                top_pct: 10.0,
                right_pct: 10.0,
                bottom_pct: 10.0,
                left_pct: 10.0,
            },
        )
        .unwrap();
        assert_eq!(inspect_pdf(&cropped.bytes).unwrap().page_count, 3);

        let nup = nup_pdf(&pdf.bytes, 2, 1, true).unwrap();
        assert_eq!(inspect_pdf(&nup.bytes).unwrap().page_count, 2);

        let ocr = embed_ocr_text_layer(
            &pdf.bytes,
            &["Invoice Total 42.00".to_string(), String::new()],
        )
        .unwrap();
        assert_eq!(ocr.stats["ocrPages"], serde_json::json!(1));
        assert_eq!(inspect_pdf(&ocr.bytes).unwrap().page_count, 3);
    }

    #[test]
    fn images_to_pdf_with_page_sizes_preserves_custom_mediabox() {
        let png = sample_png();
        let pdf = images_to_pdf_with_page_sizes(&[&png], true, Some(&[(612.0, 792.0)])).unwrap();
        let loaded = Document::load_mem(&pdf.bytes).unwrap();
        let page_id = loaded.page_iter().next().unwrap();
        let page_dict = loaded.get_dictionary(page_id).unwrap();
        let mediabox = page_dict.get(b"MediaBox").unwrap().as_array().unwrap();
        assert_eq!(mediabox[0].as_i64().unwrap(), 0);
        assert_eq!(mediabox[1].as_i64().unwrap(), 0);
        assert_eq!(mediabox[2].as_i64().unwrap(), 612);
        assert_eq!(mediabox[3].as_i64().unwrap(), 792);

        // Default images_to_pdf still sizes MediaBox to image pixels when fit_page is true
        let default_pdf = images_to_pdf(&[&png], true).unwrap();
        let default_doc = Document::load_mem(&default_pdf.bytes).unwrap();
        let default_page = default_doc.page_iter().next().unwrap();
        let default_mb = default_doc
            .get_dictionary(default_page)
            .unwrap()
            .get(b"MediaBox")
            .unwrap()
            .as_array()
            .unwrap();
        assert_eq!(default_mb[2].as_i64().unwrap(), 24);
        assert_eq!(default_mb[3].as_i64().unwrap(), 24);
    }

    #[derive(Clone, Copy)]
    enum ResourceLayout {
        Direct,
        IndirectResourcesAndFont,
        InheritedFromParent,
    }

    fn build_text_pdf(pages_text: &[&str], layout: ResourceLayout) -> Vec<u8> {
        let mut doc = Document::with_version("1.5");
        let pages_id = doc.new_object_id();

        let base_font_id = doc.add_object(dictionary! {
            "Type" => "Font",
            "Subtype" => "Type1",
            "BaseFont" => "Helvetica",
            "Encoding" => "WinAnsiEncoding",
        });

        let shared_font_dict_id = doc.add_object(dictionary! {
            "F1" => base_font_id,
        });
        let shared_resources_id = doc.add_object(dictionary! {
            "Font" => shared_font_dict_id,
        });

        let mut kids = Vec::with_capacity(pages_text.len());
        for (idx, text) in pages_text.iter().enumerate() {
            let content_ops = format!(
                "BT /F1 14 Tf 72 720 Td ({}) Tj ET\n",
                escape_pdf_literal(text)
            );
            let content_id = doc.add_object(Stream::new(dictionary! {}, content_ops.into_bytes()));

            // Use an indirect /Contents array on the second page to verify array flattening too.
            let contents_val = if idx == 1 {
                let arr_id = doc.add_object(Object::Array(vec![Object::Reference(content_id)]));
                Object::Reference(arr_id)
            } else {
                Object::Reference(content_id)
            };

            let mut page_dict = dictionary! {
                "Type" => "Page",
                "Parent" => pages_id,
                "MediaBox" => vec![0.into(), 0.into(), 595.into(), 842.into()],
                "Contents" => contents_val,
            };

            match layout {
                ResourceLayout::Direct => {
                    page_dict.set(
                        "Resources",
                        dictionary! { "Font" => dictionary! { "F1" => base_font_id } },
                    );
                }
                ResourceLayout::IndirectResourcesAndFont => {
                    page_dict.set("Resources", shared_resources_id);
                }
                ResourceLayout::InheritedFromParent => {}
            }

            let page_id = doc.add_object(page_dict);
            kids.push(Object::Reference(page_id));
        }

        let mut pages_dict = dictionary! {
            "Type" => "Pages",
            "Kids" => kids.clone(),
            "Count" => kids.len() as i64,
        };
        if matches!(layout, ResourceLayout::InheritedFromParent) {
            pages_dict.set("Resources", shared_resources_id);
        }
        doc.objects.insert(pages_id, Object::Dictionary(pages_dict));

        let catalog_id = doc.add_object(dictionary! {
            "Type" => "Catalog",
            "Pages" => pages_id,
        });
        doc.trailer.set("Root", catalog_id);
        save_doc(&mut doc).unwrap()
    }

    #[test]
    fn stamp_preserves_original_text_and_fonts_across_resource_layouts() {
        let page_texts = [
            "Quarterly Financial Summary 2026",
            "Confidential Appendix Delta",
        ];

        for layout in [
            ResourceLayout::Direct,
            ResourceLayout::IndirectResourcesAndFont,
            ResourceLayout::InheritedFromParent,
        ] {
            let input_pdf = build_text_pdf(&page_texts, layout);
            let doc_before = Document::load_mem(&input_pdf).unwrap();
            let text_p1_before = doc_before.extract_text(&[1]).unwrap();
            let text_p2_before = doc_before.extract_text(&[2]).unwrap();
            assert!(text_p1_before.contains(page_texts[0]));
            assert!(text_p2_before.contains(page_texts[1]));

            let stamped = stamp_pdf(&input_pdf, Some("DRAFT COPY"), true).unwrap();
            let doc_after = Document::load_mem(&stamped.bytes).unwrap();
            assert_eq!(doc_after.get_pages().len(), 2);

            // Original /F1 font must still exist on every page alongside the watermark font.
            for page_id in doc_after.get_pages().values() {
                let fonts = doc_after.get_page_fonts(*page_id).unwrap();
                assert!(fonts.contains_key(b"F1".as_slice()));
                assert!(fonts.contains_key(b"F_OGUN".as_slice()));
            }

            // Original page text must be completely intact after watermarking.
            let text_p1_after = doc_after.extract_text(&[1]).unwrap();
            let text_p2_after = doc_after.extract_text(&[2]).unwrap();
            assert!(
                text_p1_after.contains(page_texts[0]),
                "Page 1 original text lost after watermark: {text_p1_after:?}"
            );
            assert!(
                text_p2_after.contains(page_texts[1]),
                "Page 2 original text lost after watermark: {text_p2_after:?}"
            );
            assert!(text_p1_after.contains("DRAFT COPY"));
            assert!(text_p1_after.contains("Page 1 / 2"));
            assert!(text_p2_after.contains("Page 2 / 2"));

            // Stamping a second time must also preserve all original text without font collision.
            let stamped_twice = stamp_pdf(&stamped.bytes, Some("SECOND PASS"), false).unwrap();
            let doc_twice = Document::load_mem(&stamped_twice.bytes).unwrap();
            let text_p1_twice = doc_twice.extract_text(&[1]).unwrap();
            assert!(text_p1_twice.contains(page_texts[0]));
            assert!(text_p1_twice.contains("DRAFT COPY"));
            assert!(text_p1_twice.contains("SECOND PASS"));
        }
    }

    fn sample_transparent_png() -> Vec<u8> {
        let mut img = image::RgbaImage::from_pixel(40, 20, image::Rgba([0, 0, 0, 0]));
        for x in 4..36 {
            img.put_pixel(x, 10, image::Rgba([15, 23, 42, 255]));
        }
        let mut buf = Cursor::new(Vec::new());
        DynamicImage::ImageRgba8(img)
            .write_to(&mut buf, image::ImageFormat::Png)
            .unwrap();
        buf.into_inner()
    }

    #[test]
    fn stamp_image_supports_transparency_preserves_text_and_handles_rotation() {
        let transparent_sig = sample_transparent_png();
        let opaque_sig = sample_png();
        let page_texts = ["Service Agreement 2026", "Signature Page"];

        for layout in [
            ResourceLayout::Direct,
            ResourceLayout::IndirectResourcesAndFont,
            ResourceLayout::InheritedFromParent,
        ] {
            let input_pdf = build_text_pdf(&page_texts, layout);
            let info = inspect_pdf(&input_pdf).unwrap();
            assert_eq!(info.page_sizes.len(), 2);
            assert_eq!(info.page_sizes[0].width, 595.0);
            assert_eq!(info.page_sizes[0].height, 842.0);

            let signed = stamp_image_on_pdf(
                &input_pdf,
                &transparent_sig,
                &PdfImageStampOptions {
                    page: 2,
                    x_ratio: 0.6,
                    y_ratio: 0.78,
                    width_ratio: 0.25,
                },
            )
            .unwrap();

            assert_eq!(signed.stats["signedPage"], serde_json::json!(2));
            assert_eq!(signed.stats["hasTransparency"], serde_json::json!(true));

            let doc = Document::load_mem(&signed.bytes).unwrap();
            assert_eq!(doc.get_pages().len(), 2);
            assert!(doc.extract_text(&[1]).unwrap().contains(page_texts[0]));
            assert!(doc.extract_text(&[2]).unwrap().contains(page_texts[1]));

            let has_smask = doc
                .objects
                .values()
                .any(|o| matches!(o, Object::Stream(s) if s.dict.has(b"SMask")));
            assert!(has_smask, "Transparent PNG signature must embed an /SMask");
        }

        // Opaque image + rotated page + out-of-bounds page error check
        let base_pdf = build_text_pdf(&page_texts, ResourceLayout::Direct);
        let rotated = rotate_pdf(&base_pdf, 90).unwrap();
        let rot_info = inspect_pdf(&rotated.bytes).unwrap();
        assert_eq!(rot_info.page_sizes[0].width, 842.0);
        assert_eq!(rot_info.page_sizes[0].height, 595.0);

        let signed_opaque = stamp_image_on_pdf(
            &rotated.bytes,
            &opaque_sig,
            &PdfImageStampOptions {
                page: 1,
                x_ratio: 0.5,
                y_ratio: 0.5,
                width_ratio: 0.2,
            },
        )
        .unwrap();
        assert_eq!(
            signed_opaque.stats["hasTransparency"],
            serde_json::json!(false)
        );

        let oob = stamp_image_on_pdf(
            &base_pdf,
            &transparent_sig,
            &PdfImageStampOptions {
                page: 9,
                x_ratio: 0.5,
                y_ratio: 0.5,
                width_ratio: 0.2,
            },
        );
        assert!(oob.is_err());
    }

    #[test]
    fn stamp_handles_pdf_with_invalid_ascii_binary_mark() {
        let valid_pdf = build_text_pdf(&["Notas del curso"], ResourceLayout::Direct);
        // Replace the 4-byte high-bit binary mark on line 2 in-place (preserving xref offsets)
        // with ASCII bytes (< 128), which real-world PDFs sometimes emit and lopdf rejects on save.
        let mut malformed = valid_pdf;
        let first_nl = malformed.iter().position(|&b| b == b'\n').unwrap();
        assert_eq!(malformed[first_nl + 1], b'%');
        malformed[first_nl + 2..first_nl + 6].copy_from_slice(b"ABCD");

        // Confirm lopdf actually loaded the invalid ASCII binary mark before our fix normalizes it
        let raw_loaded = Document::load_mem(&malformed).unwrap();
        assert_eq!(raw_loaded.binary_mark, b"ABCD");

        let stamped = stamp_pdf(&malformed, Some("CONFIDENTIAL"), true).unwrap();
        assert_eq!(inspect_pdf(&stamped.bytes).unwrap().page_count, 1);

        let rotated = rotate_pdf(&malformed, 90).unwrap();
        assert_eq!(inspect_pdf(&rotated.bytes).unwrap().page_count, 1);
    }

    #[test]
    fn extract_images_returns_empty_without_zip_when_pdf_has_no_images() {
        let text_only = build_text_pdf(&["Plain text only, zero images"], ResourceLayout::Direct);
        let out = extract_pdf_images(&text_only).unwrap();
        assert_eq!(out.stats["extractedImages"], serde_json::json!(0));
        assert!(out.bytes.is_empty());
    }
}
