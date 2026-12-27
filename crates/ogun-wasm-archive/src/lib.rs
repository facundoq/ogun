//! WebAssembly bindings for `ogun-archive`.

use js_sys::{Array, Object, Reflect, Uint8Array};
use ogun_archive::{
    ArchiveFormat, create_archive as core_create, extract_entry as core_extract,
    inspect_archive as core_inspect,
};
use ogun_common::{BinaryOutput, OgunError};
use std::str::FromStr;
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

/// Inspects an archive buffer and returns its metadata and entry list as a JS value.
#[expect(
    clippy::needless_pass_by_value,
    reason = "Required by wasm-bindgen JS ABI"
)]
#[wasm_bindgen]
pub fn inspect_archive(bytes: &[u8], filename_hint: Option<String>) -> Result<JsValue, JsValue> {
    let report = core_inspect(bytes, filename_hint.as_deref()).map_err(|e| to_js_err(&e))?;
    serde_wasm_bindgen::to_value(&report).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Extracts a single entry from an archive buffer and returns a binary output object.
#[expect(
    clippy::needless_pass_by_value,
    reason = "Required by wasm-bindgen JS ABI"
)]
#[wasm_bindgen]
pub fn extract_entry(
    bytes: &[u8],
    target_path: &str,
    filename_hint: Option<String>,
) -> Result<JsValue, JsValue> {
    let out =
        core_extract(bytes, target_path, filename_hint.as_deref()).map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}

/// Creates a `.zip`, `.tar`, or `.tar.gz` archive from parallel JS arrays of names and byte buffers.
#[expect(
    clippy::needless_pass_by_value,
    reason = "Required by wasm-bindgen JS ABI"
)]
#[wasm_bindgen]
pub fn create_archive(names: Array, files: Array, format: &str) -> Result<JsValue, JsValue> {
    let fmt = ArchiveFormat::from_str(format).map_err(|e| to_js_err(&e))?;
    let n_list: Vec<String> = names
        .iter()
        .map(|v| v.as_string().unwrap_or_else(|| "file.bin".to_string()))
        .collect();
    let b_list: Vec<Vec<u8>> = files.iter().map(|v| Uint8Array::new(&v).to_vec()).collect();
    let pairs: Vec<(&str, &[u8])> = n_list
        .iter()
        .zip(b_list.iter())
        .map(|(n, b)| (n.as_str(), b.as_slice()))
        .collect();
    let out = core_create(&pairs, fmt).map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}
