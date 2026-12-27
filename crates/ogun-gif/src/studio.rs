use crate::{CompositedFrame, GifRepeat, decode_composited_frames, encode_rgba_frames};
use ogun_common::{BinaryOutput, OgunError, ProgressSink, Result};
use ogun_media_core::{
    RgbaFrame,
    filters::{
        FilterOptions, RedactionMode, RegionRect, apply_filters, chroma_key, clean_alpha_edges,
        fill_transparent, redact_region,
    },
    palette::{
        PalettePreset, extract_dominant_palette, preset_palette, quantize_to_palette, replace_color,
    },
    parse_hex_color,
    text::draw_text_overlay,
    transform::{
        ResizeFilter, ShapeMask, add_border_padding, apply_shape_mask, crop, flip_horizontal,
        flip_vertical, resize, rotate_degrees,
    },
};
use serde::{Deserialize, Serialize};
use std::io::{Cursor, Write};
use zip::{ZipWriter, write::SimpleFileOptions};

fn to_media(f: &CompositedFrame) -> Result<RgbaFrame> {
    RgbaFrame::new(u32::from(f.width), u32::from(f.height), f.rgba.clone())
}

fn from_media(f: RgbaFrame, delay_cs: u16) -> Result<CompositedFrame> {
    let w = u16::try_from(f.width)
        .map_err(|_| OgunError::InvalidInput("GIF width exceeds 65535".to_string()))?;
    let h = u16::try_from(f.height)
        .map_err(|_| OgunError::InvalidInput("GIF height exceeds 65535".to_string()))?;
    Ok(CompositedFrame {
        width: w,
        height: h,
        delay_cs,
        rgba: f.rgba,
    })
}

// ── Tool 2: Frame Editor & Sequence ZIP Exporter ──

/// Options for trimming, decimating, freezing, or changing loop settings on GIF frames.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrameEditOptions {
    /// Optional inclusive 0-based start frame index.
    pub start_frame: Option<usize>,
    /// Optional inclusive 0-based end frame index.
    pub end_frame: Option<usize>,
    /// Keep every Nth frame (default 1 = keep all).
    #[serde(default = "default_step")]
    pub step: usize,
    /// Optional 0-based frame index to freeze/duplicate extra times.
    pub freeze_frame: Option<usize>,
    /// Additional repeats to hold the final frame.
    #[serde(default)]
    pub freeze_repeats: usize,
    /// Optional loop-count override.
    pub repeat: Option<GifRepeat>,
}

fn default_step() -> usize {
    1
}

/// Applies frame selection, reversal, freeze, and loop edits to a GIF.
pub fn edit_frames(
    bytes: &[u8],
    opts: &FrameEditOptions,
    progress: &mut dyn ProgressSink,
) -> Result<BinaryOutput> {
    let (meta, frames) = decode_composited_frames(bytes, progress)?;
    let start = opts
        .start_frame
        .unwrap_or(0)
        .min(frames.len().saturating_sub(1));
    let end = opts.end_frame.unwrap_or(frames.len()).min(frames.len());
    if start >= end {
        return Err(OgunError::InvalidInput(
            "Invalid trim frame range".to_string(),
        ));
    }
    let step = opts.step.max(1);
    let mut edited = Vec::new();
    for (idx, frame) in frames[start..end].iter().enumerate() {
        if idx % step == 0 {
            edited.push(frame.clone());
            if opts.freeze_frame == Some(start + idx) {
                for _ in 0..opts.freeze_repeats.min(30) {
                    edited.push(frame.clone());
                }
            }
        }
    }
    if edited.is_empty() {
        return Err(OgunError::InvalidInput(
            "No frames remaining after edit".to_string(),
        ));
    }
    let repeat = opts.repeat.unwrap_or(meta.repeat);
    let encoded = encode_rgba_frames(meta.width, meta.height, repeat, &edited, progress)?;
    Ok(BinaryOutput::new(encoded, "image/gif", "gif")
        .with_stat("inputBytes", bytes.len())
        .with_stat("frameCount", edited.len()))
}

