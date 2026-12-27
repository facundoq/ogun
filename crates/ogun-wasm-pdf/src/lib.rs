//! WebAssembly bindings for `ogun-pdf`.

use js_sys::{Array, Object, Reflect, Uint8Array};
use ogun_common::{BinaryOutput, OgunError};
use ogun_pdf::{
    PdfCropMargins, PdfImageStampOptions, PdfMetadataUpdate, PdfPageOp,
    compress_pdf as core_compress, crop_pdf as core_crop, embed_ocr_text_layer as core_embed_ocr,
    extract_pdf_images_with_prefix as core_extract_images,
    images_to_pdf_with_page_sizes as core_images_to_pdf_with_page_sizes,
    inspect_pdf as core_inspect, inspect_pdf_metadata as core_inspect_metadata,
    merge_pdfs as core_merge, nup_pdf as core_nup, organize_pdf as core_organize,
    rotate_pdf as core_rotate, split_pdf as core_split, stamp_image_on_pdf as core_stamp_image,
    stamp_pdf as core_stamp, strip_pdf_metadata as core_strip_metadata, unlock_pdf as core_unlock,
    update_pdf_metadata as core_update_metadata,
};
use wasm_bindgen::prelude::*;

/// Initializes WASM dev diagnostics when the `dev` feature is enabled.
#[wasm_bindgen(start)]
pub fn init_wasm() {
    #[cfg(feature = "dev")]
    console_error_panic_hook::set_once();
}

fn to_js_err(err: &OgunError) -> JsValue {
    serde_wasm_bindgen::to_value(err).unwrap_or_else(|_| JsValue::from_str(&err.to_string()))
}

fn binary_output_to_js(out: &BinaryOutput) -> Result<JsValue, JsValue> {
    let obj = Object::new();
    let bytes = Uint8Array::from(out.bytes.as_slice());
    let stats =
        serde_wasm_bindgen::to_value(&out.stats).map_err(|e| JsValue::from_str(&e.to_string()))?;
    Reflect::set(&obj, &JsValue::from_str("bytes"), &bytes)?;
    Reflect::set(
        &obj,
        &JsValue::from_str("mimeType"),
        &JsValue::from_str(&out.mime_type),
    )?;
    Reflect::set(
        &obj,
        &JsValue::from_str("suggestedExt"),
        &JsValue::from_str(&out.suggested_ext),
    )?;
    Reflect::set(&obj, &JsValue::from_str("stats"), &stats)?;
    Ok(obj.into())
}

fn js_byte_arrays(list: &Array) -> Vec<Vec<u8>> {
    list.iter()
        .map(|val| Uint8Array::new(&val).to_vec())
        .collect()
}

/// Inspects a PDF buffer and returns version, page count, encryption status, and page sizes.
#[wasm_bindgen]
pub fn inspect_pdf(bytes: &[u8]) -> Result<JsValue, JsValue> {
    let info = core_inspect(bytes).map_err(|e| to_js_err(&e))?;
    serde_wasm_bindgen::to_value(&info).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Merges multiple PDF byte buffers into a single PDF document.
#[expect(
    clippy::needless_pass_by_value,
    reason = "Required by wasm-bindgen JS ABI"
)]
#[wasm_bindgen]
pub fn merge_pdfs(files: Array) -> Result<JsValue, JsValue> {
    let owned = js_byte_arrays(&files);
    let slices: Vec<&[u8]> = owned.iter().map(Vec::as_slice).collect();
    let out = core_merge(&slices).map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}

/// Extracts pages matching a range expression (e.g. `"1-3,5"`) into a new PDF.
#[wasm_bindgen]
pub fn split_pdf(bytes: &[u8], range: &str) -> Result<JsValue, JsValue> {
    let out = core_split(bytes, range).map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}

/// Rotates all pages of a PDF by a multiple of 90 degrees.
#[wasm_bindgen]
pub fn rotate_pdf(bytes: &[u8], degrees: i32) -> Result<JsValue, JsValue> {
    let out = core_rotate(bytes, i64::from(degrees)).map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}

/// Compresses PDF streams and removes unused objects.
#[wasm_bindgen]
pub fn compress_pdf(bytes: &[u8]) -> Result<JsValue, JsValue> {
    let out = core_compress(bytes).map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}

/// Stamps an optional diagonal watermark and/or page numbers onto every page.
#[expect(
    clippy::needless_pass_by_value,
    reason = "Required by wasm-bindgen JS ABI"
)]
#[wasm_bindgen]
pub fn stamp_pdf(
    bytes: &[u8],
    watermark: Option<String>,
    page_numbers: bool,
) -> Result<JsValue, JsValue> {
    let out = core_stamp(bytes, watermark.as_deref(), page_numbers).map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}

/// Extracts embedded raster images from a PDF into a ZIP archive.
#[expect(
    clippy::needless_pass_by_value,
    reason = "Required by wasm-bindgen JS ABI"
)]
#[wasm_bindgen]
pub fn extract_pdf_images(bytes: &[u8], prefix: Option<String>) -> Result<JsValue, JsValue> {
    let out = core_extract_images(bytes, prefix.as_deref()).map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}

