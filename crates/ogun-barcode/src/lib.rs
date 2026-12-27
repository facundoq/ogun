//! Offline QR code, Data Matrix, and 1D barcode generation and decoding.
//!
//! # Examples
//!
//! ```
//! use ogun_barcode::{BarcodeKind, BarcodeOptions, format_wifi_qr_payload, generate_barcode};
//!
//! let payload = format_wifi_qr_payload("Home", "secret", "WPA", false);
//! let opts = BarcodeOptions { format: BarcodeKind::Qr, ..Default::default() };
//! let out = generate_barcode(&payload, &opts)?;
//! assert!(out.svg.starts_with("<svg"));
//! # Ok::<(), ogun_common::OgunError>(())
//! ```

use ogun_common::{OgunError, Result};
use qrcode::{EcLevel, QrCode};
use rxing::{BarcodeFormat, MultiFormatWriter, Writer};
use serde::{Deserialize, Serialize};
use std::io::Cursor;

/// Supported 1D and 2D barcode symbologies.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum BarcodeKind {
    /// QR code 2D matrix.
    Qr,
    /// Code 128 linear barcode.
    Code128,
    /// EAN-13 retail linear barcode.
    Ean13,
    /// UPC-A retail linear barcode.
    UpcA,
    /// Data Matrix 2D barcode.
    DataMatrix,
}

impl std::fmt::Display for BarcodeKind {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let label = match self {
            Self::Qr => "qr",
            Self::Code128 => "code128",
            Self::Ean13 => "ean13",
            Self::UpcA => "upca",
            Self::DataMatrix => "datamatrix",
        };
        f.write_str(label)
    }
}

impl std::str::FromStr for BarcodeKind {
    type Err = OgunError;

    fn from_str(s: &str) -> Result<Self> {
        match s.trim().to_ascii_lowercase().as_str() {
            "qr" | "qrcode" => Ok(Self::Qr),
            "code128" | "code-128" => Ok(Self::Code128),
            "ean13" | "ean-13" => Ok(Self::Ean13),
            "upca" | "upc-a" => Ok(Self::UpcA),
            "datamatrix" | "data-matrix" => Ok(Self::DataMatrix),
            other => Err(OgunError::InvalidInput(format!(
                "Unsupported barcode format '{other}'. Supported: qr, code128, ean13, upca, datamatrix"
            ))),
        }
    }
}

/// Rendering options for barcode and QR code generation.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BarcodeOptions {
    /// Barcode symbology to encode or produced.
    pub format: BarcodeKind,
    /// Pixel multiplier per module/bar.
    #[serde(default = "default_scale")]
    pub scale: u32,
    /// Quiet-zone border width in modules.
    #[serde(default = "default_margin")]
    pub margin: u32,
    /// Foreground module color in `#RRGGBB` format.
    #[serde(default = "default_fg")]
    pub fg_color: String,
    /// Background color in `#RRGGBB` format.
    #[serde(default = "default_bg")]
    pub bg_color: String,
}

fn default_scale() -> u32 {
    6
}
fn default_margin() -> u32 {
    2
}
fn default_fg() -> String {
    "#09090B".to_string()
}
fn default_bg() -> String {
    "#FFFFFF".to_string()
}

impl Default for BarcodeOptions {
    fn default() -> Self {
        Self {
            format: BarcodeKind::Qr,
            scale: default_scale(),
            margin: default_margin(),
            fg_color: default_fg(),
            bg_color: default_bg(),
        }
    }
}

/// Generated barcode output containing SVG markup and raster PNG bytes.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BarcodeGenerated {
    /// Barcode symbology to encode or produced.
    pub format: BarcodeKind,
    /// Rendered SVG markup.
    pub svg: String,
    /// Rendered PNG image bytes.
    #[serde(skip_serializing)]
    pub png_bytes: Vec<u8>,
    /// Width in pixels.
    pub width: u32,
    /// Height in pixels.
    pub height: u32,
}

/// Decoded payload text and format label from a scanned barcode image.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DecodedBarcode {
    /// Text payload.
    pub text: String,
    /// Format identifier string.
    pub format: String,
}

/// Formats an escaped `WIFI:` QR payload string.
#[must_use]
pub fn format_wifi_qr_payload(ssid: &str, password: &str, security: &str, hidden: bool) -> String {
    let esc = |s: &str| {
        s.replace('\\', "\\\\")
            .replace(';', "\\;")
            .replace(',', "\\,")
            .replace(':', "\\:")
    };
    let sec = match security.trim().to_ascii_uppercase().as_str() {
        "WEP" => "WEP",
        "NONE" | "NOPASS" | "" => "nopass",
        _ => "WPA",
    };
    format!(
        "WIFI:T:{sec};S:{};P:{};H:{};;",
        esc(ssid),
        esc(password),
        if hidden { "true" } else { "false" }
    )
}