/// Exports every composited GIF frame as a PNG inside a ZIP archive.
pub fn extract_frames_zip(bytes: &[u8], progress: &mut dyn ProgressSink) -> Result<BinaryOutput> {
    let (meta, frames) = decode_composited_frames(bytes, progress)?;
    let total = frames.len() as u64;
    let mut cursor = Cursor::new(Vec::new());
    {
        let mut zip = ZipWriter::new(&mut cursor);
        let opts =
            SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
        for (i, frame) in frames.iter().enumerate() {
            let img = image::RgbaImage::from_raw(
                u32::from(frame.width),
                u32::from(frame.height),
                frame.rgba.clone(),
            )
            .ok_or_else(|| OgunError::Processing("Invalid frame buffer".to_string()))?;
            let mut png_buf = Cursor::new(Vec::new());
            image::DynamicImage::ImageRgba8(img)
                .write_to(&mut png_buf, image::ImageFormat::Png)
                .map_err(|e| OgunError::Processing(format!("PNG encode failed: {e}")))?;

            zip.start_file(format!("frame_{:04}.png", i + 1), opts)
                .map_err(|e| OgunError::Processing(e.to_string()))?;
            zip.write_all(&png_buf.into_inner())?;
            progress.check((i + 1) as u64, Some(total), "Packing PNG frames")?;
        }
        zip.finish()
            .map_err(|e| OgunError::Processing(e.to_string()))?;
    }
    Ok(
        BinaryOutput::new(cursor.into_inner(), "application/zip", "zip")
            .with_stat("frameCount", meta.frame_count),
    )
}

// ── Tool 3: GIF Maker & Sprite Sheet Studio ──

/// Packs composited GIF frames into a tiled PNG spritesheet.
pub fn gif_to_spritesheet(
    bytes: &[u8],
    columns: u32,
    progress: &mut dyn ProgressSink,
) -> Result<BinaryOutput> {
    let (meta, frames) = decode_composited_frames(bytes, progress)?;
    let cols = columns.clamp(1, frames.len().max(1) as u32);
    let rows = (frames.len() as u32).div_ceil(cols);
    let fw = u32::from(meta.width);
    let fh = u32::from(meta.height);
    let sheet_w = fw
        .checked_mul(cols)
        .ok_or_else(|| OgunError::InvalidInput("Sprite sheet width overflow".to_string()))?;
    let sheet_h = fh
        .checked_mul(rows)
        .ok_or_else(|| OgunError::InvalidInput("Sprite sheet height overflow".to_string()))?;
    if sheet_w > 16384 || sheet_h > 16384 || u64::from(sheet_w) * u64::from(sheet_h) > 64_000_000 {
        return Err(OgunError::InvalidInput(
            "Sprite sheet dimensions exceed maximum allowed size".to_string(),
        ));
    }
    let mut sheet = RgbaFrame::filled(sheet_w, sheet_h, [0, 0, 0, 0]);

    for (i, frame) in frames.iter().enumerate() {
        let col = (i as u32) % cols;
        let row = (i as u32) / cols;
        let ox = col * fw;
        let oy = row * fh;
        let src = to_media(frame)?;
        for y in 0..fh {
            for x in 0..fw {
                sheet.set_pixel(ox + x, oy + y, src.get_pixel(x, y));
            }
        }
    }

    let img = sheet.to_image_buffer()?;
    let mut png_buf = Cursor::new(Vec::new());
    image::DynamicImage::ImageRgba8(img)
        .write_to(&mut png_buf, image::ImageFormat::Png)
        .map_err(|e| OgunError::Processing(format!("Sprite sheet PNG encode failed: {e}")))?;

    Ok(BinaryOutput::new(png_buf.into_inner(), "image/png", "png")
        .with_stat("width", sheet.width)
        .with_stat("height", sheet.height)
        .with_stat("columns", cols)
        .with_stat("rows", rows)
        .with_stat("frameCount", frames.len()))
}

