//! Animated GIF metadata inspection, composited RGBA frame decoding, reversal, speed editing, and studio pipelines.
//!
//! # Examples
//!
//! ```
//! use ogun_common::NoopProgress;
//! use ogun_gif::{GifRepeat, analyze, build_test_gif, reverse};
//!
//! let gif = build_test_gif(
//!     4,
//!     4,
//!     &[([255, 0, 0, 255], 10), ([0, 0, 255, 255], 10)],
//!     GifRepeat::Infinite,
//! )?;
//! let meta = analyze(&gif)?;
//! assert_eq!(meta.frame_count, 2);
//! let mut progress = NoopProgress;
//! let reversed = reverse(&gif, &mut progress)?;
//! assert!(!reversed.bytes.is_empty());
//! # Ok::<(), ogun_common::OgunError>(())
//! ```

/// GIF frame editing, palette optimization, spritesheet conversion, studio pipeline, and utility generators.
pub mod studio;

use gif::{ColorOutput, DecodeOptions, DisposalMethod, Encoder, Frame, Repeat};
use ogun_common::{BinaryOutput, OgunError, ProgressSink, Result};
use serde::{Deserialize, Serialize};
use std::borrow::Cow;
use std::io::Cursor;

/// GIF animation looping directive.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "mode", content = "count", rename_all = "lowercase")]
pub enum GifRepeat {
    /// Loop animation indefinitely.
    Infinite,
    /// Repeat animation a fixed number of times.
    Finite(u16),
}

impl From<Repeat> for GifRepeat {
    fn from(value: Repeat) -> Self {
        match value {
            Repeat::Infinite => Self::Infinite,
            Repeat::Finite(n) => Self::Finite(n),
        }
    }
}

impl From<GifRepeat> for Repeat {
    fn from(value: GifRepeat) -> Self {
        match value {
            GifRepeat::Infinite => Self::Infinite,
            GifRepeat::Finite(n) => Self::Finite(n),
        }
    }
}

/// Timing, geometry, disposal, and transparency metadata for a single GIF frame.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GifFrameInfo {
    /// Zero-based index of the item.
    pub index: usize,
    /// Frame display delay in centiseconds (`1/100` s).
    pub delay_cs: u16,
    /// Frame display delay in milliseconds.
    pub delay_ms: u32,
    /// Horizontal frame offset within the logical canvas.
    pub left: u16,
    /// Vertical frame offset within the logical canvas.
    pub top: u16,
    /// Width in pixels.
    pub width: u16,
    /// Height in pixels.
    pub height: u16,
    /// GIF frame disposal method label.
    pub disposal: String,
    /// Transparent palette index if defined.
    pub transparent_index: Option<u8>,
}

/// Global metadata and frame inventory for an animated GIF.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GifMetadata {
    /// Width in pixels.
    pub width: u16,
    /// Height in pixels.
    pub height: u16,
    /// Total input file size in bytes.
    pub file_size: usize,
    /// Total number of animation frames.
    pub frame_count: usize,
    /// Sum of all frame delays in milliseconds.
    pub total_duration_ms: u64,
    /// Average playback rate in frames per second.
    pub average_fps: f64,
    /// Animation looping policy.
    pub repeat: GifRepeat,
    /// Whether any frame uses transparency.
    pub has_transparency: bool,
    /// Global color table entries formatted as `#RRGGBB`.
    pub global_palette: Vec<String>,
    /// Per-frame metadata entries.
    pub frames: Vec<GifFrameInfo>,
}

/// Fully composited RGBA frame on the logical screen canvas.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CompositedFrame {
    /// Width in pixels.
    pub width: u16,
    /// Height in pixels.
    pub height: u16,
    /// Frame display delay in centiseconds (`1/100` s).
    pub delay_cs: u16,
    /// Packed row-major RGBA pixel data.
    pub rgba: Vec<u8>,
}

/// Options controlling GIF frame delay scaling or target FPS.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpeedOptions {
    /// Speed multiplier (e.g., 2.0 = twice as fast, 0.5 = half speed).
    pub factor: Option<f64>,
    /// Target constant FPS across all frames. Takes precedence if set.
    pub target_fps: Option<f64>,
    /// Minimum per-frame delay in centiseconds (1 cs = 10ms). Default 2 (20ms browser floor).
    #[serde(default = "default_min_delay_cs")]
    pub min_delay_cs: u16,
}

