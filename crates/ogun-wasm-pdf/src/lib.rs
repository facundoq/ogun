use js_sys::{Array, Object, Reflect, Uint8Array};
use ogun_common::{BinaryOutput, OgunError};
use ogun_pdf::{
    PdfImageStampOptions, compress_pdf as core_compress,
    extract_pdf_images_with_prefix as core_extract_images, images_to_pdf as core_images_to_pdf,
    inspect_pdf as core_inspect, merge_pdfs as core_merge, rotate_pdf as core_rotate,
    split_pdf as core_split, stamp_image_on_pdf as core_stamp_image, stamp_pdf as core_stamp,
    unlock_pdf as core_unlock,
};
use wasm_bindgen::prelude::*;

#[wasm_bindgen(start)]
pub fn init_wasm() {
    #[cfg(feature = "dev")]
    console_error_panic_hook::set_once();
}

fn to_js_err(err: OgunError) -> JsValue {
    serde_wasm_bindgen::to_value(&err).unwrap_or_else(|_| JsValue::from_str(&err.to_string()))
}

fn binary_output_to_js(out: BinaryOutput) -> Result<JsValue, JsValue> {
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

fn js_byte_arrays(list: Array) -> Vec<Vec<u8>> {
    list.iter()
        .map(|val| Uint8Array::new(&val).to_vec())
        .collect()
}

#[wasm_bindgen]
pub fn inspect_pdf(bytes: &[u8]) -> Result<JsValue, JsValue> {
    let info = core_inspect(bytes).map_err(to_js_err)?;
    serde_wasm_bindgen::to_value(&info).map_err(|e| JsValue::from_str(&e.to_string()))
}

#[wasm_bindgen]
pub fn merge_pdfs(files: Array) -> Result<JsValue, JsValue> {
    let owned = js_byte_arrays(files);
    let slices: Vec<&[u8]> = owned.iter().map(Vec::as_slice).collect();
    binary_output_to_js(core_merge(&slices).map_err(to_js_err)?)
}

#[wasm_bindgen]
pub fn split_pdf(bytes: &[u8], range: &str) -> Result<JsValue, JsValue> {
    binary_output_to_js(core_split(bytes, range).map_err(to_js_err)?)
}

#[wasm_bindgen]
pub fn rotate_pdf(bytes: &[u8], degrees: i32) -> Result<JsValue, JsValue> {
    binary_output_to_js(core_rotate(bytes, i64::from(degrees)).map_err(to_js_err)?)
}

#[wasm_bindgen]
pub fn compress_pdf(bytes: &[u8]) -> Result<JsValue, JsValue> {
    binary_output_to_js(core_compress(bytes).map_err(to_js_err)?)
}

#[wasm_bindgen]
pub fn stamp_pdf(
    bytes: &[u8],
    watermark: Option<String>,
    page_numbers: bool,
) -> Result<JsValue, JsValue> {
    binary_output_to_js(core_stamp(bytes, watermark.as_deref(), page_numbers).map_err(to_js_err)?)
}

#[wasm_bindgen]
pub fn extract_pdf_images(bytes: &[u8], prefix: Option<String>) -> Result<JsValue, JsValue> {
    binary_output_to_js(core_extract_images(bytes, prefix.as_deref()).map_err(to_js_err)?)
}

#[wasm_bindgen]
pub fn images_to_pdf(images: Array, fit_page: bool) -> Result<JsValue, JsValue> {
    let owned = js_byte_arrays(images);
    let slices: Vec<&[u8]> = owned.iter().map(Vec::as_slice).collect();
    binary_output_to_js(core_images_to_pdf(&slices, fit_page).map_err(to_js_err)?)
}

#[wasm_bindgen]
pub fn unlock_pdf(bytes: &[u8], password: &str) -> Result<JsValue, JsValue> {
    binary_output_to_js(core_unlock(bytes, password).map_err(to_js_err)?)
}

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
    binary_output_to_js(core_stamp_image(pdf_bytes, image_bytes, &opts).map_err(to_js_err)?)
}
