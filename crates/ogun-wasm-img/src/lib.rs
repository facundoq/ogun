//! WebAssembly bindings for `ogun-img`.

use js_sys::{Object, Reflect, Uint8Array};
use ogun_common::{BinaryOutput, OgunError};
use ogun_img::{
    ImageProcessOptions, convert_color_hex as core_convert_color,
    embed_stego_png as core_embed_stego, extract_image_palette as core_extract_palette,
    extract_stego_png as core_extract_stego, generate_favicon_pack as core_favicon_pack,
    inspect_image_metadata as core_inspect_meta, process_image as core_process_image,
    stego_capacity_bytes as core_stego_capacity, strip_metadata_lossless as core_strip_meta,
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

/// Processes, converts, resizes, or filters an image buffer according to `options`.
#[wasm_bindgen]
pub fn process_image(bytes: &[u8], options: JsValue) -> Result<JsValue, JsValue> {
    let opts: ImageProcessOptions = serde_wasm_bindgen::from_value(options)
        .map_err(|e| to_js_err(&OgunError::InvalidInput(e.to_string())))?;
    let out = core_process_image(bytes, &opts).map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}

/// Converts a hex color string across RGB, HSL, HSV, CMYK, and OKLCH spaces.
#[wasm_bindgen]
pub fn convert_color_hex(hex: &str) -> Result<JsValue, JsValue> {
    let res = core_convert_color(hex).map_err(|e| to_js_err(&e))?;
    serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Extracts up to `count` dominant colors from an image buffer.
#[wasm_bindgen]
pub fn extract_image_palette(bytes: &[u8], count: usize) -> Result<JsValue, JsValue> {
    let res = core_extract_palette(bytes, count).map_err(|e| to_js_err(&e))?;
    serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Inspects EXIF, PNG text, and header metadata embedded in an image buffer.
#[wasm_bindgen]
pub fn inspect_image_metadata(bytes: &[u8]) -> Result<JsValue, JsValue> {
    let res = core_inspect_meta(bytes).map_err(|e| to_js_err(&e))?;
    serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Losslessly strips metadata segments from PNG, JPEG, or WebP images.
#[wasm_bindgen]
pub fn strip_metadata_lossless(bytes: &[u8]) -> Result<JsValue, JsValue> {
    let out = core_strip_meta(bytes).map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}

/// Generates a ZIP favicon and web app icon pack from a source image.
#[wasm_bindgen]
pub fn generate_favicon_pack(bytes: &[u8], app_name: &str) -> Result<JsValue, JsValue> {
    let out = core_favicon_pack(bytes, app_name).map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}

/// Returns the RGB-LSB steganography payload capacity in bytes for an image.
#[wasm_bindgen]
pub fn stego_capacity_bytes(bytes: &[u8]) -> Result<usize, JsValue> {
    core_stego_capacity(bytes).map_err(|e| to_js_err(&e))
}

/// Embeds a payload into the RGB LSBs of a lossless PNG image.
#[wasm_bindgen]
pub fn embed_stego_png(bytes: &[u8], payload: &[u8], encrypted: bool) -> Result<JsValue, JsValue> {
    let out = core_embed_stego(bytes, payload, encrypted).map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}

/// Extracts a hidden Ogun RGB-LSB payload from a lossless PNG image.
#[wasm_bindgen]
pub fn extract_stego_png(bytes: &[u8]) -> Result<JsValue, JsValue> {
    let res = core_extract_stego(bytes).map_err(|e| to_js_err(&e))?;
    let obj = Object::new();
    let payload = Uint8Array::from(res.payload.as_slice());
    Reflect::set(&obj, &JsValue::from_str("payload"), &payload)?;
    Reflect::set(
        &obj,
        &JsValue::from_str("encrypted"),
        &JsValue::from_bool(res.encrypted),
    )?;
    Reflect::set(
        &obj,
        &JsValue::from_str("capacityBytes"),
        &JsValue::from_f64(res.capacity_bytes as f64),
    )?;
    Ok(obj.into())
}
