//! Image format conversion, resizing, filtering, metadata inspection/stripping, color math, and favicon packs.
//!
//! # Examples
//!
//! ```
//! use ogun_img::convert_color_hex;
//!
//! let color = convert_color_hex("#EA580C")?;
//! assert_eq!(color.rgb, [234, 88, 12]);
//! # Ok::<(), ogun_common::OgunError>(())
//! ```

use image::{DynamicImage, ImageFormat, codecs::jpeg::JpegEncoder};
use ogun_common::{BinaryOutput, OgunError, Result};
use ogun_media_core::{
    RgbaFrame,
    filters::{
        FilterOptions, RedactionMode, RegionRect, apply_filters, chroma_key, clean_alpha_edges,
        fill_transparent, redact_region,
    },
    palette::extract_dominant_palette,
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

/// Supported raster output image formats.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum OutputImageFormat {
    /// Portable Network Graphics (`.png`).
    Png,
    /// JPEG lossy image (`.jpg`).
    Jpeg,
    /// WebP image (`.webp`).
    Webp,
    /// Graphics Interchange Format (`.gif`).
    Gif,
    /// Uncompressed bitmap image (`.bmp`).
    Bmp,
    /// Windows icon format (`.ico`).
    Ico,
}

impl OutputImageFormat {
    /// Returns the canonical `(mime_type, file_extension)` pair for this format.
    #[must_use]
    pub fn mime_and_ext(&self) -> (&'static str, &'static str) {
        match self {
            Self::Png => ("image/png", "png"),
            Self::Jpeg => ("image/jpeg", "jpg"),
            Self::Webp => ("image/webp", "webp"),
            Self::Gif => ("image/gif", "gif"),
            Self::Bmp => ("image/bmp", "bmp"),
            Self::Ico => ("image/x-icon", "ico"),
        }
    }
}

impl std::fmt::Display for OutputImageFormat {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let label = match self {
            Self::Png => "png",
            Self::Jpeg => "jpeg",
            Self::Webp => "webp",
            Self::Gif => "gif",
            Self::Bmp => "bmp",
            Self::Ico => "ico",
        };
        f.write_str(label)
    }
}

impl std::str::FromStr for OutputImageFormat {
    type Err = OgunError;

    fn from_str(s: &str) -> Result<Self> {
        match s.trim().to_ascii_lowercase().as_str() {
            "png" => Ok(Self::Png),
            "jpg" | "jpeg" => Ok(Self::Jpeg),
            "webp" => Ok(Self::Webp),
            "gif" => Ok(Self::Gif),
            "bmp" => Ok(Self::Bmp),
            "ico" => Ok(Self::Ico),
            other => Err(OgunError::InvalidInput(format!(
                "Unsupported image format '{other}'. Supported: png, jpg, webp, gif, bmp, ico"
            ))),
        }
    }
}

fn encode_frame(frame: &RgbaFrame, format: OutputImageFormat, quality: u8) -> Result<Vec<u8>> {
    let img = DynamicImage::ImageRgba8(frame.to_image_buffer()?);
    let mut out = Cursor::new(Vec::new());
    match format {
        OutputImageFormat::Jpeg => {
            let rgb = img.to_rgb8();
            let mut enc = JpegEncoder::new_with_quality(&mut out, quality.clamp(10, 100));
            enc.encode_image(&DynamicImage::ImageRgb8(rgb))
                .map_err(|e| OgunError::Processing(format!("JPEG encode failed: {e}")))?;
        }
        OutputImageFormat::Png => img
            .write_to(&mut out, ImageFormat::Png)
            .map_err(|e| OgunError::Processing(format!("PNG encode failed: {e}")))?,
        OutputImageFormat::Webp => img
            .write_to(&mut out, ImageFormat::WebP)
            .map_err(|e| OgunError::Processing(format!("WebP encode failed: {e}")))?,
        OutputImageFormat::Gif => img
            .write_to(&mut out, ImageFormat::Gif)
            .map_err(|e| OgunError::Processing(format!("GIF encode failed: {e}")))?,
        OutputImageFormat::Bmp => img
            .write_to(&mut out, ImageFormat::Bmp)
            .map_err(|e| OgunError::Processing(format!("BMP encode failed: {e}")))?,
        OutputImageFormat::Ico => {
            let resized = if frame.width > 256 || frame.height > 256 {
                DynamicImage::ImageRgba8(
                    resize(frame, 256, 256, ResizeFilter::Lanczos3)?.to_image_buffer()?,
                )
            } else {
                img
            };
            resized
                .write_to(&mut out, ImageFormat::Ico)
                .map_err(|e| OgunError::Processing(format!("ICO encode failed: {e}")))?;
        }
    }
    Ok(out.into_inner())
}

