use crate::RgbaFrame;
use serde::{Deserialize, Serialize};

/// Axis-aligned rectangular region in pixel coordinates.
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegionRect {
    /// Left edge X coordinate in pixels.
    pub x: u32,
    /// Top edge Y coordinate in pixels.
    pub y: u32,
    /// Width in pixels.
    pub width: u32,
    /// Height in pixels.
    pub height: u32,
}

/// Visual redaction style applied to a [`RegionRect`].
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RedactionMode {
    /// Mosaic pixelation blocks.
    Pixelate,
    /// Box blur smoothing.
    Blur,
    /// Solid black fill or solid-color frame.
    Solid,
}

/// Apply privacy redaction (pixelate, box blur, or solid censor bar) to a region (or entire image).
pub fn redact_region(
    frame: &RgbaFrame,
    rect: RegionRect,
    mode: RedactionMode,
    strength: u32,
    solid_color: [u8; 4],
) -> RgbaFrame {
    let mut out = frame.clone();
    let x0 = rect.x.min(frame.width);
    let y0 = rect.y.min(frame.height);
    let x1 = (rect.x.saturating_add(rect.width)).min(frame.width);
    let y1 = (rect.y.saturating_add(rect.height)).min(frame.height);
    if x0 >= x1 || y0 >= y1 {
        return out;
    }

    match mode {
        RedactionMode::Solid => {
            for y in y0..y1 {
                for x in x0..x1 {
                    out.set_pixel(x, y, solid_color);
                }
            }
        }
        RedactionMode::Pixelate => {
            let block = strength.clamp(2, 64);
            let mut by = y0;
            while by < y1 {
                let mut bx = x0;
                while bx < x1 {
                    let bw = (bx + block).min(x1);
                    let bh = (by + block).min(y1);
                    let mut sum = [0u64; 4];
                    let mut n = 0u64;
                    for y in by..bh {
                        for x in bx..bw {
                            let p = frame.get_pixel(x, y);
                            for c in 0..4 {
                                sum[c] += u64::from(p[c]);
                            }
                            n += 1;
                        }
                    }
                    let avg = [
                        sum[0].checked_div(n).unwrap_or(0) as u8,
                        sum[1].checked_div(n).unwrap_or(0) as u8,
                        sum[2].checked_div(n).unwrap_or(0) as u8,
                        sum[3].checked_div(n).unwrap_or(0) as u8,
                    ];
                    if n > 0 {
                        for y in by..bh {
                            for x in bx..bw {
                                out.set_pixel(x, y, avg);
                            }
                        }
                    }
                    bx = bx.saturating_add(block);
                }
                by = by.saturating_add(block);
            }
        }
        RedactionMode::Blur => {
            let radius = strength.clamp(1, 20) as i32;
            for y in y0..y1 {
                for x in x0..x1 {
                    let mut sum = [0u64; 4];
                    let mut n = 0u64;
                    for dy in -radius..=radius {
                        let sy = (y as i32 + dy).clamp(0, frame.height as i32 - 1) as u32;
                        for dx in -radius..=radius {
                            let sx = (x as i32 + dx).clamp(0, frame.width as i32 - 1) as u32;
                            let p = frame.get_pixel(sx, sy);
                            for c in 0..4 {
                                sum[c] += u64::from(p[c]);
                            }
                            n += 1;
                        }
                    }
                    out.set_pixel(
                        x,
                        y,
                        [
                            (sum[0] / n) as u8,
                            (sum[1] / n) as u8,
                            (sum[2] / n) as u8,
                            (sum[3] / n) as u8,
                        ],
                    );
                }
            }
        }
    }
    out
}

/// Pixel adjustment and stylization options for RGBA frames.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FilterOptions {
    /// Brightness delta (-100..=100)
    #[serde(default)]
    pub brightness: i32,
    /// Contrast factor (-100..=100)
    #[serde(default)]
    pub contrast: i32,
    /// Convert pixels to luminance grayscale.
    #[serde(default)]
    pub grayscale: bool,
    /// Invert RGB color channels.
    #[serde(default)]
    pub invert: bool,
    /// Apply a 3x3 sharpening convolution kernel.
    #[serde(default)]
    pub sharpen: bool,
    /// Render opaque pixels as a flat black silhouette.
    #[serde(default)]
    pub silhouette: bool,
    /// Apply high-contrast two-tone thresholding.
    #[serde(default)]
    pub stencil: bool,
    /// Horizontal RGB channel shift in pixels (0 = off)
    #[serde(default)]
    pub glitch_shift: u32,
    /// Noise intensity (0..=100)
    #[serde(default)]
    pub noise: u32,
}

