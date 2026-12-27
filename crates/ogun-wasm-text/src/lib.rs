//! WebAssembly bindings for `ogun-text`.

use ogun_common::OgunError;
use ogun_text::{
    CaseStyle, DiffAlgorithm, FindReplaceOptions, FormatOptions, LineOptions, LoremUnit,
    NormalizationForm, analyze_text as core_analyze_text,
    convert_all_cases as core_convert_all_cases, convert_text_case as core_convert_text_case,
    csv_to_markdown_table as core_csv_to_md, diff_texts as core_diff_texts,
    find_and_replace as core_find_replace, format_markdown_table as core_format_md_table,
    format_text as core_format_text, generate_fake_json as core_fake_json,
    generate_lorem as core_lorem, inspect_cron as core_inspect_cron,
    sanitize_filename as core_sanitize_filename, sanitize_slug as core_sanitize_slug,
    strip_diacritics as core_strip_diacritics, test_regex as core_test_regex,
    transform_lines as core_transform_lines,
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

/// Computes character, word, line, sentence, and reading-time statistics for `text`.
#[wasm_bindgen]
pub fn analyze_text(text: &str) -> Result<JsValue, JsValue> {
    let stats = core_analyze_text(text);
    serde_wasm_bindgen::to_value(&stats).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Converts `text` into the requested casing style.
#[wasm_bindgen]
pub fn convert_case(text: &str, style: &str) -> Result<String, JsValue> {
    let st = CaseStyle::from_str(style).map_err(|e| to_js_err(&e))?;
    Ok(core_convert_text_case(text, st))
}

/// Converts `text` into every supported casing style at once.
#[wasm_bindgen]
pub fn convert_all_cases(text: &str) -> Result<JsValue, JsValue> {
    let map = core_convert_all_cases(text);
    serde_wasm_bindgen::to_value(&map).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Computes a unified diff and line-level hunks between two texts.
#[wasm_bindgen]
pub fn diff_texts(left: &str, right: &str, patience: bool) -> Result<JsValue, JsValue> {
    let algo = if patience {
        DiffAlgorithm::Patience
    } else {
        DiffAlgorithm::Myers
    };
    let res = core_diff_texts(left, right, algo);
    serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Evaluates a regular expression against `text` with optional replacement.
#[expect(
    clippy::needless_pass_by_value,
    reason = "Required by wasm-bindgen JS ABI"
)]
#[wasm_bindgen]
pub fn test_regex(
    pattern: &str,
    flags: &str,
    text: &str,
    replacement: Option<String>,
) -> Result<JsValue, JsValue> {
    let res =
        core_test_regex(pattern, flags, text, replacement.as_deref()).map_err(|e| to_js_err(&e))?;
    serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Describes a cron expression and calculates upcoming scheduled runs.
#[expect(
    clippy::needless_pass_by_value,
    reason = "Required by wasm-bindgen JS ABI"
)]
#[wasm_bindgen]
pub fn inspect_cron(
    expr: &str,
    count: usize,
    from_iso: Option<String>,
) -> Result<JsValue, JsValue> {
    let res = core_inspect_cron(expr, count, from_iso.as_deref()).map_err(|e| to_js_err(&e))?;
    serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Applies line-oriented transforms (sorting, deduplication, trimming, numbering).
#[wasm_bindgen]
pub fn transform_lines(text: &str, options: JsValue) -> Result<String, JsValue> {
    let opts: LineOptions = serde_wasm_bindgen::from_value(options)
        .map_err(|e| to_js_err(&OgunError::InvalidInput(e.to_string())))?;
    Ok(core_transform_lines(text, &opts))
}

/// Runs literal or regex find-and-replace across `text`.
#[wasm_bindgen]
pub fn find_and_replace(text: &str, options: JsValue) -> Result<JsValue, JsValue> {
    let opts: FindReplaceOptions = serde_wasm_bindgen::from_value(options)
        .map_err(|e| to_js_err(&OgunError::InvalidInput(e.to_string())))?;
    let res = core_find_replace(text, &opts).map_err(|e| to_js_err(&e))?;
    serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Generates placeholder Lorem Ipsum text.
#[wasm_bindgen]
pub fn generate_lorem(count: usize, unit: &str) -> String {
    let u = match unit.to_ascii_lowercase().as_str() {
        "words" => LoremUnit::Words,
        "sentences" => LoremUnit::Sentences,
        _ => LoremUnit::Paragraphs,
    };
    core_lorem(count, u)
}

/// Generates deterministic mock JSON rows using an optional seed.
#[wasm_bindgen]
pub fn generate_fake_json(rows: usize, seed: Option<u64>) -> String {
    core_fake_json(rows, seed)
}

/// Converts text into a URL-friendly slug.
#[expect(
    clippy::needless_pass_by_value,
    reason = "Required by wasm-bindgen JS ABI"
)]
#[wasm_bindgen]
pub fn sanitize_slug(text: &str, separator: Option<String>) -> String {
    core_sanitize_slug(text, separator.as_deref())
}

/// Strips unsafe characters and traversal patterns from a filename string.
#[wasm_bindgen]
pub fn sanitize_filename(text: &str) -> String {
    core_sanitize_filename(text)
}

/// Strips diacritics or normalizes Unicode according to `form`.
#[wasm_bindgen]
pub fn strip_diacritics(text: &str, form: &str) -> String {
    let f = match form.to_ascii_lowercase().as_str() {
        "nfc" => NormalizationForm::Nfc,
        "nfd" => NormalizationForm::Nfd,
        "nfkc" => NormalizationForm::Nfkc,
        "nfkd" => NormalizationForm::Nfkd,
        _ => NormalizationForm::Ascii,
    };
    core_strip_diacritics(text, f)
}

/// Converts delimited CSV/TSV text into a formatted Markdown table.
#[expect(
    clippy::needless_pass_by_value,
    reason = "Required by wasm-bindgen JS ABI"
)]
#[wasm_bindgen]
pub fn csv_to_markdown_table(text: &str, delimiter: Option<String>) -> Result<String, JsValue> {
    let delim = delimiter
        .as_deref()
        .and_then(|s| s.bytes().next())
        .unwrap_or(b',');
    core_csv_to_md(text, delim).map_err(|e| to_js_err(&e))
}

/// Aligns and formats an existing Markdown table.
#[wasm_bindgen]
pub fn format_markdown_table(text: &str) -> Result<String, JsValue> {
    core_format_md_table(text).map_err(|e| to_js_err(&e))
}

/// Formats or minifies JSON, YAML, XML, SQL, or CSS source text.
#[wasm_bindgen]
pub fn format_text(text: &str, options: JsValue) -> Result<String, JsValue> {
    let opts: FormatOptions = serde_wasm_bindgen::from_value(options)
        .map_err(|e| to_js_err(&OgunError::InvalidInput(e.to_string())))?;
    core_format_text(text, &opts).map_err(|e| to_js_err(&e))
}