fn parse_rgb_with_fallback(hex: &str, fallback: [u8; 3]) -> [u8; 3] {
    let c = hex.trim().trim_start_matches('#');
    if c.is_ascii()
        && c.len() == 6
        && let (Ok(r), Ok(g), Ok(b)) = (
            u8::from_str_radix(&c[0..2], 16),
            u8::from_str_radix(&c[2..4], 16),
            u8::from_str_radix(&c[4..6], 16),
        )
    {
        return [r, g, b];
    }
    fallback
}

fn format_rgb_hex(rgb: [u8; 3]) -> String {
    format!("#{:02X}{:02X}{:02X}", rgb[0], rgb[1], rgb[2])
}

const MAX_BARCODE_MARGIN: u32 = 64;
const MAX_BARCODE_PIXELS: u64 = 16_777_216;

fn render_matrix(
    modules: &[Vec<bool>],
    scale: u32,
    margin: u32,
    fg: &str,
    bg: &str,
    is_1d: bool,
) -> Result<(String, Vec<u8>, u32, u32)> {
    let rows = modules.len() as u32;
    let cols = modules.first().map_or(0, |r| r.len() as u32);
    if rows == 0 || cols == 0 {
        return Err(OgunError::Processing("Empty barcode matrix".to_string()));
    }

    let scale_x = scale.clamp(1, 24);
    let scale_y = if is_1d {
        (scale_x * 16).min(120)
    } else {
        scale_x
    };
    let clamped_margin = margin.min(MAX_BARCODE_MARGIN);
    let pad = clamped_margin
        .checked_mul(scale_x)
        .ok_or_else(|| OgunError::InvalidInput("Barcode margin overflow".to_string()))?;
    let pad2 = pad
        .checked_mul(2)
        .ok_or_else(|| OgunError::InvalidInput("Barcode padding overflow".to_string()))?;
    let width = cols
        .checked_mul(scale_x)
        .and_then(|v| v.checked_add(pad2))
        .ok_or_else(|| OgunError::InvalidInput("Barcode width overflow".to_string()))?;
    let height = rows
        .checked_mul(scale_y)
        .and_then(|v| v.checked_add(pad2))
        .ok_or_else(|| OgunError::InvalidInput("Barcode height overflow".to_string()))?;
    if u64::from(width) * u64::from(height) > MAX_BARCODE_PIXELS {
        return Err(OgunError::InvalidInput(
            "Barcode output dimensions exceed maximum allowed size".to_string(),
        ));
    }

    let fg_rgb = parse_rgb_with_fallback(fg, [9, 9, 11]);
    let bg_rgb = parse_rgb_with_fallback(bg, [255, 255, 255]);
    let fg_safe = format_rgb_hex(fg_rgb);
    let bg_safe = format_rgb_hex(bg_rgb);

    // Build crisp SVG using strictly normalized #RRGGBB colors
    let mut svg = format!(
        r#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="{bg_safe}"/>"#
    );
    svg.push_str(&format!(r#"<path fill="{fg_safe}" d=""#));
    for (r, row) in modules.iter().enumerate() {
        for (c, &dark) in row.iter().enumerate() {
            if dark {
                let x = pad + (c as u32) * scale_x;
                let y = pad + (r as u32) * scale_y;
                svg.push_str(&format!("M{x},{y}h{scale_x}v{scale_y}h-{scale_x}z"));
            }
        }
    }
    svg.push_str(r#""/></svg>"#);

    // Build crisp PNG
    let mut rgb = vec![0u8; (width * height * 3) as usize];
    for px in rgb.as_chunks_mut::<3>().0 {
        *px = bg_rgb;
    }
    for (r, row) in modules.iter().enumerate() {
        for (c, &dark) in row.iter().enumerate() {
            if !dark {
                continue;
            }
            let x0 = pad + (c as u32) * scale_x;
            let y0 = pad + (r as u32) * scale_y;
            for dy in 0..scale_y {
                let py = y0 + dy;
                for dx in 0..scale_x {
                    let px = x0 + dx;
                    let idx = ((py * width + px) * 3) as usize;
                    rgb[idx..idx + 3].copy_from_slice(&fg_rgb);
                }
            }
        }
    }

    let mut png_bytes = Vec::new();
    {
        let mut encoder = png::Encoder::new(Cursor::new(&mut png_bytes), width, height);
        encoder.set_color(png::ColorType::Rgb);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder
            .write_header()
            .map_err(|e| OgunError::Processing(format!("PNG header error: {e}")))?;
        writer
            .write_image_data(&rgb)
            .map_err(|e| OgunError::Processing(format!("PNG encode error: {e}")))?;
    }

    Ok((svg, png_bytes, width, height))
}

fn encode_rxing_barcode(
    content: &str,
    rx_fmt: BarcodeFormat,
    is_1d: bool,
) -> Result<(Vec<Vec<bool>>, bool)> {
    let writer = MultiFormatWriter;
    let bit_matrix = writer
        .encode(content, &rx_fmt, 0, 0)
        .map_err(|e| OgunError::InvalidInput(format!("Barcode encode failed: {e}")))?;
    let w = bit_matrix.getWidth() as usize;
    let h = bit_matrix.getHeight() as usize;
    let mut mat = vec![vec![false; w]; h];
    for (y, row) in mat.iter_mut().enumerate() {
        for (x, cell) in row.iter_mut().enumerate() {
            *cell = bit_matrix.get(x as u32, y as u32);
        }
    }
    Ok((mat, is_1d))
}

/// Encodes `content` into SVG and PNG barcode output using `opts`.
pub fn generate_barcode(content: &str, opts: &BarcodeOptions) -> Result<BarcodeGenerated> {
    if content.is_empty() {
        return Err(OgunError::InvalidInput(
            "Barcode content must not be empty".to_string(),
        ));
    }

    let (modules, is_1d) = match opts.format {
        BarcodeKind::Qr => {
            let code = QrCode::with_error_correction_level(content.as_bytes(), EcLevel::M)
                .map_err(|e| OgunError::InvalidInput(format!("QR encode failed: {e}")))?;
            let w = code.width();
            let mut mat = vec![vec![false; w]; w];
            for (y, row) in mat.iter_mut().enumerate() {
                for (x, cell) in row.iter_mut().enumerate() {
                    *cell = matches!(code[(x, y)], qrcode::Color::Dark);
                }
            }
            (mat, false)
        }
        BarcodeKind::Code128 => encode_rxing_barcode(content, BarcodeFormat::CODE_128, true)?,
        BarcodeKind::Ean13 => encode_rxing_barcode(content, BarcodeFormat::EAN_13, true)?,
        BarcodeKind::UpcA => encode_rxing_barcode(content, BarcodeFormat::UPC_A, true)?,
        BarcodeKind::DataMatrix => {
            encode_rxing_barcode(content, BarcodeFormat::DATA_MATRIX, false)?
        }
    };

    let (svg, png_bytes, width, height) = render_matrix(
        &modules,
        opts.scale,
        opts.margin,
        &opts.fg_color,
        &opts.bg_color,
        is_1d,
    )?;

    Ok(BarcodeGenerated {
        format: opts.format,
        svg,
        png_bytes,
        width,
        height,
    })
}

/// Decode QR codes and 1D/2D barcodes from PNG/JPEG/GIF/BMP/WebP image bytes.
pub fn decode_barcode_image(image_bytes: &[u8]) -> Result<DecodedBarcode> {
    let img = image::load_from_memory(image_bytes)
        .map_err(|e| OgunError::UnsupportedFormat(format!("Could not decode image: {e}")))?;
    let luma = img.to_luma8();
    let (w, h) = luma.dimensions();
    let res = rxing::helpers::detect_in_luma(luma.into_raw(), w, h, None)
        .map_err(|e| OgunError::InvalidInput(format!("No barcode or QR code detected: {e}")))?;

    Ok(DecodedBarcode {
        text: res.getText().to_string(),
        format: format!("{:?}", res.getBarcodeFormat()),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn generates_and_decodes_qr_and_code128() {
        let qr = generate_barcode("https://ogun.local/test", &BarcodeOptions::default()).unwrap();
        assert!(qr.svg.starts_with("<svg"));
        assert!(!qr.png_bytes.is_empty());

        let decoded = decode_barcode_image(&qr.png_bytes).unwrap();
        assert_eq!(decoded.text, "https://ogun.local/test");

        let c128 = generate_barcode(
            "OGUN-12345",
            &BarcodeOptions {
                format: BarcodeKind::Code128,
                scale: 3,
                margin: 4,
                ..Default::default()
            },
        )
        .unwrap();
        let dec128 = decode_barcode_image(&c128.png_bytes).unwrap();
        assert_eq!(dec128.text, "OGUN-12345");
    }

    #[test]
    fn sanitizes_svg_colors_and_clamps_margin() {
        let evil = generate_barcode(
            "https://ogun.local/safe",
            &BarcodeOptions {
                format: BarcodeKind::Qr,
                scale: 2,
                margin: u32::MAX,
                fg_color: "\"><script>alert(1)</script>".to_string(),
                bg_color: "\" onload=\"alert(1)".to_string(),
            },
        )
        .unwrap();
        assert!(!evil.svg.to_ascii_lowercase().contains("<script"));
        assert!(!evil.svg.to_ascii_lowercase().contains("onload="));
        assert!(evil.svg.contains(r##"fill="#FFFFFF""##));
        assert!(evil.svg.contains(r##"fill="#09090B""##));

        let non_ascii = generate_barcode(
            "https://ogun.local/safe",
            &BarcodeOptions {
                format: BarcodeKind::Qr,
                scale: 2,
                margin: 2,
                fg_color: "#€€".to_string(),
                bg_color: "#€€".to_string(),
            },
        )
        .unwrap();
        assert!(non_ascii.svg.contains(r##"fill="#09090B""##));
        assert!(non_ascii.svg.contains(r##"fill="#FFFFFF""##));
    }
}