/// Combined conversion, transform, mask, chroma-key, filter, redaction, and watermark options.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageProcessOptions {
    /// Target output format (defaults to PNG when omitted).
    pub format: Option<OutputImageFormat>,
    /// Lossy encoder quality (10–100).
    #[serde(default = "default_quality")]
    pub quality: u8,
    /// Optional target width in pixels.
    pub width: Option<u32>,
    /// Optional target height in pixels.
    pub height: Option<u32>,
    /// Optional crop rectangle applied before resizing.
    pub crop_rect: Option<RegionRect>,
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
    #[serde(default = "default_strength")]
    pub redact_strength: u32,
    /// Optional bitmap watermark text overlay.
    pub watermark_text: Option<String>,
}

fn default_quality() -> u8 {
    85
}
fn default_tol() -> u8 {
    35
}
fn default_strength() -> u32 {
    10
}

/// Applies the requested transforms and encodes the image into the target format.
pub fn process_image(bytes: &[u8], opts: &ImageProcessOptions) -> Result<BinaryOutput> {
    let decoded = image::load_from_memory(bytes)
        .map_err(|e| OgunError::UnsupportedFormat(format!("Failed to decode image: {e}")))?;
    let mut rf = RgbaFrame::from_image_buffer(decoded.to_rgba8());

    if let Some(c) = opts.crop_rect {
        rf = crop(&rf, c.x, c.y, c.width, c.height)?;
    }
    if let Some(col_hex) = opts.chroma_key_hex.as_deref().filter(|s| !s.is_empty()) {
        let c = parse_hex_color(col_hex)?;
        rf = chroma_key(&rf, [c[0], c[1], c[2]], opts.chroma_tolerance, 16);
    }
    if opts.clean_edges {
        rf = clean_alpha_edges(&rf, 128);
    }
    if let Some(bg_hex) = opts.fill_bg_hex.as_deref().filter(|s| !s.is_empty()) {
        rf = fill_transparent(&rf, parse_hex_color(bg_hex)?);
    }
    if let Some(flt) = &opts.filters {
        rf = apply_filters(&rf, flt, 1);
    }
    if let (Some(rect), Some(mode)) = (opts.redact_rect, opts.redact_mode) {
        rf = redact_region(&rf, rect, mode, opts.redact_strength, [9, 9, 11, 255]);
    }
    if opts.flip_h {
        rf = flip_horizontal(&rf);
    }
    if opts.flip_v {
        rf = flip_vertical(&rf);
    }
    if let Some(deg) = opts.rotate_deg
        && deg.abs() > 0.01
    {
        rf = rotate_degrees(&rf, deg);
    }
    if let (Some(w), Some(h)) = (opts.width, opts.height) {
        rf = resize(&rf, w, h, ResizeFilter::Lanczos3)?;
    } else if let Some(w) = opts.width {
        let h = ((u64::from(rf.height) * u64::from(w)) / u64::from(rf.width.max(1))).max(1) as u32;
        rf = resize(&rf, w, h, ResizeFilter::Lanczos3)?;
    } else if let Some(h) = opts.height {
        let w = ((u64::from(rf.width) * u64::from(h)) / u64::from(rf.height.max(1))).max(1) as u32;
        rf = resize(&rf, w, h, ResizeFilter::Lanczos3)?;
    }
    if let Some(mask) = opts.shape_mask {
        rf = apply_shape_mask(&rf, mask, opts.mask_radius.unwrap_or(20));
    }
    if let Some(b) = opts.border_px
        && b > 0
    {
        let c = opts
            .border_color
            .as_deref()
            .map(parse_hex_color)
            .transpose()?
            .unwrap_or([24, 24, 27, 255]);
        let clamped = b.min(2048);
        rf = add_border_padding(&rf, clamped, clamped, clamped, clamped, c);
    }
    if let Some(wm) = opts
        .watermark_text
        .as_deref()
        .filter(|s| !s.trim().is_empty())
    {
        let scale = (rf.width / 160).clamp(1, 5);
        let y = (rf.height as i32) - (9 * scale as i32) - 8;
        draw_text_overlay(
            &mut rf,
            wm,
            8,
            y.max(4),
            scale,
            [255, 255, 255, 210],
            Some([9, 9, 11, 200]),
        );
    }

    let fmt = opts.format.unwrap_or(OutputImageFormat::Png);
    let encoded = encode_frame(&rf, fmt, opts.quality)?;
    let (mime, ext) = fmt.mime_and_ext();
    Ok(BinaryOutput::new(encoded, mime, ext)
        .with_stat("inputBytes", bytes.len())
        .with_stat("width", rf.width)
        .with_stat("height", rf.height))
}