/// Slices a tiled spritesheet image into an animated GIF.
pub fn spritesheet_to_gif(
    image_bytes: &[u8],
    columns: u32,
    rows: u32,
    delay_cs: u16,
    progress: &mut dyn ProgressSink,
) -> Result<BinaryOutput> {
    if columns == 0 || rows == 0 {
        return Err(OgunError::InvalidInput(
            "columns and rows must be >= 1".to_string(),
        ));
    }
    let img = image::load_from_memory(image_bytes)
        .map_err(|e| OgunError::UnsupportedFormat(format!("Failed to decode sprite sheet: {e}")))?
        .to_rgba8();
    let frame = RgbaFrame::from_image_buffer(img);
    let tile_w = frame.width / columns;
    let tile_h = frame.height / rows;
    if tile_w == 0 || tile_h == 0 {
        return Err(OgunError::InvalidInput(
            "Grid exceeds image dimensions".to_string(),
        ));
    }

    let mut frames = Vec::new();
    for r in 0..rows {
        for c in 0..columns {
            let tile = crop(&frame, c * tile_w, r * tile_h, tile_w, tile_h)?;
            frames.push(from_media(tile, delay_cs.max(2))?);
        }
    }
    let w = frames[0].width;
    let h = frames[0].height;
    let encoded = encode_rgba_frames(w, h, GifRepeat::Infinite, &frames, progress)?;
    Ok(BinaryOutput::new(encoded, "image/gif", "gif")
        .with_stat("frameCount", frames.len())
        .with_stat("width", w)
        .with_stat("height", h))
}

// ── Tool 4: Boomerang, Loop Count & Fade Transitions ──

/// Appends reversed intermediate frames to form a seamless back-and-forth loop.
pub fn boomerang(bytes: &[u8], progress: &mut dyn ProgressSink) -> Result<BinaryOutput> {
    let (meta, mut frames) = decode_composited_frames(bytes, progress)?;
    if frames.len() > 2 {
        let mut tail: Vec<CompositedFrame> = frames[1..frames.len() - 1].to_vec();
        tail.reverse();
        frames.extend(tail);
    }
    let encoded = encode_rgba_frames(meta.width, meta.height, meta.repeat, &frames, progress)?;
    Ok(BinaryOutput::new(encoded, "image/gif", "gif")
        .with_stat("inputBytes", bytes.len())
        .with_stat("frameCount", frames.len()))
}

// ── Tool 5: Optimizer, Quantizer & Palette Studio ──

/// Palette quantization, dithering, and color-replacement settings for GIF optimization.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OptimizeOptions {
    /// Target max palette colors (2..=256). Default 64.
    pub max_colors: Option<usize>,
    /// Enable Floyd-Steinberg dithering during quantization.
    #[serde(default = "default_true")]
    pub dither: bool,
    /// Optional fixed retro/web palette preset.
    pub preset: Option<PalettePreset>,
    /// Source hex color to replace.
    pub replace_from: Option<String>,
    /// Replacement hex color.
    pub replace_to: Option<String>,
    /// RGB distance tolerance for color replacement.
    #[serde(default = "default_tol")]
    pub replace_tolerance: u8,
}

fn default_true() -> bool {
    true
}
fn default_tol() -> u8 {
    32
}

