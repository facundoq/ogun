use js_sys::{Object, Reflect, Uint8Array};
use ogun_barcode::{
    BarcodeOptions, decode_barcode_image as core_decode_barcode,
    format_wifi_qr_payload as core_wifi_payload, generate_barcode as core_generate_barcode,
};
use ogun_calc::{
    SplitBillInput, add_days_to_date as core_add_days, calculate_subnet as core_subnet,
    check_wcag_contrast as core_wcag, compute_aspect_ratio as core_aspect_ratio,
    compute_percentage_change as core_pct_change, compute_split_bill as core_split_bill,
    convert_unit as core_convert_unit, date_diff as core_date_diff, eval_expression as core_eval,
    inspect_timestamp as core_timestamp, parse_chmod_octal as core_chmod_octal,
    parse_chmod_symbolic as core_chmod_symbolic, parse_user_agent as core_ua,
    programmer_bitwise as core_bitwise, programmer_convert as core_prog_convert,
    world_clock as core_world_clock,
};
use ogun_common::OgunError;
use wasm_bindgen::prelude::*;

#[wasm_bindgen(start)]
pub fn init_wasm() {
    #[cfg(feature = "dev")]
    console_error_panic_hook::set_once();
}

fn to_js_err(err: OgunError) -> JsValue {
    serde_wasm_bindgen::to_value(&err).unwrap_or_else(|_| JsValue::from_str(&err.to_string()))
}

#[wasm_bindgen]
pub fn eval_expression(expr: &str) -> Result<f64, JsValue> {
    core_eval(expr).map_err(to_js_err)
}

#[wasm_bindgen]
pub fn programmer_convert(input: &str) -> Result<JsValue, JsValue> {
    let res = core_prog_convert(input).map_err(to_js_err)?;
    serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
}

#[wasm_bindgen]
pub fn programmer_bitwise(a: &str, op: &str, b: Option<String>) -> Result<JsValue, JsValue> {
    let res = core_bitwise(a, op, b.as_deref()).map_err(to_js_err)?;
    serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
}

#[wasm_bindgen]
pub fn convert_unit(category: &str, value: f64, from: &str, to: &str) -> Result<JsValue, JsValue> {
    let res = core_convert_unit(category, value, from, to).map_err(to_js_err)?;
    serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
}

#[wasm_bindgen]
pub fn date_diff(from_ymd: &str, to_ymd: &str) -> Result<JsValue, JsValue> {
    let res = core_date_diff(from_ymd, to_ymd).map_err(to_js_err)?;
    serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
}

#[wasm_bindgen]
pub fn add_days_to_date(from_ymd: &str, days: i64) -> Result<String, JsValue> {
    core_add_days(from_ymd, days).map_err(to_js_err)
}

#[wasm_bindgen]
pub fn inspect_timestamp(input: &str) -> Result<JsValue, JsValue> {
    let res = core_timestamp(input).map_err(to_js_err)?;
    serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
}

#[wasm_bindgen]
pub fn world_clock(unix_seconds: Option<f64>, timezones: JsValue) -> Result<JsValue, JsValue> {
    let tzs: Vec<String> = serde_wasm_bindgen::from_value(timezones)
        .map_err(|e| to_js_err(OgunError::InvalidInput(e.to_string())))?;
    let res = core_world_clock(unix_seconds.map(|x| x as i64), &tzs).map_err(to_js_err)?;
    serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
}

#[wasm_bindgen]
pub fn parse_chmod_octal(input: &str) -> Result<JsValue, JsValue> {
    let res = core_chmod_octal(input).map_err(to_js_err)?;
    serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
}

#[wasm_bindgen]
pub fn parse_chmod_symbolic(input: &str) -> Result<JsValue, JsValue> {
    let res = core_chmod_symbolic(input).map_err(to_js_err)?;
    serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
}

#[wasm_bindgen]
pub fn calculate_subnet(cidr: &str) -> Result<JsValue, JsValue> {
    let res = core_subnet(cidr).map_err(to_js_err)?;
    serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
}

#[wasm_bindgen]
pub fn parse_user_agent(ua: &str) -> Result<JsValue, JsValue> {
    let res = core_ua(ua);
    serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
}

#[wasm_bindgen]
pub fn check_wcag_contrast(fg: &str, bg: &str) -> Result<JsValue, JsValue> {
    let res = core_wcag(fg, bg).map_err(to_js_err)?;
    serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
}

#[wasm_bindgen]
pub fn compute_aspect_ratio(
    width: u32,
    height: u32,
    diagonal_inches: Option<f64>,
) -> Result<JsValue, JsValue> {
    let res = core_aspect_ratio(width, height, diagonal_inches).map_err(to_js_err)?;
    serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
}

#[wasm_bindgen]
pub fn compute_split_bill(input: JsValue) -> Result<JsValue, JsValue> {
    let parsed: SplitBillInput = serde_wasm_bindgen::from_value(input)
        .map_err(|e| to_js_err(OgunError::InvalidInput(e.to_string())))?;
    let res = core_split_bill(&parsed).map_err(to_js_err)?;
    serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
}

#[wasm_bindgen]
pub fn compute_percentage_change(from: f64, to: f64) -> Result<f64, JsValue> {
    core_pct_change(from, to).map_err(to_js_err)
}

#[wasm_bindgen]
pub fn format_wifi_qr(ssid: &str, password: &str, security: &str, hidden: bool) -> String {
    core_wifi_payload(ssid, password, security, hidden)
}

#[wasm_bindgen]
pub fn generate_barcode(content: &str, options: JsValue) -> Result<JsValue, JsValue> {
    let opts: BarcodeOptions = serde_wasm_bindgen::from_value(options)
        .map_err(|e| to_js_err(OgunError::InvalidInput(e.to_string())))?;
    let generated = core_generate_barcode(content, &opts).map_err(to_js_err)?;

    let obj = Object::new();
    let png = Uint8Array::from(generated.png_bytes.as_slice());
    Reflect::set(
        &obj,
        &JsValue::from_str("svg"),
        &JsValue::from_str(&generated.svg),
    )?;
    Reflect::set(&obj, &JsValue::from_str("pngBytes"), &png)?;
    Reflect::set(
        &obj,
        &JsValue::from_str("width"),
        &JsValue::from(generated.width),
    )?;
    Reflect::set(
        &obj,
        &JsValue::from_str("height"),
        &JsValue::from(generated.height),
    )?;
    Ok(obj.into())
}

#[wasm_bindgen]
pub fn decode_barcode_image(bytes: &[u8]) -> Result<JsValue, JsValue> {
    let res = core_decode_barcode(bytes).map_err(to_js_err)?;
    serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
}
