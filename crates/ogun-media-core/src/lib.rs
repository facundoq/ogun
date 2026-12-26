pub mod filters;
pub mod palette;
pub mod text;
pub mod transform;

use ogun_common::{OgunError, Result};

/// Shared 8-bit RGBA raster buffer used across `ogun-img` (1 frame) and `ogun-gif` (N frames).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RgbaFrame {
    pub width: u32,
    pub height: u32,
    pub rgba: Vec<u8>,
}

impl RgbaFrame {
    pub fn new(width: u32, height: u32, rgba: Vec<u8>) -> Result<Self> {
        let expected = (width as usize)
            .checked_mul(height as usize)
            .and_then(|p| p.checked_mul(4))
            .ok_or_else(|| OgunError::InvalidInput("Image dimensions overflow".to_string()))?;
        if rgba.len() != expected {
            return Err(OgunError::InvalidInput(format!(
                "RGBA buffer length {} does not match {}x{}x4 ({expected})",
                rgba.len(),
                width,
                height
            )));
        }
        Ok(Self {
            width,
            height,
            rgba,
        })
    }

    pub fn filled(width: u32, height: u32, color: [u8; 4]) -> Self {
        let w = width.min(16384);
        let h = height.min(16384);
        let count = (w as usize).saturating_mul(h as usize);
        let mut rgba = Vec::with_capacity(count.saturating_mul(4));
        for _ in 0..count {
            rgba.extend_from_slice(&color);
        }
        Self {
            width: w,
            height: h,
            rgba,
        }
    }

    #[inline]
    pub fn get_pixel(&self, x: u32, y: u32) -> [u8; 4] {
        let idx = ((y as usize) * (self.width as usize) + (x as usize)) * 4;
        [
            self.rgba[idx],
            self.rgba[idx + 1],
            self.rgba[idx + 2],
            self.rgba[idx + 3],
        ]
    }

    #[inline]
    pub fn set_pixel(&mut self, x: u32, y: u32, px: [u8; 4]) {
        if x < self.width && y < self.height {
            let idx = ((y as usize) * (self.width as usize) + (x as usize)) * 4;
            self.rgba[idx..idx + 4].copy_from_slice(&px);
        }
    }

    pub fn to_image_buffer(&self) -> Result<image::RgbaImage> {
        image::RgbaImage::from_raw(self.width, self.height, self.rgba.clone())
            .ok_or_else(|| OgunError::Processing("Invalid RGBA dimensions".to_string()))
    }

    pub fn from_image_buffer(img: image::RgbaImage) -> Self {
        let (width, height) = img.dimensions();
        Self {
            width,
            height,
            rgba: img.into_raw(),
        }
    }
}

pub fn parse_hex_color(hex: &str) -> Result<[u8; 4]> {
    let s = hex.trim().trim_start_matches('#');
    if !s.is_ascii() {
        return Err(OgunError::InvalidInput(format!(
            "Invalid hex color '{hex}' (use #RRGGBB or #RRGGBBAA)"
        )));
    }
    match s.len() {
        6 => Ok([
            u8::from_str_radix(&s[0..2], 16)
                .map_err(|_| OgunError::InvalidInput(format!("Invalid color '{hex}'")))?,
            u8::from_str_radix(&s[2..4], 16)
                .map_err(|_| OgunError::InvalidInput(format!("Invalid color '{hex}'")))?,
            u8::from_str_radix(&s[4..6], 16)
                .map_err(|_| OgunError::InvalidInput(format!("Invalid color '{hex}'")))?,
            255,
        ]),
        8 => Ok([
            u8::from_str_radix(&s[0..2], 16)
                .map_err(|_| OgunError::InvalidInput(format!("Invalid color '{hex}'")))?,
            u8::from_str_radix(&s[2..4], 16)
                .map_err(|_| OgunError::InvalidInput(format!("Invalid color '{hex}'")))?,
            u8::from_str_radix(&s[4..6], 16)
                .map_err(|_| OgunError::InvalidInput(format!("Invalid color '{hex}'")))?,
            u8::from_str_radix(&s[6..8], 16)
                .map_err(|_| OgunError::InvalidInput(format!("Invalid color '{hex}'")))?,
        ]),
        _ => Err(OgunError::InvalidInput(format!(
            "Invalid hex color '{hex}' (use #RRGGBB or #RRGGBBAA)"
        ))),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_hex_color_rejects_non_ascii_without_panicking() {
        assert!(parse_hex_color("#€€").is_err());
    }
}