/// Reduces and optimizes a GIF palette according to `opts`.
pub fn optimize_palette(
    bytes: &[u8],
    opts: &OptimizeOptions,
    progress: &mut dyn ProgressSink,
) -> Result<BinaryOutput> {
    let (meta, frames) = decode_composited_frames(bytes, progress)?;
    let replace_pair = match (&opts.replace_from, &opts.replace_to) {
        (Some(f), Some(t)) if !f.is_empty() && !t.is_empty() => {
            let fc = parse_hex_color(f)?;
            let tc = parse_hex_color(t)?;
            Some(([fc[0], fc[1], fc[2]], [tc[0], tc[1], tc[2]]))
        }
        _ => None,
    };

    let pal = if let Some(preset) = opts.preset {
        preset_palette(preset)
    } else {
        let k = opts.max_colors.unwrap_or(64).clamp(2, 64);
        extract_dominant_palette(&to_media(&frames[0])?, k)
    };

    let mut out_frames = Vec::with_capacity(frames.len());
    for frame in &frames {
        let mut rf = to_media(frame)?;
        if let Some((from_rgb, to_rgb)) = replace_pair {
            rf = replace_color(&rf, from_rgb, to_rgb, opts.replace_tolerance);
        }
        rf = quantize_to_palette(&rf, &pal, opts.dither);
        out_frames.push(from_media(rf, frame.delay_cs)?);
    }

    let encoded = encode_rgba_frames(meta.width, meta.height, meta.repeat, &out_frames, progress)?;
    Ok(BinaryOutput::new(encoded, "image/gif", "gif")
        .with_stat("inputBytes", bytes.len())
        .with_stat("paletteColors", pal.len())
        .with_stat("frameCount", out_frames.len()))
}

// ── Tool 6, 7, 8, 9: Unified Frame Transform / Chroma / Filters / Text Overlay ──

/// Combined resize, transform, mask, filter, redaction, and caption pipeline for GIFs.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GifStudioPipeline {
    /// Optional target width in pixels.
    pub width: Option<u32>,
    /// Optional target height in pixels.
    pub height: Option<u32>,
    /// Optional rotation angle in degrees.
    pub rotate_deg: Option<f64>,
    /// Flip horizontally.
    #[serde(default)]
    pub flip_h: bool,
    /// Flip vertically.
    #[serde(default)]
    pub flip_v: bool,
    /// Optional solid border width in pixels.
    pub border_px: Option<u32>,
    /// Border color in `#RRGGBB` format.
    pub border_color: Option<String>,
    /// Optional geometric alpha mask.
    pub shape_mask: Option<ShapeMask>,
    /// Corner radius for rounded masks.
    pub mask_radius: Option<u32>,
    /// Optional chroma-key background color to make transparent.
    pub chroma_key_hex: Option<String>,
    /// Color tolerance for chroma-key removal.
    #[serde(default = "default_tol")]
    pub chroma_tolerance: u8,
    /// Optional background color used to flatten transparency.
    pub fill_bg_hex: Option<String>,
    /// Remove semi-transparent fringe pixels along alpha edges.
    #[serde(default)]
    pub clean_edges: bool,
    /// Optional pixel filter adjustments.
    pub filters: Option<FilterOptions>,
    /// Optional rectangular region to redact.
    pub redact_rect: Option<RegionRect>,
    /// Redaction style applied to `redact_rect`.
    pub redact_mode: Option<RedactionMode>,
    /// Block size or blur radius for redaction.
    #[serde(default = "default_redact_strength")]
    pub redact_strength: u32,
    /// Optional text overlay caption.
    pub caption: Option<String>,
    /// Animate caption horizontally across frames.
    #[serde(default)]
    pub marquee: bool,
    /// Overlay elapsed playback timer.
    #[serde(default)]
    pub show_timer: bool,
    /// Overlay frame index counter.
    #[serde(default)]
    pub show_frame_counter: bool,
    /// Integer pixel scale for bitmap overlay text.
    #[serde(default = "default_text_scale")]
    pub text_scale: u32,
}

fn default_redact_strength() -> u32 {
    8
}
fn default_text_scale() -> u32 {
    2
}