// ── Color Conversion (HEX / RGB / HSL / CMYK / OKLCH) & Palette Extraction ──

/// Canonical representations of a color across HEX, RGB, HSL, CMYK, and OKLCH.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ColorModels {
    /// Hexadecimal string representation.
    pub hex: String,
    /// 8-bit sRGB channel triplet.
    pub rgb: [u8; 3],
    /// CSS HSL color string.
    pub hsl: String,
    /// CMYK percentage representation.
    pub cmyk: String,
    /// Perceptual OKLCH color string.
    pub oklch: String,
}

/// Parses a hex color string and converts it into RGB, HSL, CMYK, and OKLCH strings.
pub fn convert_color_hex(hex: &str) -> Result<ColorModels> {
    let [r, g, b, _] = parse_hex_color(hex)?;
    let rf = f64::from(r) / 255.0;
    let gf = f64::from(g) / 255.0;
    let bf = f64::from(b) / 255.0;

    // HSL
    let max = rf.max(gf).max(bf);
    let min = rf.min(gf).min(bf);
    let l = (max + min) * 0.5;
    let d = max - min;
    let (h, s) = if d < 1e-6 {
        (0.0, 0.0)
    } else {
        let s = d / (1.0 - 2.0f64.mul_add(l, -1.0).abs());
        let h = if (max - rf).abs() < 1e-6 {
            ((gf - bf) / d + if gf < bf { 6.0 } else { 0.0 }) * 60.0
        } else if (max - gf).abs() < 1e-6 {
            ((bf - rf) / d + 2.0) * 60.0
        } else {
            ((rf - gf) / d + 4.0) * 60.0
        };
        (h, s)
    };

    // CMYK
    let k = 1.0 - max;
    let (c, m, y) = if (1.0 - k) < 1e-6 {
        (0.0, 0.0, 0.0)
    } else {
        (
            (1.0 - rf - k) / (1.0 - k),
            (1.0 - gf - k) / (1.0 - k),
            (1.0 - bf - k) / (1.0 - k),
        )
    };

    // OKLCH (via linear sRGB -> LMS -> OKLab)
    let to_lin = |v: f64| {
        if v <= 0.04045 {
            v / 12.92
        } else {
            ((v + 0.055) / 1.055).powf(2.4)
        }
    };
    let lr = to_lin(rf);
    let lg = to_lin(gf);
    let lb = to_lin(bf);
    let l_ = 0.0514459929f64
        .mul_add(lb, 0.4122214708f64.mul_add(lr, 0.5363325363 * lg))
        .cbrt();
    let m_ = 0.1073969566f64
        .mul_add(lb, 0.2119034982f64.mul_add(lr, 0.6806995451 * lg))
        .cbrt();
    let s_ = 0.6299787005f64
        .mul_add(lb, 0.0883024619f64.mul_add(lr, 0.2817188376 * lg))
        .cbrt();
    let ok_l = 0.0040720468f64.mul_add(-s_, 0.2104542553f64.mul_add(l_, 0.7936177850 * m_));
    let ok_a = 0.4505937099f64.mul_add(s_, 1.9779984951f64.mul_add(l_, -(2.4285922050 * m_)));
    let ok_b = 0.8086757660f64.mul_add(-s_, 0.0259040371f64.mul_add(l_, 0.7827717662 * m_));
    let ok_c = ok_a.hypot(ok_b);
    let ok_h = (ok_b.atan2(ok_a).to_degrees() + 360.0) % 360.0;

    Ok(ColorModels {
        hex: format!("#{r:02X}{g:02X}{b:02X}"),
        rgb: [r, g, b],
        hsl: format!("hsl({:.0}, {:.0}%, {:.0}%)", h, s * 100.0, l * 100.0),
        cmyk: format!(
            "cmyk({:.0}%, {:.0}%, {:.0}%, {:.0}%)",
            c * 100.0,
            m * 100.0,
            y * 100.0,
            k * 100.0
        ),
        oklch: format!("oklch({ok_l:.3} {ok_c:.3} {ok_h:.1})"),
    })
}

