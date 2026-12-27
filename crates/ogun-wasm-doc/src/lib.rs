//! WebAssembly bindings for `ogun-doc`.

use js_sys::{Object, Reflect, Uint8Array};
use ogun_common::{BinaryOutput, OgunError};
use ogun_doc::{
    CitationFormat, DataFormat, DocumentFormat, clean_bibtex as core_clean_bibtex,
    convert_citations as core_convert_citations, convert_document as core_convert_document,
    convert_structured_data as core_convert_data,
};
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

/// Converts structured data between JSON, YAML, TOML, CSV, TSV, XML, and XLSX.
#[wasm_bindgen]
pub fn convert_structured_data(bytes: &[u8], from: &str, to: &str) -> Result<JsValue, JsValue> {
    let f = DataFormat::from_str(from).map_err(|e| to_js_err(&e))?;
    let t = DataFormat::from_str(to).map_err(|e| to_js_err(&e))?;
    let out = core_convert_data(bytes, f, t).map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}

/// Normalizes, optionally sorts, and optionally deduplicates BibTeX entries.
#[wasm_bindgen]
pub fn clean_bibtex(input: &str, sort: bool, deduplicate: bool) -> Result<JsValue, JsValue> {
    let res = core_clean_bibtex(input, sort, deduplicate).map_err(|e| to_js_err(&e))?;
    serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Converts bibliographic citations between BibTeX, RIS, CSL-JSON, and formatted styles.
#[wasm_bindgen]
pub fn convert_citations(input: &str, from: &str, to: &str) -> Result<String, JsValue> {
    let f = CitationFormat::from_str(from).map_err(|e| to_js_err(&e))?;
    let t = CitationFormat::from_str(to).map_err(|e| to_js_err(&e))?;
    core_convert_citations(input, f, t).map_err(|e| to_js_err(&e))
}

/// Converts documents between plain text, Markdown, HTML, DOCX, and PDF.
#[wasm_bindgen]
pub fn convert_document(bytes: &[u8], from: &str, to: &str) -> Result<JsValue, JsValue> {
    let f = DocumentFormat::from_str(from).map_err(|e| to_js_err(&e))?;
    let t = DocumentFormat::from_str(to).map_err(|e| to_js_err(&e))?;
    let out = core_convert_document(bytes, f, t).map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}
