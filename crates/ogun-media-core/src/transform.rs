use crate::RgbaFrame;
use image::imageops::{self, FilterType};
use ogun_common::{OgunError, Result};
use serde::{Deserialize, Serialize};
use std::f64::consts::PI;

/// Resampling kernel used when resizing RGBA frames.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ResizeFilter {
    /// High-quality Lanczos-3 resampling.
    #[default]
    Lanczos3,
    /// Sharp cubic Catmull-Rom resampling.
    CatmullRom,
    /// Bilinear triangle resampling.
    Triangle,
    /// Nearest-neighbor pixel-art resampling.
    Nearest,
}

/// Resizes `frame` to `new_width` by `new_height` using `filter`.
pub fn resize(
    frame: &RgbaFrame,
    width: u32,
    height: u32,
    filter: ResizeFilter,
) -> Result<RgbaFrame> {
    if width == 0 || height == 0 || width > 16384 || height > 16384 {
        return Err(OgunError::InvalidInput(format!(
            "Target dimensions {width}x{height} out of valid range (1..=16384)"
        )));
    }
    let img = frame.to_image_buffer()?;
    let ft = match filter {
        ResizeFilter::Lanczos3 => FilterType::Lanczos3,
        ResizeFilter::CatmullRom => FilterType::CatmullRom,
        ResizeFilter::Triangle => FilterType::Triangle,
        ResizeFilter::Nearest => FilterType::Nearest,
    };
    let out = imageops::resize(&img, width, height, ft);
    Ok(RgbaFrame::from_image_buffer(out))
}

/// Crops a validated sub-rectangle from `frame`.
pub fn crop(frame: &RgbaFrame, x: u32, y: u32, width: u32, height: u32) -> Result<RgbaFrame> {
    if width == 0 || height == 0 || x >= frame.width || y >= frame.height {
        return Err(OgunError::InvalidInput(
            "Crop rectangle is empty or out of bounds".to_string(),
        ));
    }
    let w = width.min(frame.width - x);
    let h = height.min(frame.height - y);
    let mut out = RgbaFrame::filled(w, h, [0, 0, 0, 0]);
    for dy in 0..h {
        for dx in 0..w {
            out.set_pixel(dx, dy, frame.get_pixel(x + dx, y + dy));
        }
    }
    Ok(out)
}

/// Mirrors `frame` horizontally left-to-right.
#[must_use]
pub fn flip_horizontal(frame: &RgbaFrame) -> RgbaFrame {
    let mut out = RgbaFrame::filled(frame.width, frame.height, [0, 0, 0, 0]);
    for y in 0..frame.height {
        for x in 0..frame.width {
            out.set_pixel(frame.width - 1 - x, y, frame.get_pixel(x, y));
        }
    }
    out
}

/// Mirrors `frame` vertically top-to-bottom.
#[must_use]
pub fn flip_vertical(frame: &RgbaFrame) -> RgbaFrame {
    let mut out = RgbaFrame::filled(frame.width, frame.height, [0, 0, 0, 0]);
    for y in 0..frame.height {
        for x in 0..frame.width {
            out.set_pixel(x, frame.height - 1 - y, frame.get_pixel(x, y));
        }
    }
    out
}