/// Applies color adjustments and stylization filters to `frame`.
#[must_use]
pub fn apply_filters(frame: &RgbaFrame, opts: &FilterOptions, frame_seed: u32) -> RgbaFrame {
    let mut out = frame.clone();
    let b_delta = (opts.brightness.clamp(-100, 100) as f32) * 2.55;
    let c_val = opts.contrast.clamp(-100, 100) as f32 * 2.55;
    let c_factor = (259.0 * (c_val + 255.0)) / (255.0 * (259.0 - c_val));

    // Simple deterministic xorshift32 for white noise
    let mut rng_state = 0x9E37_79B9u32 ^ frame_seed.wrapping_mul(2_654_435_761);
    let mut next_rand = || -> i32 {
        rng_state ^= rng_state << 13;
        rng_state ^= rng_state >> 17;
        rng_state ^= rng_state << 5;
        (rng_state % 256) as i32 - 128
    };

    for y in 0..frame.height {
        for x in 0..frame.width {
            let mut px = frame.get_pixel(x, y);

            // RGB glitch shift
            if opts.glitch_shift > 0 {
                let rx = x
                    .saturating_add(opts.glitch_shift)
                    .min(frame.width.saturating_sub(1));
                let bx = x.saturating_sub(opts.glitch_shift);
                px[0] = frame.get_pixel(rx, y)[0];
                px[2] = frame.get_pixel(bx, y)[2];
            }

            // Brightness + contrast
            for ch in &mut px[0..3] {
                let v = (f32::from(*ch) - 128.0).mul_add(c_factor, 128.0) + b_delta;
                *ch = v.round().clamp(0.0, 255.0) as u8;
            }

            if opts.grayscale {
                let lum = 0.114f32
                    .mul_add(
                        f32::from(px[2]),
                        0.299f32.mul_add(f32::from(px[0]), 0.587 * f32::from(px[1])),
                    )
                    .round() as u8;
                px[0] = lum;
                px[1] = lum;
                px[2] = lum;
            }

            if opts.invert {
                px[0] = 255 - px[0];
                px[1] = 255 - px[1];
                px[2] = 255 - px[2];
            }

            if opts.silhouette && px[3] > 20 {
                px[0] = 15;
                px[1] = 23;
                px[2] = 42;
            }

            if opts.stencil {
                let lum = (u16::from(px[0]) + u16::from(px[1]) + u16::from(px[2])) / 3;
                let v = if lum > 127 { 255 } else { 0 };
                px[0] = v;
                px[1] = v;
                px[2] = v;
            }

            if opts.noise > 0 {
                let amp = opts.noise.min(100) as i32;
                let n = (next_rand() * amp) / 100;
                for ch in &mut px[0..3] {
                    *ch = (i32::from(*ch) + n).clamp(0, 255) as u8;
                }
            }

            out.set_pixel(x, y, px);
        }
    }

    if opts.sharpen && out.width >= 3 && out.height >= 3 {
        let src = out.clone();
        for y in 1..src.height - 1 {
            for x in 1..src.width - 1 {
                let c = src.get_pixel(x, y);
                let l = src.get_pixel(x - 1, y);
                let r = src.get_pixel(x + 1, y);
                let u = src.get_pixel(x, y - 1);
                let d = src.get_pixel(x, y + 1);
                let mut px = [0, 0, 0, c[3]];
                for ch in 0..3 {
                    let val = 5 * i32::from(c[ch])
                        - i32::from(l[ch])
                        - i32::from(r[ch])
                        - i32::from(u[ch])
                        - i32::from(d[ch]);
                    px[ch] = val.clamp(0, 255) as u8;
                }
                out.set_pixel(x, y, px);
            }
        }
    }

    out
}

/// Remove a target color (chroma key / green screen / color-to-alpha) with Euclidean tolerance and edge feathering.
#[must_use]
pub fn chroma_key(frame: &RgbaFrame, key_rgb: [u8; 3], tolerance: u8, feather: u8) -> RgbaFrame {
    let mut out = frame.clone();
    let tol = f32::from(tolerance);
    let fea = f32::from(feather).max(1.0);

    for px in out.rgba.as_chunks_mut::<4>().0 {
        let dr = f32::from(px[0]) - f32::from(key_rgb[0]);
        let dg = f32::from(px[1]) - f32::from(key_rgb[1]);
        let db = f32::from(px[2]) - f32::from(key_rgb[2]);
        let dist = db.mul_add(db, dr.mul_add(dr, dg * dg)).sqrt();
        if dist <= tol {
            px[3] = 0;
        } else if dist < tol + fea {
            let frac = (dist - tol) / fea;
            px[3] = (f32::from(px[3]) * frac).round().clamp(0.0, 255.0) as u8;
        }
    }
    out
}

/// Replace/composite transparent pixels over a solid background color.
#[must_use]
pub fn fill_transparent(frame: &RgbaFrame, bg: [u8; 4]) -> RgbaFrame {
    let mut out = frame.clone();
    for px in out.rgba.as_chunks_mut::<4>().0 {
        let a = f32::from(px[3]) / 255.0;
        let inv = 1.0 - a;
        px[0] = f32::from(px[0]).mul_add(a, f32::from(bg[0]) * inv).round() as u8;
        px[1] = f32::from(px[1]).mul_add(a, f32::from(bg[1]) * inv).round() as u8;
        px[2] = f32::from(px[2]).mul_add(a, f32::from(bg[2]) * inv).round() as u8;
        px[3] = 255;
    }
    out
}

/// Clean jagged semi-transparent alpha edges via threshold snapping.
#[must_use]
pub fn clean_alpha_edges(frame: &RgbaFrame, alpha_cutoff: u8) -> RgbaFrame {
    let mut out = frame.clone();
    for px in out.rgba.as_chunks_mut::<4>().0 {
        if px[3] < alpha_cutoff {
            px[3] = 0;
        } else {
            px[3] = 255;
        }
    }
    out
}