fn js_page_sizes(list: Option<&Array>) -> Option<Vec<(f64, f64)>> {
    let arr = list?;
    if arr.length() == 0 {
        return None;
    }
    let mut sizes = Vec::with_capacity(arr.length() as usize);
    for val in arr.iter() {
        if !Array::is_array(&val) {
            return None;
        }
        let pair = Array::from(&val);
        if pair.length() < 2 {
            return None;
        }
        let w = pair.get(0).as_f64()?;
        let h = pair.get(1).as_f64()?;
        if !w.is_finite() || !h.is_finite() || w <= 0.0 || h <= 0.0 {
            return None;
        }
        sizes.push((w, h));
    }
    Some(sizes)
}

/// Combines one or more image buffers into a PDF, optionally using explicit per-page dimensions.
#[expect(
    clippy::needless_pass_by_value,
    reason = "Required by wasm-bindgen JS ABI"
)]
#[wasm_bindgen]
pub fn images_to_pdf(
    images: Array,
    fit_page: bool,
    page_sizes: Option<Array>,
) -> Result<JsValue, JsValue> {
    let owned = js_byte_arrays(&images);
    let slices: Vec<&[u8]> = owned.iter().map(Vec::as_slice).collect();
    let parsed_sizes = js_page_sizes(page_sizes.as_ref());
    let out = core_images_to_pdf_with_page_sizes(&slices, fit_page, parsed_sizes.as_deref())
        .map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}

/// Removes password protection from an encrypted PDF using the provided password.
#[wasm_bindgen]
pub fn unlock_pdf(bytes: &[u8], password: &str) -> Result<JsValue, JsValue> {
    let out = core_unlock(bytes, password).map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}

/// Places a PNG, JPEG, or WebP image stamp onto a single PDF page at normalized ratios.
#[wasm_bindgen]
pub fn stamp_image_on_pdf(
    pdf_bytes: &[u8],
    image_bytes: &[u8],
    page: u32,
    x_ratio: f64,
    y_ratio: f64,
    width_ratio: f64,
) -> Result<JsValue, JsValue> {
    let opts = PdfImageStampOptions {
        page,
        x_ratio,
        y_ratio,
        width_ratio,
    };
    let out = core_stamp_image(pdf_bytes, image_bytes, &opts).map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}

/// Reorders, deletes, duplicates, rotates individual pages, or inserts blank A4 pages.
#[wasm_bindgen]
pub fn organize_pdf(bytes: &[u8], ops: JsValue) -> Result<JsValue, JsValue> {
    let parsed: Vec<PdfPageOp> = serde_wasm_bindgen::from_value(ops)
        .map_err(|e| to_js_err(&OgunError::InvalidInput(e.to_string())))?;
    let out = core_organize(bytes, &parsed).map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}

/// Inspects `/Info`, XMP `/Metadata`, JavaScript, attachment, and annotation counts in a PDF.
#[wasm_bindgen]
pub fn inspect_pdf_metadata(bytes: &[u8]) -> Result<JsValue, JsValue> {
    let report = core_inspect_metadata(bytes).map_err(|e| to_js_err(&e))?;
    serde_wasm_bindgen::to_value(&report).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Updates selected `/Info` metadata fields and optionally strips catalog XMP `/Metadata`.
#[wasm_bindgen]
pub fn update_pdf_metadata(bytes: &[u8], update: JsValue) -> Result<JsValue, JsValue> {
    let parsed: PdfMetadataUpdate = serde_wasm_bindgen::from_value(update)
        .map_err(|e| to_js_err(&OgunError::InvalidInput(e.to_string())))?;
    let out = core_update_metadata(bytes, &parsed).map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}

/// Strips `/Info` and catalog XMP `/Metadata` privacy metadata from a PDF.
#[wasm_bindgen]
pub fn strip_pdf_metadata(bytes: &[u8]) -> Result<JsValue, JsValue> {
    let out = core_strip_metadata(bytes).map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}

/// Crops every page of a PDF by percentage margins from each edge.
#[wasm_bindgen]
pub fn crop_pdf(bytes: &[u8], margins: JsValue) -> Result<JsValue, JsValue> {
    let parsed: PdfCropMargins = serde_wasm_bindgen::from_value(margins)
        .map_err(|e| to_js_err(&OgunError::InvalidInput(e.to_string())))?;
    let out = core_crop(bytes, &parsed).map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}

/// Places `cols * rows` PDF pages onto each output sheet using Form XObjects.
#[wasm_bindgen]
pub fn nup_pdf(bytes: &[u8], cols: u32, rows: u32, landscape: bool) -> Result<JsValue, JsValue> {
    let out = core_nup(bytes, cols, rows, landscape).map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}

/// Appends invisible selectable/searchable OCR text layers onto PDF pages.
#[wasm_bindgen]
pub fn embed_ocr_text_layer(bytes: &[u8], page_texts: JsValue) -> Result<JsValue, JsValue> {
    let texts: Vec<String> = serde_wasm_bindgen::from_value(page_texts)
        .map_err(|e| to_js_err(&OgunError::InvalidInput(e.to_string())))?;
    let out = core_embed_ocr(bytes, &texts).map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}