/// Extracts up to `count` dominant colors from an encoded image.
pub fn extract_image_palette(bytes: &[u8], count: usize) -> Result<Vec<ColorModels>> {
    let decoded = image::load_from_memory(bytes)
        .map_err(|e| OgunError::UnsupportedFormat(format!("Failed to decode image: {e}")))?;
    let rf = RgbaFrame::from_image_buffer(decoded.to_rgba8());
    let colors = extract_dominant_palette(&rf, count.clamp(2, 16));
    colors
        .into_iter()
        .map(|[r, g, b]| convert_color_hex(&format!("#{r:02X}{g:02X}{b:02X}")))
        .collect()
}

// ── EXIF / Metadata Viewer & Lossless Stripper ──

/// Image dimensions, format, and detected metadata segment summary.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageMetadataReport {
    /// Format identifier string.
    pub format: String,
    /// Width in pixels.
    pub width: u32,
    /// Height in pixels.
    pub height: u32,
    /// Total input file size in bytes.
    pub file_size: usize,
    /// Names or summaries of detected metadata segments.
    pub metadata_chunks: Vec<String>,
    /// Whether EXIF, XMP, or PNG text metadata was found.
    pub has_exif_or_text_metadata: bool,
}

/// Inspects image dimensions and embedded EXIF/text metadata chunks.
pub fn inspect_image_metadata(bytes: &[u8]) -> Result<ImageMetadataReport> {
    let fmt = image::guess_format(bytes)
        .map_err(|e| OgunError::UnsupportedFormat(format!("Unknown image format: {e}")))?;
    let img = image::load_from_memory(bytes)
        .map_err(|e| OgunError::UnsupportedFormat(format!("Failed to decode image: {e}")))?;

    let mut chunks = Vec::new();
    if fmt == ImageFormat::Jpeg && bytes.len() > 4 && bytes[0] == 0xFF && bytes[1] == 0xD8 {
        let mut i = 2usize;
        while i + 4 <= bytes.len() && bytes[i] == 0xFF {
            let marker = bytes[i + 1];
            if marker == 0xDA || marker == 0xD9 {
                break;
            }
            let len = u16::from_be_bytes([bytes[i + 2], bytes[i + 3]]) as usize;
            if len < 2 || i + 2 + len > bytes.len() {
                break;
            }
            match marker {
                0xE1 => chunks.push(format!("APP1 / EXIF or XMP ({len} bytes)")),
                0xE2..=0xEF => chunks.push(format!("APP{} metadata ({len} bytes)", marker - 0xE0)),
                0xFE => chunks.push(format!("JPEG Comment ({len} bytes)")),
                _ => {}
            }
            i += 2 + len;
        }
    } else if fmt == ImageFormat::Png && bytes.len() > 8 {
        let mut i = 8usize;
        while i + 12 <= bytes.len() {
            let len =
                u32::from_be_bytes([bytes[i], bytes[i + 1], bytes[i + 2], bytes[i + 3]]) as usize;
            let kind = String::from_utf8_lossy(&bytes[i + 4..i + 8]).to_string();
            if matches!(kind.as_str(), "eXIf" | "tEXt" | "iTXt" | "zTXt" | "tIME") {
                chunks.push(format!("PNG {kind} ({len} bytes)"));
            }
            let Some(next) = i.checked_add(12).and_then(|v| v.checked_add(len)) else {
                break;
            };
            if next > bytes.len() {
                break;
            }
            i = next;
        }
    }

    Ok(ImageMetadataReport {
        format: format!("{fmt:?}"),
        width: img.width(),
        height: img.height(),
        file_size: bytes.len(),
        has_exif_or_text_metadata: !chunks.is_empty(),
        metadata_chunks: chunks,
    })
}

