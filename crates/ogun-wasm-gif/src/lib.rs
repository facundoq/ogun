//! WebAssembly bindings for `ogun-gif`.

use js_sys::{Array, Function, Object, Reflect, Uint8Array};
use ogun_common::{FnProgress, OgunError, Progress};
use ogun_gif::{
    SpeedOptions, analyze as core_analyze, change_speed as core_change_speed,
    decode_composited_frames as core_decode_frames, reverse as core_reverse,
    studio::{
        FrameEditOptions, GifStudioPipeline, OptimizeOptions, UtilityGifOptions,
        boomerang as core_boomerang, edit_frames as core_edit_frames,
        extract_frames_zip as core_extract_zip, generate_utility_gif as core_utility_gif,
        gif_to_spritesheet as core_to_sheet, optimize_palette as core_optimize,
        process_studio_pipeline as core_studio, spritesheet_to_gif as core_sheet_to_gif,
    },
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

fn make_progress(callback: Option<Function>) -> FnProgress<impl FnMut(Progress) -> bool> {
    FnProgress(move |p: Progress| {
        let Some(cb) = &callback else {
            return true;
        };
        let total_js = match p.total {
            Some(t) => JsValue::from_f64(t as f64),
            None => JsValue::UNDEFINED,
        };
        match cb.call3(
            &JsValue::NULL,
            &JsValue::from_f64(p.current as f64),
            &total_js,
            &JsValue::from_str(&p.stage),
        ) {
            Ok(val) => !matches!(val.as_bool(), Some(false)),
            Err(_) => true,
        }
    })
}

fn binary_output_to_js(out: &ogun_common::BinaryOutput) -> Result<JsValue, JsValue> {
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

/// Inspects GIF metadata (dimensions, frame count, timing, loop count, and color depth).
#[wasm_bindgen]
pub fn analyze_gif(bytes: &[u8]) -> Result<JsValue, JsValue> {
    let meta = core_analyze(bytes).map_err(|e| to_js_err(&e))?;
    serde_wasm_bindgen::to_value(&meta).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Decodes a GIF into composited RGBA frames and metadata.
#[wasm_bindgen]
pub fn decode_gif_frames(bytes: &[u8], on_progress: Option<Function>) -> Result<JsValue, JsValue> {
    let mut progress = make_progress(on_progress);
    let (meta, frames) = core_decode_frames(bytes, &mut progress).map_err(|e| to_js_err(&e))?;

    let obj = Object::new();
    let meta_js =
        serde_wasm_bindgen::to_value(&meta).map_err(|e| JsValue::from_str(&e.to_string()))?;
    let frames_js = Array::new_with_length(frames.len() as u32);

    for (idx, frame) in frames.into_iter().enumerate() {
        let f_obj = Object::new();
        let rgba = Uint8Array::from(frame.rgba.as_slice());
        Reflect::set(
            &f_obj,
            &JsValue::from_str("width"),
            &JsValue::from(frame.width),
        )?;
        Reflect::set(
            &f_obj,
            &JsValue::from_str("height"),
            &JsValue::from(frame.height),
        )?;
        Reflect::set(
            &f_obj,
            &JsValue::from_str("delayCs"),
            &JsValue::from(frame.delay_cs),
        )?;
        Reflect::set(&f_obj, &JsValue::from_str("rgba"), &rgba)?;
        frames_js.set(idx as u32, f_obj.into());
    }

    Reflect::set(&obj, &JsValue::from_str("metadata"), &meta_js)?;
    Reflect::set(&obj, &JsValue::from_str("frames"), &frames_js)?;
    Ok(obj.into())
}

/// Reverses the frame order of an animated GIF.
#[wasm_bindgen]
pub fn reverse_gif(bytes: &[u8], on_progress: Option<Function>) -> Result<JsValue, JsValue> {
    let mut progress = make_progress(on_progress);
    let out = core_reverse(bytes, &mut progress).map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}

/// Changes GIF playback speed or frame delays according to `options`.
#[wasm_bindgen]
pub fn change_gif_speed(
    bytes: &[u8],
    options: JsValue,
    on_progress: Option<Function>,
) -> Result<JsValue, JsValue> {
    let opts: SpeedOptions = serde_wasm_bindgen::from_value(options)
        .map_err(|e| to_js_err(&OgunError::InvalidInput(e.to_string())))?;
    let mut progress = make_progress(on_progress);
    let out = core_change_speed(bytes, opts, &mut progress).map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}

/// Appends reversed frames to create a seamless boomerang loop.
#[wasm_bindgen]
pub fn boomerang_gif(bytes: &[u8], on_progress: Option<Function>) -> Result<JsValue, JsValue> {
    let mut progress = make_progress(on_progress);
    let out = core_boomerang(bytes, &mut progress).map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}

/// Applies trimming, frame-skipping, or deduplication edits to a GIF.
#[wasm_bindgen]
pub fn edit_gif_frames(
    bytes: &[u8],
    options: JsValue,
    on_progress: Option<Function>,
) -> Result<JsValue, JsValue> {
    let opts: FrameEditOptions = serde_wasm_bindgen::from_value(options)
        .map_err(|e| to_js_err(&OgunError::InvalidInput(e.to_string())))?;
    let mut progress = make_progress(on_progress);
    let out = core_edit_frames(bytes, &opts, &mut progress).map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}

/// Extracts every composited GIF frame as a PNG inside a ZIP archive.
#[wasm_bindgen]
pub fn extract_gif_frames_zip(
    bytes: &[u8],
    on_progress: Option<Function>,
) -> Result<JsValue, JsValue> {
    let mut progress = make_progress(on_progress);
    let out = core_extract_zip(bytes, &mut progress).map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}

/// Packs composited GIF frames into a PNG spritesheet grid.
#[wasm_bindgen]
pub fn gif_to_spritesheet(
    bytes: &[u8],
    columns: u32,
    on_progress: Option<Function>,
) -> Result<JsValue, JsValue> {
    let mut progress = make_progress(on_progress);
    let out = core_to_sheet(bytes, columns, &mut progress).map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}

/// Slices a spritesheet image back into an animated GIF.
#[wasm_bindgen]
pub fn spritesheet_to_gif(
    bytes: &[u8],
    columns: u32,
    rows: u32,
    delay_cs: u16,
    on_progress: Option<Function>,
) -> Result<JsValue, JsValue> {
    let mut progress = make_progress(on_progress);
    let out = core_sheet_to_gif(bytes, columns, rows, delay_cs, &mut progress)
        .map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}

/// Quantizes and optimizes a GIF palette to shrink output size.
#[wasm_bindgen]
pub fn optimize_gif_palette(
    bytes: &[u8],
    options: JsValue,
    on_progress: Option<Function>,
) -> Result<JsValue, JsValue> {
    let opts: OptimizeOptions = serde_wasm_bindgen::from_value(options)
        .map_err(|e| to_js_err(&OgunError::InvalidInput(e.to_string())))?;
    let mut progress = make_progress(on_progress);
    let out = core_optimize(bytes, &opts, &mut progress).map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}

/// Executes the combined GIF studio editing pipeline.
#[wasm_bindgen]
pub fn process_gif_studio(
    bytes: &[u8],
    options: JsValue,
    on_progress: Option<Function>,
) -> Result<JsValue, JsValue> {
    let opts: GifStudioPipeline = serde_wasm_bindgen::from_value(options)
        .map_err(|e| to_js_err(&OgunError::InvalidInput(e.to_string())))?;
    let mut progress = make_progress(on_progress);
    let out = core_studio(bytes, &opts, &mut progress).map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}

/// Generates a synthetic utility GIF (solid, gradient, noise, placeholder, or spacer).
#[wasm_bindgen]
pub fn generate_utility_gif(
    options: JsValue,
    on_progress: Option<Function>,
) -> Result<JsValue, JsValue> {
    let opts: UtilityGifOptions = serde_wasm_bindgen::from_value(options)
        .map_err(|e| to_js_err(&OgunError::InvalidInput(e.to_string())))?;
    let mut progress = make_progress(on_progress);
    let out = core_utility_gif(&opts, &mut progress).map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}