/// Runs the full GIF studio processing pipeline on every composited frame.
pub fn process_studio_pipeline(
    bytes: &[u8],
    pipe: &GifStudioPipeline,
    progress: &mut dyn ProgressSink,
) -> Result<BinaryOutput> {
    let (meta, frames) = decode_composited_frames(bytes, progress)?;
    let border_col = pipe
        .border_color
        .as_deref()
        .map(parse_hex_color)
        .transpose()?
        .unwrap_or([24, 24, 27, 255]);
    let chroma_col = pipe
        .chroma_key_hex
        .as_deref()
        .filter(|s| !s.is_empty())
        .map(parse_hex_color)
        .transpose()?;
    let fill_col = pipe
        .fill_bg_hex
        .as_deref()
        .filter(|s| !s.is_empty())
        .map(parse_hex_color)
        .transpose()?;

    let mut elapsed_ms = 0u64;
    let total = frames.len();
    let mut processed = Vec::with_capacity(total);

    for (idx, frame) in frames.iter().enumerate() {
        let mut rf = to_media(frame)?;

        if let Some(col) = chroma_col {
            rf = chroma_key(&rf, [col[0], col[1], col[2]], pipe.chroma_tolerance, 16);
        }
        if pipe.clean_edges {
            rf = clean_alpha_edges(&rf, 128);
        }
        if let Some(bg) = fill_col {
            rf = fill_transparent(&rf, bg);
        }
        if let Some(flt) = &pipe.filters {
            rf = apply_filters(&rf, flt, idx as u32);
        }
        if let (Some(rect), Some(mode)) = (pipe.redact_rect, pipe.redact_mode) {
            rf = redact_region(&rf, rect, mode, pipe.redact_strength, [9, 9, 11, 255]);
        }
        if pipe.flip_h {
            rf = flip_horizontal(&rf);
        }
        if pipe.flip_v {
            rf = flip_vertical(&rf);
        }
        if let Some(deg) = pipe.rotate_deg
            && deg.abs() > 0.01
        {
            rf = rotate_degrees(&rf, deg);
        }
        if let (Some(w), Some(h)) = (pipe.width, pipe.height) {
            rf = resize(&rf, w, h, ResizeFilter::Lanczos3)?;
        }
        if let Some(mask) = pipe.shape_mask {
            rf = apply_shape_mask(&rf, mask, pipe.mask_radius.unwrap_or(16));
        }
        if let Some(b) = pipe.border_px
            && b > 0
        {
            let clamped = b.min(2048);
            rf = add_border_padding(&rf, clamped, clamped, clamped, clamped, border_col);
        }

        // Overlays (caption / marquee / timer / frame counter)
        let scale = pipe.text_scale.clamp(1, 6);
        if let Some(cap) = &pipe.caption
            && !cap.trim().is_empty()
        {
            let text_w = (cap.chars().count() as i32) * (6 * scale as i32);
            let x = if pipe.marquee {
                let span = (rf.width as i32) + text_w;
                let offset = ((idx as i32) * span) / (total.max(1) as i32);
                (rf.width as i32) - offset
            } else {
                ((rf.width as i32) - text_w) / 2
            };
            let y = (rf.height as i32) - (9 * scale as i32) - 4;
            draw_text_overlay(
                &mut rf,
                cap,
                x.max(2),
                y.max(2),
                scale,
                [255, 255, 255, 255],
                Some([9, 9, 11, 255]),
            );
        }
        if pipe.show_timer {
            let label = format!("{:.2}S", elapsed_ms as f64 / 1000.0);
            draw_text_overlay(
                &mut rf,
                &label,
                4,
                4,
                scale,
                [251, 146, 60, 255],
                Some([9, 9, 11, 255]),
            );
        }
        if pipe.show_frame_counter {
            let label = format!("#{}/{}", idx + 1, total);
            draw_text_overlay(
                &mut rf,
                &label,
                4,
                if pipe.show_timer {
                    14 * scale as i32
                } else {
                    4
                },
                scale,
                [52, 211, 153, 255],
                Some([9, 9, 11, 255]),
            );
        }

        elapsed_ms += u64::from(frame.delay_cs.max(1)) * 10;
        processed.push(from_media(rf, frame.delay_cs)?);
        progress.check(
            (idx + 1) as u64,
            Some(total as u64),
            "Processing GIF studio pipeline",
        )?;
    }

    let out_w = processed[0].width;
    let out_h = processed[0].height;
    let encoded = encode_rgba_frames(out_w, out_h, meta.repeat, &processed, progress)?;
    Ok(BinaryOutput::new(encoded, "image/gif", "gif")
        .with_stat("inputBytes", bytes.len())
        .with_stat("width", out_w)
        .with_stat("height", out_h)
        .with_stat("frameCount", processed.len()))
}