/// Losslessly strip EXIF, XMP, IPTC, and text metadata chunks from JPEG and PNG without re-encoding pixels.
pub fn strip_metadata_lossless(bytes: &[u8]) -> Result<BinaryOutput> {
    let fmt = image::guess_format(bytes)
        .map_err(|e| OgunError::UnsupportedFormat(format!("Unknown image format: {e}")))?;

    if fmt == ImageFormat::Jpeg && bytes.len() > 4 && bytes[0] == 0xFF && bytes[1] == 0xD8 {
        let mut out = Vec::with_capacity(bytes.len());
        out.extend_from_slice(&[0xFF, 0xD8]);
        let mut i = 2usize;
        while i + 2 <= bytes.len() && bytes[i] == 0xFF {
            let marker = bytes[i + 1];
            if marker == 0xDA {
                out.extend_from_slice(&bytes[i..]);
                break;
            }
            if marker == 0xD9 {
                out.extend_from_slice(&[0xFF, 0xD9]);
                break;
            }
            if i + 4 > bytes.len() {
                break;
            }
            let len = u16::from_be_bytes([bytes[i + 2], bytes[i + 3]]) as usize;
            if len < 2 || i + 2 + len > bytes.len() {
                break;
            }
            let is_metadata = matches!(marker, 0xE1..=0xEF | 0xFE);
            if !is_metadata {
                out.extend_from_slice(&bytes[i..i + 2 + len]);
            }
            i += 2 + len;
        }
        return Ok(BinaryOutput::new(out, "image/jpeg", "jpg")
            .with_stat("inputBytes", bytes.len())
            .with_stat("lossless", true));
    }

    if fmt == ImageFormat::Png && bytes.len() > 8 {
        let mut out = Vec::with_capacity(bytes.len());
        out.extend_from_slice(&bytes[..8]);
        let mut i = 8usize;
        while i + 12 <= bytes.len() {
            let len =
                u32::from_be_bytes([bytes[i], bytes[i + 1], bytes[i + 2], bytes[i + 3]]) as usize;
            let kind = &bytes[i + 4..i + 8];
            let Some(next) = i.checked_add(12).and_then(|v| v.checked_add(len)) else {
                break;
            };
            if next > bytes.len() {
                break;
            }
            let strip = matches!(kind, b"eXIf" | b"tEXt" | b"iTXt" | b"zTXt" | b"tIME");
            if !strip {
                out.extend_from_slice(&bytes[i..next]);
            }
            i = next;
        }
        return Ok(BinaryOutput::new(out, "image/png", "png")
            .with_stat("inputBytes", bytes.len())
            .with_stat("lossless", true));
    }

    // Fallback: re-encode cleanly without metadata
    process_image(bytes, &ImageProcessOptions::default())
}

// ── Favicon & App Icon Pack Generator ──

/// Builds a ZIP archive containing PNG favicons, `favicon.ico`, and `site.webmanifest`.
pub fn generate_favicon_pack(bytes: &[u8], app_name: &str) -> Result<BinaryOutput> {
    let decoded = image::load_from_memory(bytes)
        .map_err(|e| OgunError::UnsupportedFormat(format!("Failed to decode source icon: {e}")))?;
    let base = RgbaFrame::from_image_buffer(decoded.to_rgba8());

    let mut cursor = Cursor::new(Vec::new());
    {
        let mut zip = ZipWriter::new(&mut cursor);
        let opts =
            SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);

        let sizes: &[(u32, &str)] = &[
            (16, "favicon-16x16.png"),
            (32, "favicon-32x32.png"),
            (48, "favicon-48x48.png"),
            (180, "apple-touch-icon.png"),
            (192, "android-chrome-192x192.png"),
            (512, "android-chrome-512x512.png"),
        ];

        for &(sz, name) in sizes {
            let scaled = resize(&base, sz, sz, ResizeFilter::Lanczos3)?;
            let png = encode_frame(&scaled, OutputImageFormat::Png, 90)?;
            zip.start_file(name, opts)
                .map_err(|e| OgunError::Processing(e.to_string()))?;
            zip.write_all(&png)?;
        }

        let ico_frame = resize(&base, 48, 48, ResizeFilter::Lanczos3)?;
        let ico = encode_frame(&ico_frame, OutputImageFormat::Ico, 90)?;
        zip.start_file("favicon.ico", opts)
            .map_err(|e| OgunError::Processing(e.to_string()))?;
        zip.write_all(&ico)?;

        let manifest = serde_json::json!({
            "name": if app_name.trim().is_empty() { "ogun App" } else { app_name.trim() },
            "short_name": if app_name.trim().is_empty() { "ogun" } else { app_name.trim() },
            "icons": [
                { "src": "/android-chrome-192x192.png", "sizes": "192x192", "type": "image/png" },
                { "src": "/android-chrome-512x512.png", "sizes": "512x512", "type": "image/png" }
            ],
            "display": "standalone"
        });
        zip.start_file("site.webmanifest", opts)
            .map_err(|e| OgunError::Processing(e.to_string()))?;
        let manifest_json = serde_json::to_string_pretty(&manifest)
            .map_err(|e| OgunError::Processing(format!("Failed to serialize manifest: {e}")))?;
        zip.write_all(manifest_json.as_bytes())?;

        zip.finish()
            .map_err(|e| OgunError::Processing(e.to_string()))?;
    }

    Ok(BinaryOutput::new(cursor.into_inner(), "application/zip", "zip").with_stat("files", 8))
}