fn default_min_delay_cs() -> u16 {
    2
}

impl Default for SpeedOptions {
    fn default() -> Self {
        Self {
            factor: Some(1.0),
            target_fps: None,
            min_delay_cs: default_min_delay_cs(),
        }
    }
}

const MAX_GIF_FRAMES: usize = 5_000;
const MAX_GIF_CANVAS_PIXELS: usize = 4096 * 4096;
const MAX_GIF_TOTAL_RGBA_BYTES: usize = 256 * 1024 * 1024;

fn validate_gif_header(bytes: &[u8]) -> Result<()> {
    if bytes.len() < 6 {
        return Err(OgunError::InvalidInput(
            "Input is too short to be a valid GIF file".to_string(),
        ));
    }
    if &bytes[..6] != b"GIF89a" && &bytes[..6] != b"GIF87a" {
        return Err(OgunError::UnsupportedFormat(
            "Input does not start with a GIF87a or GIF89a header".to_string(),
        ));
    }
    Ok(())
}

fn disposal_label(d: DisposalMethod) -> &'static str {
    match d {
        DisposalMethod::Any => "any",
        DisposalMethod::Keep => "keep",
        DisposalMethod::Background => "background",
        DisposalMethod::Previous => "previous",
    }
}

fn effective_delay_ms(delay_cs: u16) -> u32 {
    // Most browsers clamp 0 or 1 cs GIF delays to 100ms when displaying,
    // while reporting raw delay_cs for inspection; for duration/FPS calculation
    // treat 0 cs as 100ms if completely unset, else delay_cs * 10.
    if delay_cs == 0 {
        100
    } else {
        u32::from(delay_cs) * 10
    }
}