// ── Tool 10: Utility & Placeholder GIF Generator ──

/// Procedural GIF template kind.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum UtilityGifKind {
    /// Solid black fill or solid-color frame.
    Solid,
    /// Animated color gradient sweep.
    Gradient,
    /// Animated pseudo-random pixel noise.
    Noise,
    /// Labeled dimension placeholder graphic.
    Placeholder,
    /// 1x1 transparent spacer GIF.
    Spacer,
}

/// Parameters for generating synthetic utility GIFs.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UtilityGifOptions {
    /// Synthetic GIF generator variant.
    pub kind: UtilityGifKind,
    /// Width in pixels.
    #[serde(default = "default_dim")]
    pub width: u16,
    /// Height in pixels.
    #[serde(default = "default_dim")]
    pub height: u16,
    /// Number of frames to generate.
    #[serde(default = "default_frames")]
    pub frames: usize,
    /// Frame display delay in centiseconds (`1/100` s).
    #[serde(default = "default_delay")]
    pub delay_cs: u16,
    /// Primary hex color.
    #[serde(default = "default_color_a")]
    pub color_a: String,
    /// Secondary hex color.
    #[serde(default = "default_color_b")]
    pub color_b: String,
    /// Optional placeholder text label.
    #[serde(default)]
    pub label: Option<String>,
}

fn default_dim() -> u16 {
    128
}
fn default_frames() -> usize {
    6
}
fn default_delay() -> u16 {
    12
}
fn default_color_a() -> String {
    "#EA580C".to_string()
}
fn default_color_b() -> String {
    "#0F172A".to_string()
}