// ── Lossless PNG RGB-LSB Steganography ──

const STEGO_MAGIC: &[u8; 8] = b"OGUNSTEG";
const STEGO_HEADER_LEN: usize = 13; // 8 magic + 1 flags + 4 BE length

/// Extracted payload and metadata returned by [`extract_stego_png`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StegoExtractResult {
    /// Raw hidden payload bytes.
    pub payload: Vec<u8>,
    /// Whether the embedded payload was flagged as encrypted.
    pub encrypted: bool,
    /// Total carrier capacity in bytes for the source PNG.
    pub capacity_bytes: usize,
}

/// Computes the maximum hidden payload size (in bytes) for an image using RGB-LSB steganography.
pub fn stego_capacity_bytes(image_bytes: &[u8]) -> Result<usize> {
    let decoded = image::load_from_memory(image_bytes)
        .map_err(|e| OgunError::UnsupportedFormat(format!("Failed to decode image: {e}")))?;
    let total_bits = (decoded.width() as usize)
        .saturating_mul(decoded.height() as usize)
        .saturating_mul(3);
    Ok((total_bits / 8).saturating_sub(STEGO_HEADER_LEN))
}

/// Embeds `payload` into the least significant bits of the R, G, and B channels of a lossless PNG.
pub fn embed_stego_png(
    image_bytes: &[u8],
    payload: &[u8],
    encrypted: bool,
) -> Result<BinaryOutput> {
    let decoded = image::load_from_memory(image_bytes).map_err(|e| {
        OgunError::UnsupportedFormat(format!("Failed to decode carrier image: {e}"))
    })?;
    let mut rgba = decoded.to_rgba8();
    let total_bits = (rgba.width() as usize)
        .saturating_mul(rgba.height() as usize)
        .saturating_mul(3);
    let capacity = (total_bits / 8).saturating_sub(STEGO_HEADER_LEN);
    if payload.len() > capacity {
        return Err(OgunError::InvalidInput(format!(
            "Payload ({} bytes) exceeds image LSB capacity ({capacity} bytes). Use a larger image or shorter message.",
            payload.len()
        )));
    }
    let len_u32 = u32::try_from(payload.len())
        .map_err(|_| OgunError::InvalidInput("Payload exceeds 4 GiB header limit".to_string()))?;

    let mut packet = Vec::with_capacity(STEGO_HEADER_LEN + payload.len());
    packet.extend_from_slice(STEGO_MAGIC);
    packet.push(u8::from(encrypted));
    packet.extend_from_slice(&len_u32.to_be_bytes());
    packet.extend_from_slice(payload);

    let mut bit_idx = 0usize;
    let total_packet_bits = packet.len() * 8;
    'outer: for pixel in rgba.pixels_mut() {
        for channel in 0..3 {
            if bit_idx >= total_packet_bits {
                break 'outer;
            }
            let byte = packet[bit_idx / 8];
            let shift = 7 - (bit_idx % 8);
            let bit = (byte >> shift) & 1;
            pixel.0[channel] = (pixel.0[channel] & 0xFE) | bit;
            bit_idx += 1;
        }
    }

    let frame = RgbaFrame::from_image_buffer(rgba);
    let png = encode_frame(&frame, OutputImageFormat::Png, 100)?;
    Ok(BinaryOutput::new(png, "image/png", "png")
        .with_stat("payloadBytes", payload.len())
        .with_stat("capacityBytes", capacity)
        .with_stat("encrypted", encrypted))
}