/// Inspect GIF header, dimensions, file size, frame metadata, FPS, loop count,
/// transparency, and global color palette.
pub fn analyze(bytes: &[u8]) -> Result<GifMetadata> {
    validate_gif_header(bytes)?;

    let mut opts = DecodeOptions::new();
    opts.set_color_output(ColorOutput::Indexed);
    let mut decoder = opts
        .read_info(Cursor::new(bytes))
        .map_err(|e| OgunError::Processing(format!("Failed to decode GIF header: {e}")))?;

    let width = decoder.width();
    let height = decoder.height();
    let repeat = GifRepeat::from(decoder.repeat());
    let global_palette = decoder
        .global_palette()
        .map(|pal| {
            pal.as_chunks::<3>()
                .0
                .iter()
                .map(|rgb| format!("#{:02X}{:02X}{:02X}", rgb[0], rgb[1], rgb[2]))
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();

    let mut frames = Vec::new();
    let mut has_transparency = false;
    let mut total_duration_ms: u64 = 0;

    while let Some(frame) = decoder
        .read_next_frame()
        .map_err(|e| OgunError::Processing(format!("Failed to decode GIF frame: {e}")))?
    {
        if frames.len() >= MAX_GIF_FRAMES {
            return Err(OgunError::InvalidInput(format!(
                "GIF exceeds maximum allowed frame count ({MAX_GIF_FRAMES})"
            )));
        }
        if frame.transparent.is_some() {
            has_transparency = true;
        }
        let delay_ms = effective_delay_ms(frame.delay);
        total_duration_ms += u64::from(delay_ms);
        frames.push(GifFrameInfo {
            index: frames.len(),
            delay_cs: frame.delay,
            delay_ms,
            left: frame.left,
            top: frame.top,
            width: frame.width,
            height: frame.height,
            disposal: disposal_label(frame.dispose).to_string(),
            transparent_index: frame.transparent,
        });
    }

    if frames.is_empty() {
        return Err(OgunError::InvalidInput(
            "GIF contains zero image frames".to_string(),
        ));
    }

    let average_fps = if total_duration_ms > 0 {
        ((frames.len() as f64) / (total_duration_ms as f64 / 1000.0) * 100.0).round() / 100.0
    } else {
        0.0
    };

    Ok(GifMetadata {
        width,
        height,
        file_size: bytes.len(),
        frame_count: frames.len(),
        total_duration_ms,
        average_fps,
        repeat,
        has_transparency,
        global_palette,
        frames,
    })
}

/// Decode all frames of a GIF into fully composited RGBA buffers on the logical
/// screen canvas, respecting frame offsets, transparency, and disposal methods.
pub fn decode_composited_frames(
    bytes: &[u8],
    progress: &mut dyn ProgressSink,
) -> Result<(GifMetadata, Vec<CompositedFrame>)> {
    let meta = analyze(bytes)?;
    let total_frames = meta.frame_count as u64;
    progress.check(0, Some(total_frames), "Decoding GIF frames")?;

    let mut opts = DecodeOptions::new();
    opts.set_color_output(ColorOutput::RGBA);
    let mut decoder = opts
        .read_info(Cursor::new(bytes))
        .map_err(|e| OgunError::Processing(format!("Failed to open GIF decoder: {e}")))?;

    let canvas_w = usize::from(decoder.width());
    let canvas_h = usize::from(decoder.height());
    let canvas_pixels = canvas_w
        .checked_mul(canvas_h)
        .ok_or_else(|| OgunError::InvalidInput("GIF canvas dimensions overflow".to_string()))?;
    if canvas_pixels > MAX_GIF_CANVAS_PIXELS {
        return Err(OgunError::InvalidInput(format!(
            "GIF canvas exceeds maximum allowed pixel count ({MAX_GIF_CANVAS_PIXELS})"
        )));
    }
    let frame_bytes = canvas_pixels
        .checked_mul(4)
        .ok_or_else(|| OgunError::InvalidInput("GIF frame buffer size overflow".to_string()))?;
    let total_bytes = frame_bytes
        .checked_mul(meta.frame_count)
        .ok_or_else(|| OgunError::InvalidInput("GIF total frame memory overflow".to_string()))?;
    if total_bytes > MAX_GIF_TOTAL_RGBA_BYTES {
        return Err(OgunError::InvalidInput(format!(
            "GIF decoded frames exceed maximum allowed memory budget ({MAX_GIF_TOTAL_RGBA_BYTES} bytes)"
        )));
    }
    let mut canvas = vec![0u8; frame_bytes];
    let mut out_frames = Vec::with_capacity(meta.frame_count);

    let mut idx: u64 = 0;
    while let Some(frame) = decoder
        .read_next_frame()
        .map_err(|e| OgunError::Processing(format!("Failed to decode frame {idx}: {e}")))?
    {
        let prev_canvas = if frame.dispose == DisposalMethod::Previous {
            Some(canvas.clone())
        } else {
            None
        };

        let fx = usize::from(frame.left);
        let fy = usize::from(frame.top);
        let fw = usize::from(frame.width);
        let fh = usize::from(frame.height);

        for y in 0..fh {
            let cy = fy + y;
            if cy >= canvas_h {
                continue;
            }
            for x in 0..fw {
                let cx = fx + x;
                if cx >= canvas_w {
                    continue;
                }
                let src_idx = (y * fw + x) * 4;
                if src_idx + 3 >= frame.buffer.len() {
                    continue;
                }
                let alpha = frame.buffer[src_idx + 3];
                if alpha != 0 {
                    let dst_idx = (cy * canvas_w + cx) * 4;
                    canvas[dst_idx..dst_idx + 4]
                        .copy_from_slice(&frame.buffer[src_idx..src_idx + 4]);
                }
            }
        }

        out_frames.push(CompositedFrame {
            width: meta.width,
            height: meta.height,
            delay_cs: frame.delay,
            rgba: canvas.clone(),
        });

        match frame.dispose {
            DisposalMethod::Background => {
                for y in 0..fh {
                    let cy = fy + y;
                    if cy >= canvas_h {
                        continue;
                    }
                    for x in 0..fw {
                        let cx = fx + x;
                        if cx >= canvas_w {
                            continue;
                        }
                        let dst_idx = (cy * canvas_w + cx) * 4;
                        canvas[dst_idx..dst_idx + 4].fill(0);
                    }
                }
            }
            DisposalMethod::Previous => {
                if let Some(prev) = prev_canvas {
                    canvas = prev;
                }
            }
            DisposalMethod::Keep | DisposalMethod::Any => {}
        }

        idx += 1;
        progress.check(idx, Some(total_frames), "Decoding GIF frames")?;
    }

    Ok((meta, out_frames))
}

/// Encode composited RGBA frames into a standards-compliant GIF89a byte buffer.
pub fn encode_rgba_frames(
    width: u16,
    height: u16,
    repeat: GifRepeat,
    frames: &[CompositedFrame],
    progress: &mut dyn ProgressSink,
) -> Result<Vec<u8>> {
    if frames.is_empty() {
        return Err(OgunError::InvalidInput(
            "Cannot encode an empty frame list".to_string(),
        ));
    }

    let mut output = Vec::new();
    let total = frames.len() as u64;
    progress.check(0, Some(total), "Encoding GIF frames")?;

    {
        let mut encoder = Encoder::new(&mut output, width, height, &[])
            .map_err(|e| OgunError::Processing(format!("Failed to initialize GIF encoder: {e}")))?;
        encoder
            .set_repeat(Repeat::from(repeat))
            .map_err(|e| OgunError::Processing(format!("Failed to set GIF loop count: {e}")))?;

        for (i, frame) in frames.iter().enumerate() {
            let mut rgba = frame.rgba.clone();
            let has_alpha = rgba.as_chunks::<4>().0.iter().any(|px| px[3] < 128);
            let mut gif_frame = Frame::from_rgba_speed(width, height, &mut rgba, 10);
            gif_frame.delay = frame.delay_cs;
            gif_frame.dispose = if has_alpha {
                DisposalMethod::Background
            } else {
                DisposalMethod::Keep
            };
            encoder
                .write_frame(&gif_frame)
                .map_err(|e| OgunError::Processing(format!("Failed to write frame {i}: {e}")))?;

            progress.check((i + 1) as u64, Some(total), "Encoding GIF frames")?;
        }
    }

    Ok(output)
}

/// Reverse all frames of an animated GIF while preserving canvas compositing,
/// per-frame delays, transparency, and loop count.
pub fn reverse(bytes: &[u8], progress: &mut dyn ProgressSink) -> Result<BinaryOutput> {
    let (meta, mut frames) = decode_composited_frames(bytes, progress)?;
    frames.reverse();

    let encoded = encode_rgba_frames(meta.width, meta.height, meta.repeat, &frames, progress)?;
    let out = BinaryOutput::new(encoded, "image/gif", "gif")
        .with_stat("inputBytes", bytes.len())
        .with_stat("frameCount", frames.len())
        .with_stat("width", meta.width)
        .with_stat("height", meta.height);
    Ok(out)
}

/// Scale frame delays by a speed multiplier (`factor`) or target constant FPS,
/// clamping delays to `min_delay_cs` (default 2 = 20ms browser floor).
pub fn change_speed(
    bytes: &[u8],
    opts: SpeedOptions,
    progress: &mut dyn ProgressSink,
) -> Result<BinaryOutput> {
    if opts.min_delay_cs == 0 {
        return Err(OgunError::InvalidInput(
            "min_delay_cs must be at least 1 (10ms)".to_string(),
        ));
    }

    if let Some(fps) = opts.target_fps {
        if !fps.is_finite() || fps <= 0.0 || fps > 100.0 {
            return Err(OgunError::InvalidInput(
                "target_fps must be between 0 (exclusive) and 100".to_string(),
            ));
        }
    } else if let Some(factor) = opts.factor {
        if !factor.is_finite() || factor <= 0.0 || factor > 100.0 {
            return Err(OgunError::InvalidInput(
                "factor must be between 0 (exclusive) and 100".to_string(),
            ));
        }
    } else {
        return Err(OgunError::InvalidInput(
            "Either factor or target_fps must be provided".to_string(),
        ));
    }

    let meta = analyze(bytes)?;
    let total = meta.frame_count as u64;
    progress.check(0, Some(total), "Adjusting GIF timing")?;

    // Fast path: preserve original encoded indexed frames & palettes directly without
    // re-quantizing colors, only rewriting per-frame delays!
    let mut dec_opts = DecodeOptions::new();
    dec_opts.set_color_output(ColorOutput::Indexed);
    let mut decoder = dec_opts
        .read_info(Cursor::new(bytes))
        .map_err(|e| OgunError::Processing(format!("Failed to decode GIF: {e}")))?;

    let width = decoder.width();
    let height = decoder.height();
    let repeat = decoder.repeat();
    let global_palette = decoder.global_palette().map(<[u8]>::to_vec);

    let mut output = Vec::new();
    let mut new_total_duration_ms: u64 = 0;

    {
        let mut encoder = Encoder::new(
            &mut output,
            width,
            height,
            global_palette.as_deref().unwrap_or(&[]),
        )
        .map_err(|e| OgunError::Processing(format!("Failed to initialize GIF encoder: {e}")))?;
        encoder
            .set_repeat(repeat)
            .map_err(|e| OgunError::Processing(format!("Failed to set repeat: {e}")))?;

        let mut i: u64 = 0;
        while let Some(frame) = decoder
            .read_next_frame()
            .map_err(|e| OgunError::Processing(format!("Failed to read frame {i}: {e}")))?
        {
            let new_delay = compute_new_delay(frame.delay, opts);
            new_total_duration_ms += u64::from(effective_delay_ms(new_delay));

            let mut out_frame = Frame {
                delay: new_delay,
                dispose: frame.dispose,
                transparent: frame.transparent,
                needs_user_input: frame.needs_user_input,
                top: frame.top,
                left: frame.left,
                width: frame.width,
                height: frame.height,
                interlaced: frame.interlaced,
                palette: frame.palette.clone(),
                buffer: Cow::Borrowed(frame.buffer.as_ref()),
            };
            // Ensure delay is set cleanly
            out_frame.delay = new_delay;
            encoder
                .write_frame(&out_frame)
                .map_err(|e| OgunError::Processing(format!("Failed to write frame {i}: {e}")))?;

            i += 1;
            progress.check(i, Some(total), "Adjusting GIF timing")?;
        }
    }

    let out = BinaryOutput::new(output, "image/gif", "gif")
        .with_stat("inputBytes", bytes.len())
        .with_stat("frameCount", meta.frame_count)
        .with_stat("originalDurationMs", meta.total_duration_ms)
        .with_stat("newDurationMs", new_total_duration_ms)
        .with_stat("width", meta.width)
        .with_stat("height", meta.height);
    Ok(out)
}

fn compute_new_delay(original_delay_cs: u16, opts: SpeedOptions) -> u16 {
    let raw_cs = if let Some(fps) = opts.target_fps {
        (100.0 / fps).round()
    } else {
        let base = if original_delay_cs == 0 {
            10.0
        } else {
            f64::from(original_delay_cs)
        };
        (base / opts.factor.unwrap_or(1.0)).round()
    };

    let clamped = raw_cs.clamp(f64::from(opts.min_delay_cs), f64::from(u16::MAX));
    clamped as u16
}

/// Helper for generating a multi-frame solid-color test GIF fixture (also useful in tests and placeholder tools).
pub fn build_test_gif(
    width: u16,
    height: u16,
    frame_colors_rgba: &[([u8; 4], u16)],
    repeat: GifRepeat,
) -> Result<Vec<u8>> {
    let frames: Vec<CompositedFrame> = frame_colors_rgba
        .iter()
        .map(|(color, delay_cs)| {
            let pixel_count = usize::from(width) * usize::from(height);
            let mut rgba = Vec::with_capacity(pixel_count * 4);
            for _ in 0..pixel_count {
                rgba.extend_from_slice(color);
            }
            CompositedFrame {
                width,
                height,
                delay_cs: *delay_cs,
                rgba,
            }
        })
        .collect();
    let mut noop = ogun_common::NoopProgress;
    encode_rgba_frames(width, height, repeat, &frames, &mut noop)
}

#[cfg(test)]
mod tests {
    use super::*;
    use ogun_common::{FnProgress, NoopProgress, Progress};

    fn sample_3frame_gif() -> Vec<u8> {
        build_test_gif(
            8,
            6,
            &[
                ([255, 0, 0, 255], 10), // Red, 100ms
                ([0, 255, 0, 255], 20), // Green, 200ms
                ([0, 0, 255, 255], 30), // Blue, 300ms
            ],
            GifRepeat::Infinite,
        )
        .unwrap()
    }

    #[test]
    fn analyze_reads_dimensions_frames_and_duration() {
        let bytes = sample_3frame_gif();
        let meta = analyze(&bytes).unwrap();
        assert_eq!(meta.width, 8);
        assert_eq!(meta.height, 6);
        assert_eq!(meta.frame_count, 3);
        assert_eq!(meta.total_duration_ms, 600);
        assert_eq!(meta.repeat, GifRepeat::Infinite);
        assert_eq!(meta.frames[0].delay_cs, 10);
        assert_eq!(meta.frames[1].delay_cs, 20);
        assert_eq!(meta.frames[2].delay_cs, 30);
        assert_eq!(meta.average_fps, 5.0);
    }

    #[test]
    fn reverse_inverts_frame_order_and_delays() {
        let bytes = sample_3frame_gif();
        let mut p = NoopProgress;
        let reversed = reverse(&bytes, &mut p).unwrap();

        let (meta, frames) = decode_composited_frames(&reversed.bytes, &mut p).unwrap();
        assert_eq!(meta.frame_count, 3);
        assert_eq!(meta.frames[0].delay_cs, 30);
        assert_eq!(meta.frames[1].delay_cs, 20);
        assert_eq!(meta.frames[2].delay_cs, 10);

        // First pixel of frame 0 should now be Blue, frame 2 should be Red
        assert_eq!(&frames[0].rgba[0..3], &[0, 0, 255]);
        assert_eq!(&frames[1].rgba[0..3], &[0, 255, 0]);
        assert_eq!(&frames[2].rgba[0..3], &[255, 0, 0]);
    }

    #[test]
    fn speed_scales_delays_and_clamps_floor() {
        let bytes = sample_3frame_gif();
        let mut p = NoopProgress;

        // 2x faster: 10->5, 20->10, 30->15
        let faster = change_speed(
            &bytes,
            SpeedOptions {
                factor: Some(2.0),
                target_fps: None,
                min_delay_cs: 2,
            },
            &mut p,
        )
        .unwrap();
        let meta_fast = analyze(&faster.bytes).unwrap();
        assert_eq!(meta_fast.frames[0].delay_cs, 5);
        assert_eq!(meta_fast.frames[1].delay_cs, 10);
        assert_eq!(meta_fast.frames[2].delay_cs, 15);
        assert_eq!(meta_fast.total_duration_ms, 300);

        // Extreme speedup clamps at min_delay_cs = 2 (20ms)
        let clamped = change_speed(
            &bytes,
            SpeedOptions {
                factor: Some(50.0),
                target_fps: None,
                min_delay_cs: 2,
            },
            &mut p,
        )
        .unwrap();
        let meta_clamped = analyze(&clamped.bytes).unwrap();
        assert!(meta_clamped.frames.iter().all(|f| f.delay_cs == 2));

        // Target FPS = 25 -> 4 cs per frame
        let fps = change_speed(
            &bytes,
            SpeedOptions {
                factor: None,
                target_fps: Some(25.0),
                min_delay_cs: 2,
            },
            &mut p,
        )
        .unwrap();
        let meta_fps = analyze(&fps.bytes).unwrap();
        assert!(meta_fps.frames.iter().all(|f| f.delay_cs == 4));
    }

    #[test]
    fn rejects_invalid_gif_and_supports_cancellation() {
        assert!(matches!(
            analyze(b"not a gif"),
            Err(OgunError::UnsupportedFormat(_))
        ));

        let bytes = sample_3frame_gif();
        let mut count = 0;
        let mut sink = FnProgress(|_p: Progress| {
            count += 1;
            count < 2
        });
        assert_eq!(
            reverse(&bytes, &mut sink).unwrap_err(),
            OgunError::Cancelled
        );
    }
}