/// Generates a solid, gradient, noise, placeholder, or transparent spacer GIF.
pub fn generate_utility_gif(
    opts: &UtilityGifOptions,
    progress: &mut dyn ProgressSink,
) -> Result<BinaryOutput> {
    if matches!(opts.kind, UtilityGifKind::Spacer) {
        let frame = CompositedFrame {
            width: 1,
            height: 1,
            delay_cs: 10,
            rgba: vec![0, 0, 0, 0],
        };
        let encoded = encode_rgba_frames(1, 1, GifRepeat::Finite(0), &[frame], progress)?;
        return Ok(BinaryOutput::new(encoded, "image/gif", "gif")
            .with_stat("width", 1)
            .with_stat("height", 1)
            .with_stat("frameCount", 1));
    }

    let w = opts.width.clamp(1, 1024);
    let h = opts.height.clamp(1, 1024);
    let n_frames = opts.frames.clamp(1, 60);
    let col_a = parse_hex_color(&opts.color_a)?;
    let col_b = parse_hex_color(&opts.color_b)?;

    let mut out_frames = Vec::with_capacity(n_frames);
    let mut seed = 0xCAFE_BABEu32;

    for fi in 0..n_frames {
        let mut rf = RgbaFrame::filled(u32::from(w), u32::from(h), col_a);
        match opts.kind {
            UtilityGifKind::Solid => {}
            UtilityGifKind::Gradient => {
                let phase = (fi as f32) / (n_frames.max(1) as f32);
                for y in 0..u32::from(h) {
                    for x in 0..u32::from(w) {
                        let t = ((x as f32 / f32::from(w)) + phase) % 1.0;
                        let px = [
                            f32::from(col_a[0]).mul_add(1.0 - t, f32::from(col_b[0]) * t) as u8,
                            f32::from(col_a[1]).mul_add(1.0 - t, f32::from(col_b[1]) * t) as u8,
                            f32::from(col_a[2]).mul_add(1.0 - t, f32::from(col_b[2]) * t) as u8,
                            255,
                        ];
                        rf.set_pixel(x, y, px);
                    }
                }
            }
            UtilityGifKind::Noise => {
                for px in rf.rgba.as_chunks_mut::<4>().0 {
                    seed ^= seed << 13;
                    seed ^= seed >> 17;
                    seed ^= seed << 5;
                    px[0] = (seed & 0xFF) as u8;
                    px[1] = ((seed >> 8) & 0xFF) as u8;
                    px[2] = ((seed >> 16) & 0xFF) as u8;
                    px[3] = 255;
                }
            }
            UtilityGifKind::Placeholder => {
                rf = RgbaFrame::filled(u32::from(w), u32::from(h), col_b);
                let text = opts.label.clone().unwrap_or_else(|| format!("{w}x{h}"));
                let scale = (u32::from(w) / 60).clamp(1, 4);
                let tx = (i32::from(w) - (text.len() as i32 * 6 * scale as i32)) / 2;
                let ty = (i32::from(h) - 7 * scale as i32) / 2;
                draw_text_overlay(&mut rf, &text, tx.max(2), ty.max(2), scale, col_a, None);
            }
            UtilityGifKind::Spacer => {
                return Err(OgunError::InvalidInput(
                    "Spacer GIF generation should be handled before frame loop".to_string(),
                ));
            }
        }
        out_frames.push(from_media(rf, opts.delay_cs.max(2))?);
    }

    let encoded = encode_rgba_frames(w, h, GifRepeat::Infinite, &out_frames, progress)?;
    Ok(BinaryOutput::new(encoded, "image/gif", "gif")
        .with_stat("width", w)
        .with_stat("height", h)
        .with_stat("frameCount", out_frames.len()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::build_test_gif;
    use ogun_common::NoopProgress;

    #[test]
    fn studio_pipeline_boomerang_spritesheet_and_utility_gif_work() {
        let mut p = NoopProgress;
        let sample = build_test_gif(
            16,
            16,
            &[
                ([255, 0, 0, 255], 10),
                ([0, 255, 0, 255], 10),
                ([0, 0, 255, 255], 10),
            ],
            GifRepeat::Infinite,
        )
        .unwrap();

        let boom = boomerang(&sample, &mut p).unwrap();
        assert_eq!(crate::analyze(&boom.bytes).unwrap().frame_count, 4);

        let sheet = gif_to_spritesheet(&sample, 3, &mut p).unwrap();
        let rebuilt = spritesheet_to_gif(&sheet.bytes, 3, 1, 10, &mut p).unwrap();
        assert_eq!(crate::analyze(&rebuilt.bytes).unwrap().frame_count, 3);

        let styled = process_studio_pipeline(
            &sample,
            &GifStudioPipeline {
                width: Some(24),
                height: Some(24),
                shape_mask: Some(ShapeMask::Circle),
                caption: Some("OGUN".to_string()),
                show_frame_counter: true,
                ..Default::default()
            },
            &mut p,
        )
        .unwrap();
        let meta = crate::analyze(&styled.bytes).unwrap();
        assert_eq!((meta.width, meta.height), (24, 24));

        let spacer = generate_utility_gif(
            &UtilityGifOptions {
                kind: UtilityGifKind::Spacer,
                width: 1,
                height: 1,
                frames: 1,
                delay_cs: 10,
                color_a: "#000000".to_string(),
                color_b: "#FFFFFF".to_string(),
                label: None,
            },
            &mut p,
        )
        .unwrap();
        assert_eq!(crate::analyze(&spacer.bytes).unwrap().width, 1);
    }
}