/// Extracts an Ogun RGB-LSB hidden payload from a lossless PNG image.
pub fn extract_stego_png(png_bytes: &[u8]) -> Result<StegoExtractResult> {
    let decoded = image::load_from_memory(png_bytes)
        .map_err(|e| OgunError::UnsupportedFormat(format!("Failed to decode PNG image: {e}")))?;
    let rgba = decoded.to_rgba8();
    let total_bits = (rgba.width() as usize)
        .saturating_mul(rgba.height() as usize)
        .saturating_mul(3);
    let total_bytes = total_bits / 8;
    let capacity_bytes = total_bytes.saturating_sub(STEGO_HEADER_LEN);
    if total_bytes < STEGO_HEADER_LEN {
        return Err(OgunError::InvalidInput(
            "Image is too small to contain an Ogun steganography header".to_string(),
        ));
    }

    let mut read_bit = {
        let mut iter = rgba
            .pixels()
            .flat_map(|p| [p.0[0] & 1, p.0[1] & 1, p.0[2] & 1]);
        move || iter.next()
    };

    let mut read_bytes = |count: usize| -> Result<Vec<u8>> {
        let mut out = Vec::with_capacity(count);
        for _ in 0..count {
            let mut val = 0u8;
            for _ in 0..8 {
                let bit = read_bit().ok_or_else(|| {
                    OgunError::InvalidInput("Unexpected end of carrier pixel stream".to_string())
                })?;
                val = (val << 1) | bit;
            }
            out.push(val);
        }
        Ok(out)
    };

    let header = read_bytes(STEGO_HEADER_LEN)?;
    if &header[0..8] != STEGO_MAGIC {
        return Err(OgunError::InvalidInput(
            "No hidden Ogun steganography payload found in this PNG (ensure the file was not recompressed as JPEG/WebP)".to_string(),
        ));
    }
    let encrypted = (header[8] & 1) == 1;
    let payload_len = u32::from_be_bytes([header[9], header[10], header[11], header[12]]) as usize;
    if payload_len > capacity_bytes {
        return Err(OgunError::InvalidInput(format!(
            "Corrupt steganography header: declared length {payload_len} exceeds capacity {capacity_bytes}"
        )));
    }
    let payload = read_bytes(payload_len)?;
    Ok(StegoExtractResult {
        payload,
        encrypted,
        capacity_bytes,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_compresses_strips_metadata_and_builds_favicon_pack() {
        let base = RgbaFrame::filled(32, 32, [234, 88, 12, 255]);
        let png = encode_frame(&base, OutputImageFormat::Png, 90).unwrap();

        let jpg = process_image(
            &png,
            &ImageProcessOptions {
                format: Some(OutputImageFormat::Jpeg),
                quality: 75,
                width: Some(16),
                watermark_text: Some("OGUN".to_string()),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(jpg.mime_type, "image/jpeg");

        let colors = convert_color_hex("#EA580C").unwrap();
        assert_eq!(colors.rgb, [234, 88, 12]);
        assert!(colors.oklch.starts_with("oklch("));

        let stripped = strip_metadata_lossless(&png).unwrap();
        assert!(stripped.bytes.starts_with(b"\x89PNG"));

        let pack = generate_favicon_pack(&png, "ogun").unwrap();
        assert!(pack.bytes.len() > 200);
    }

    #[test]
    fn strip_metadata_handles_huge_png_chunk_length_without_overflow() {
        let base = RgbaFrame::filled(4, 4, [10, 20, 30, 255]);
        let mut png = encode_frame(&base, OutputImageFormat::Png, 90).unwrap();
        // Append a crafted tEXt chunk header claiming u32::MAX payload length
        png.extend_from_slice(&u32::MAX.to_be_bytes());
        png.extend_from_slice(b"tEXt");
        png.extend_from_slice(&[0u8; 4]);
        let stripped = strip_metadata_lossless(&png).unwrap();
        assert!(stripped.bytes.starts_with(b"\x89PNG"));
    }

    #[test]
    fn embeds_and_extracts_stego_png_payload_losslessly() {
        let base = RgbaFrame::filled(32, 32, [120, 140, 160, 255]);
        let png = encode_frame(&base, OutputImageFormat::Png, 100).unwrap();
        let cap = stego_capacity_bytes(&png).unwrap();
        assert!(cap > 300);

        let secret = b"Ogun offline steganography payload!";
        let embedded = embed_stego_png(&png, secret, false).unwrap();
        let extracted = extract_stego_png(&embedded.bytes).unwrap();
        assert_eq!(extracted.payload, secret);
        assert!(!extracted.encrypted);
    }
}
