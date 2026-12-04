use ogun_common::{OgunError, Result};
use qrcode::{EcLevel, QrCode};
use rxing::{BarcodeFormat, MultiFormatWriter, Writer};
use serde::{Deserialize, Serialize};
use std::io::Cursor;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum BarcodeKind {
    Qr,
    Code128,
    Ean13,
    UpcA,
    DataMatrix,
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

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BarcodeOptions {
    pub format: BarcodeKind,
    #[serde(default = "default_scale")]
    pub scale: u32,
    #[serde(default = "default_margin")]
    pub margin: u32,
    #[serde(default = "default_fg")]
    pub fg_color: String,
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

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BarcodeGenerated {
    pub format: BarcodeKind,
    pub svg: String,
    #[serde(skip_serializing)]
    pub png_bytes: Vec<u8>,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DecodedBarcode {
    pub text: String,
    pub format: String,
}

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

fn parse_rgb(hex: &str) -> [u8; 3] {
    let c = hex.trim().trim_start_matches('#');
    if c.len() == 6
        && let (Ok(r), Ok(g), Ok(b)) = (
            u8::from_str_radix(&c[0..2], 16),
            u8::from_str_radix(&c[2..4], 16),
            u8::from_str_radix(&c[4..6], 16),
        )
    {
        return [r, g, b];
    }
    [0, 0, 0]
}

fn render_matrix(
    modules: &[Vec<bool>],
    scale: u32,
    margin: u32,
    fg: &str,
    bg: &str,
    is_1d: bool,
) -> Result<(String, Vec<u8>, u32, u32)> {
    let rows = modules.len() as u32;
    let cols = modules.first().map(|r| r.len() as u32).unwrap_or(0);
    if rows == 0 || cols == 0 {
        return Err(OgunError::Processing("Empty barcode matrix".to_string()));
    }

    let scale_x = scale.clamp(1, 24);
    let scale_y = if is_1d {
        (scale_x * 16).min(120)
    } else {
        scale_x
    };
    let pad = margin * scale_x;
    let width = cols * scale_x + pad * 2;
    let height = rows * scale_y + pad * 2;

    // Build crisp SVG
    let mut svg = format!(
        r#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="{bg}"/>"#
    );
    svg.push_str(&format!(r#"<path fill="{fg}" d=""#));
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
    let fg_rgb = parse_rgb(fg);
    let bg_rgb = parse_rgb(bg);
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
        other => {
            let rx_fmt = match other {
                BarcodeKind::Code128 => BarcodeFormat::CODE_128,
                BarcodeKind::Ean13 => BarcodeFormat::EAN_13,
                BarcodeKind::UpcA => BarcodeFormat::UPC_A,
                BarcodeKind::DataMatrix => BarcodeFormat::DATA_MATRIX,
                BarcodeKind::Qr => unreachable!(),
            };
            let is_1d = !matches!(other, BarcodeKind::DataMatrix);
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
            (mat, is_1d)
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
}