/// Rotate by any angle in degrees clockwise using bilinear interpolation (exact fast paths for 90/180/270).
#[must_use]
pub fn rotate_degrees(frame: &RgbaFrame, degrees: f64) -> RgbaFrame {
    let norm = ((degrees % 360.0) + 360.0) % 360.0;
    if (norm - 0.0).abs() < 1e-4 {
        return frame.clone();
    }
    if (norm - 90.0).abs() < 1e-4 {
        let mut out = RgbaFrame::filled(frame.height, frame.width, [0, 0, 0, 0]);
        for y in 0..frame.height {
            for x in 0..frame.width {
                out.set_pixel(frame.height - 1 - y, x, frame.get_pixel(x, y));
            }
        }
        return out;
    }
    if (norm - 180.0).abs() < 1e-4 {
        let mut out = RgbaFrame::filled(frame.width, frame.height, [0, 0, 0, 0]);
        for y in 0..frame.height {
            for x in 0..frame.width {
                out.set_pixel(
                    frame.width - 1 - x,
                    frame.height - 1 - y,
                    frame.get_pixel(x, y),
                );
            }
        }
        return out;
    }
    if (norm - 270.0).abs() < 1e-4 {
        let mut out = RgbaFrame::filled(frame.height, frame.width, [0, 0, 0, 0]);
        for y in 0..frame.height {
            for x in 0..frame.width {
                out.set_pixel(y, frame.width - 1 - x, frame.get_pixel(x, y));
            }
        }
        return out;
    }

    let rad = norm.to_radians();
    let cos_a = rad.cos();
    let sin_a = rad.sin();
    let w = f64::from(frame.width);
    let h = f64::from(frame.height);
    let new_w = w
        .mul_add(cos_a.abs(), h * sin_a.abs())
        .ceil()
        .clamp(1.0, 16384.0) as u32;
    let new_h = w
        .mul_add(sin_a.abs(), h * cos_a.abs())
        .ceil()
        .clamp(1.0, 16384.0) as u32;
    let cx = (w - 1.0) * 0.5;
    let cy = (h - 1.0) * 0.5;
    let ncx = (f64::from(new_w) - 1.0) * 0.5;
    let ncy = (f64::from(new_h) - 1.0) * 0.5;

    let mut out = RgbaFrame::filled(new_w, new_h, [0, 0, 0, 0]);
    for y in 0..new_h {
        let dy = f64::from(y) - ncy;
        for x in 0..new_w {
            let dx = f64::from(x) - ncx;
            let sx = dy.mul_add(sin_a, dx.mul_add(cos_a, cx));
            let sy = (-dx).mul_add(sin_a, dy.mul_add(cos_a, cy));
            if sx >= 0.0 && sy >= 0.0 && sx <= w - 1.0 && sy <= h - 1.0 {
                let x0 = sx.floor() as u32;
                let y0 = sy.floor() as u32;
                let x1 = (x0 + 1).min(frame.width - 1);
                let y1 = (y0 + 1).min(frame.height - 1);
                let fx = sx - f64::from(x0);
                let fy = sy - f64::from(y0);

                let p00 = frame.get_pixel(x0, y0);
                let p10 = frame.get_pixel(x1, y0);
                let p01 = frame.get_pixel(x0, y1);
                let p11 = frame.get_pixel(x1, y1);

                let mut px = [0u8; 4];
                for c in 0..4 {
                    let top = f64::from(p10[c]).mul_add(fx, f64::from(p00[c]) * (1.0 - fx));
                    let bot = f64::from(p11[c]).mul_add(fx, f64::from(p01[c]) * (1.0 - fx));
                    px[c] = bot.mul_add(fy, top * (1.0 - fy)).round().clamp(0.0, 255.0) as u8;
                }
                out.set_pixel(x, y, px);
            }
        }
    }
    out
}

/// Adds a solid-color border of `border_px` pixels around `frame`.
#[must_use]
pub fn add_border_padding(
    frame: &RgbaFrame,
    top: u32,
    right: u32,
    bottom: u32,
    left: u32,
    color: [u8; 4],
) -> RgbaFrame {
    let top = top.min(2048);
    let right = right.min(2048);
    let bottom = bottom.min(2048);
    let left = left.min(2048);
    let nw = frame
        .width
        .saturating_add(left)
        .saturating_add(right)
        .min(16384);
    let nh = frame
        .height
        .saturating_add(top)
        .saturating_add(bottom)
        .min(16384);
    let mut out = RgbaFrame::filled(nw, nh, color);
    let draw_w = frame.width.min(nw.saturating_sub(left));
    let draw_h = frame.height.min(nh.saturating_sub(top));
    for y in 0..draw_h {
        for x in 0..draw_w {
            out.set_pixel(x + left, y + top, frame.get_pixel(x, y));
        }
    }
    out
}

/// Geometric alpha-mask shape applied to an RGBA frame.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ShapeMask {
    /// Rounded-rectangle corner mask.
    Rounded,
    /// Circular/elliptical mask.
    Circle,
    /// Star polygon mask.
    Star,
    /// Wavy scalloped-edge mask.
    Wavy,
    /// Polaroid frame border mask.
    Polaroid,
}

/// Apply anti-aliased shape masks (rounded corners, circle/oval, 5-point star, wavy edge, or Polaroid frame).
#[must_use]
pub fn apply_shape_mask(frame: &RgbaFrame, mask: ShapeMask, radius_px: u32) -> RgbaFrame {
    if matches!(mask, ShapeMask::Polaroid) {
        let pad = (frame.width.min(frame.height) / 14).max(6);
        let bottom = pad * 4;
        return add_border_padding(frame, pad, pad, bottom, pad, [250, 250, 248, 255]);
    }

    let mut out = frame.clone();
    let w = f64::from(frame.width);
    let h = f64::from(frame.height);
    let cx = (w - 1.0) * 0.5;
    let cy = (h - 1.0) * 0.5;
    let rx = (w * 0.5).max(1.0);
    let ry = (h * 0.5).max(1.0);
    let r = f64::from(radius_px).min(rx).min(ry);

    for y in 0..frame.height {
        for x in 0..frame.width {
            let mut px = out.get_pixel(x, y);
            let inside = match mask {
                ShapeMask::Circle => {
                    let nx = (f64::from(x) - cx) / rx;
                    let ny = (f64::from(y) - cy) / ry;
                    nx.mul_add(nx, ny * ny) <= 1.0
                }
                ShapeMask::Rounded => {
                    let dx = ((f64::from(x) - cx).abs() - (rx - r)).max(0.0);
                    let dy = ((f64::from(y) - cy).abs() - (ry - r)).max(0.0);
                    dx.mul_add(dx, dy * dy) <= r * r
                }
                ShapeMask::Star => {
                    let dx = (f64::from(x) - cx) / rx;
                    let dy = (f64::from(y) - cy) / ry;
                    let dist = dx.hypot(dy);
                    let angle = PI.mul_add(0.5, dy.atan2(dx));
                    let star_r = 0.30f64.mul_add((5.0 * angle).cos(), 0.68);
                    dist <= star_r
                }
                ShapeMask::Wavy => {
                    let dx = (f64::from(x) - cx) / rx;
                    let dy = (f64::from(y) - cy) / ry;
                    let dist = dx.hypot(dy);
                    let angle = dy.atan2(dx);
                    let wave_r = 0.08f64.mul_add((12.0 * angle).sin(), 0.88);
                    dist <= wave_r
                }
                ShapeMask::Polaroid => true,
            };
            if !inside {
                px[3] = 0;
                out.set_pixel(x, y, px);
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resize_crop_rotate_and_mask_work() {
        let f = RgbaFrame::filled(16, 8, [255, 0, 0, 255]);
        let r = resize(&f, 32, 16, ResizeFilter::Nearest).unwrap();
        assert_eq!((r.width, r.height), (32, 16));

        let c = crop(&r, 4, 4, 10, 8).unwrap();
        assert_eq!((c.width, c.height), (10, 8));

        let rot90 = rotate_degrees(&f, 90.0);
        assert_eq!((rot90.width, rot90.height), (8, 16));

        let circle = apply_shape_mask(
            &RgbaFrame::filled(20, 20, [255, 0, 0, 255]),
            ShapeMask::Circle,
            4,
        );
        assert_eq!(circle.get_pixel(0, 0)[3], 0);
        assert_eq!(circle.get_pixel(10, 10)[3], 255);

        let padded = add_border_padding(&f, u32::MAX, u32::MAX, u32::MAX, u32::MAX, [0, 0, 0, 255]);
        assert!(padded.width <= 16384 && padded.height <= 16384);
    }
}
