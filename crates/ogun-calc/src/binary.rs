//! Pure-Rust binary file inspection: magic-byte detection, Shannon entropy, and string extraction.

use serde::{Deserialize, Serialize};

/// Known file format matched by leading magic bytes.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MagicSignature {
    /// Short canonical format name.
    pub format: String,
    /// Detected MIME type.
    pub mime: String,
    /// Common file extension without leading dot.
    pub extension: String,
    /// Brief description of the binary format.
    pub description: String,
}

/// Summary report returned by [`inspect_binary`].
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BinaryInspectReport {
    /// Total length of the inspected payload in bytes.
    pub byte_length: usize,
    /// Shannon entropy in bits per byte (`0.0..=8.0`).
    pub entropy_bits: f64,
    /// Human-readable entropy classification.
    pub entropy_label: String,
    /// Format matched by leading signature bytes, if any.
    pub detected_format: Option<MagicSignature>,
    /// Fraction of bytes in printable ASCII (`0x20..=0x7E`, `\t`, `\r`, `\n`).
    pub printable_ratio: f64,
    /// Number of zero (`0x00`) bytes in the input.
    pub null_byte_count: usize,
    /// Extracted printable ASCII strings meeting the minimum length threshold.
    pub strings: Vec<String>,
}

struct SignatureRule {
    offset: usize,
    pattern: &'static [u8],
    format: &'static str,
    mime: &'static str,
    extension: &'static str,
    description: &'static str,
}

const SIGNATURES: &[SignatureRule] = &[
    SignatureRule {
        offset: 0,
        pattern: b"\x89PNG\r\n\x1a\n",
        format: "PNG",
        mime: "image/png",
        extension: "png",
        description: "Portable Network Graphics image",
    },
    SignatureRule {
        offset: 0,
        pattern: b"\xff\xd8\xff",
        format: "JPEG",
        mime: "image/jpeg",
        extension: "jpg",
        description: "JPEG compressed image",
    },
    SignatureRule {
        offset: 0,
        pattern: b"GIF87a",
        format: "GIF",
        mime: "image/gif",
        extension: "gif",
        description: "GIF87a animated image",
    },
    SignatureRule {
        offset: 0,
        pattern: b"GIF89a",
        format: "GIF",
        mime: "image/gif",
        extension: "gif",
        description: "GIF89a animated image",
    },
    SignatureRule {
        offset: 0,
        pattern: b"BM",
        format: "BMP",
        mime: "image/bmp",
        extension: "bmp",
        description: "Windows bitmap image",
    },
    SignatureRule {
        offset: 0,
        pattern: b"II*\x00",
        format: "TIFF",
        mime: "image/tiff",
        extension: "tif",
        description: "TIFF image (little-endian)",
    },
    SignatureRule {
        offset: 0,
        pattern: b"MM\x00*",
        format: "TIFF",
        mime: "image/tiff",
        extension: "tif",
        description: "TIFF image (big-endian)",
    },
    SignatureRule {
        offset: 0,
        pattern: b"\x00\x00\x01\x00",
        format: "ICO",
        mime: "image/x-icon",
        extension: "ico",
        description: "Windows icon file",
    },
    SignatureRule {
        offset: 0,
        pattern: b"\xff\x0a",
        format: "JXL",
        mime: "image/jxl",
        extension: "jxl",
        description: "JPEG XL codestream",
    },
    SignatureRule {
        offset: 0,
        pattern: b"\x00\x00\x00\x0cJXL ",
        format: "JXL",
        mime: "image/jxl",
        extension: "jxl",
        description: "JPEG XL container",
    },
    SignatureRule {
        offset: 0,
        pattern: b"%PDF-",
        format: "PDF",
        mime: "application/pdf",
        extension: "pdf",
        description: "Portable Document Format",
    },
    SignatureRule {
        offset: 0,
        pattern: b"PK\x03\x04",
        format: "ZIP",
        mime: "application/zip",
        extension: "zip",
        description: "ZIP / Office Open XML / JAR archive",
    },
    SignatureRule {
        offset: 0,
        pattern: b"PK\x05\x06",
        format: "ZIP",
        mime: "application/zip",
        extension: "zip",
        description: "Empty ZIP archive",
    },
    SignatureRule {
        offset: 0,
        pattern: b"7z\xbc\xaf'\x1c",
        format: "7Z",
        mime: "application/x-7z-compressed",
        extension: "7z",
        description: "7-Zip compressed archive",
    },
    SignatureRule {
        offset: 0,
        pattern: b"\x1f\x8b",
        format: "GZIP",
        mime: "application/gzip",
        extension: "gz",
        description: "Gzip compressed stream",
    },
    SignatureRule {
        offset: 0,
        pattern: b"BZh",
        format: "BZIP2",
        mime: "application/x-bzip2",
        extension: "bz2",
        description: "Bzip2 compressed stream",
    },
    SignatureRule {
        offset: 0,
        pattern: b"\xfd7zXZ\x00",
        format: "XZ",
        mime: "application/x-xz",
        extension: "xz",
        description: "XZ compressed stream",
    },
    SignatureRule {
        offset: 0,
        pattern: b"\x28\xb5\x2f\xfd",
        format: "ZSTD",
        mime: "application/zstd",
        extension: "zst",
        description: "Zstandard compressed frame",
    },
    SignatureRule {
        offset: 257,
        pattern: b"ustar",
        format: "TAR",
        mime: "application/x-tar",
        extension: "tar",
        description: "POSIX tar archive",
    },
    SignatureRule {
        offset: 0,
        pattern: b"\x00asm",
        format: "WASM",
        mime: "application/wasm",
        extension: "wasm",
        description: "WebAssembly binary module",
    },
    SignatureRule {
        offset: 0,
        pattern: b"\x7fELF",
        format: "ELF",
        mime: "application/x-elf",
        extension: "elf",
        description: "Linux/Unix ELF executable or library",
    },
    SignatureRule {
        offset: 0,
        pattern: b"MZ",
        format: "PE/MZ",
        mime: "application/vnd.microsoft.portable-executable",
        extension: "exe",
        description: "DOS/Windows PE executable",
    },
    SignatureRule {
        offset: 0,
        pattern: b"\xfe\xed\xfa\xce",
        format: "Mach-O",
        mime: "application/x-mach-binary",
        extension: "macho",
        description: "Mach-O 32-bit binary (big-endian)",
    },
    SignatureRule {
        offset: 0,
        pattern: b"\xcf\xfa\xed\xfe",
        format: "Mach-O",
        mime: "application/x-mach-binary",
        extension: "macho",
        description: "Mach-O 64-bit binary (little-endian)",
    },
    SignatureRule {
        offset: 0,
        pattern: b"SQLite format 3\x00",
        format: "SQLite",
        mime: "application/vnd.sqlite3",
        extension: "sqlite",
        description: "SQLite 3 database file",
    },
    SignatureRule {
        offset: 0,
        pattern: b"ID3",
        format: "MP3",
        mime: "audio/mpeg",
        extension: "mp3",
        description: "MP3 audio with ID3v2 tag",
    },
    SignatureRule {
        offset: 0,
        pattern: b"fLaC",
        format: "FLAC",
        mime: "audio/flac",
        extension: "flac",
        description: "FLAC lossless audio",
    },
    SignatureRule {
        offset: 0,
        pattern: b"OggS",
        format: "OGG",
        mime: "audio/ogg",
        extension: "ogg",
        description: "Ogg multimedia container",
    },
    SignatureRule {
        offset: 0,
        pattern: b"\x1a\x45\xdf\xa3",
        format: "MKV/WebM",
        mime: "video/x-matroska",
        extension: "mkv",
        description: "EBML Matroska / WebM container",
    },
    SignatureRule {
        offset: 0,
        pattern: b"-----BEGIN ",
        format: "PEM",
        mime: "application/x-pem-file",
        extension: "pem",
        description: "PEM-encoded certificate or key",
    },
    SignatureRule {
        offset: 0,
        pattern: b"age-encryption.org/",
        format: "Age",
        mime: "application/octet-stream",
        extension: "age",
        description: "Age encrypted file",
    },
];

fn detect_magic(bytes: &[u8]) -> Option<MagicSignature> {
    if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" {
        let sub = &bytes[8..12];
        let (format, mime, ext, desc) = match sub {
            b"WEBP" => ("WebP", "image/webp", "webp", "WebP image container"),
            b"WAVE" => ("WAV", "audio/wav", "wav", "WAVE RIFF audio"),
            b"AVI " => ("AVI", "video/x-msvideo", "avi", "AVI video container"),
            _ => (
                "RIFF",
                "application/octet-stream",
                "riff",
                "Generic RIFF container",
            ),
        };
        return Some(MagicSignature {
            format: format.to_string(),
            mime: mime.to_string(),
            extension: ext.to_string(),
            description: desc.to_string(),
        });
    }

    if bytes.len() >= 12 && &bytes[4..8] == b"ftyp" {
        let brand = &bytes[8..12];
        let (format, mime, ext, desc) = match brand {
            b"avif" | b"avis" => ("AVIF", "image/avif", "avif", "AV1 Image File Format"),
            b"heic" | b"heix" | b"hevc" | b"hevx" | b"mif1" | b"msf1" | b"heif" => (
                "HEIC",
                "image/heic",
                "heic",
                "High Efficiency Image Container",
            ),
            b"M4A " | b"M4B " => ("M4A", "audio/mp4", "m4a", "MPEG-4 audio container"),
            b"qt  " => ("MOV", "video/quicktime", "mov", "Apple QuickTime video"),
            _ => ("MP4", "video/mp4", "mp4", "ISO Base Media / MP4 container"),
        };
        return Some(MagicSignature {
            format: format.to_string(),
            mime: mime.to_string(),
            extension: ext.to_string(),
            description: desc.to_string(),
        });
    }

    for rule in SIGNATURES {
        let end = rule.offset.saturating_add(rule.pattern.len());
        if let Some(slice) = bytes.get(rule.offset..end)
            && slice == rule.pattern
        {
            return Some(MagicSignature {
                format: rule.format.to_string(),
                mime: rule.mime.to_string(),
                extension: rule.extension.to_string(),
                description: rule.description.to_string(),
            });
        }
    }

    None
}

fn entropy_label(bits: f64) -> &'static str {
    if bits < 1.0 {
        "Very Low (repetitive/sparse)"
    } else if bits < 4.5 {
        "Low (structured text/data)"
    } else if bits < 6.5 {
        "Medium (mixed text/binary)"
    } else if bits < 7.5 {
        "High (likely compressed)"
    } else {
        "Very High (encrypted or strongly compressed)"
    }
}

/// Inspects a binary payload for magic-byte format, Shannon entropy, and printable ASCII strings.
#[must_use]
pub fn inspect_binary(
    bytes: &[u8],
    min_string_len: usize,
    max_strings: usize,
) -> BinaryInspectReport {
    let mut freq = [0usize; 256];
    let mut printable = 0usize;
    let mut nulls = 0usize;
    for &b in bytes {
        freq[usize::from(b)] += 1;
        if b == 0 {
            nulls += 1;
        }
        if (0x20..=0x7E).contains(&b) || b == b'\t' || b == b'\r' || b == b'\n' {
            printable += 1;
        }
    }

    let len = bytes.len();
    let entropy = if len == 0 {
        0.0
    } else {
        let total = len as f64;
        freq.iter()
            .filter(|&&c| c > 0)
            .map(|&c| {
                let p = c as f64 / total;
                -p * p.log2()
            })
            .sum::<f64>()
    };
    let entropy_rounded = (entropy * 1000.0).round() / 1000.0;
    let printable_ratio = if len == 0 {
        0.0
    } else {
        ((printable as f64 / len as f64) * 10_000.0).round() / 10_000.0
    };

    let min_len = min_string_len.clamp(2, 64);
    let cap = max_strings.min(2000);
    let mut strings = Vec::new();
    let mut current = String::new();
    for &b in bytes {
        if (0x20..=0x7E).contains(&b) {
            current.push(char::from(b));
        } else if !current.is_empty() {
            if current.len() >= min_len && strings.len() < cap {
                strings.push(std::mem::take(&mut current));
            } else {
                current.clear();
            }
            if strings.len() >= cap {
                break;
            }
        }
    }
    if current.len() >= min_len && strings.len() < cap {
        strings.push(current);
    }

    BinaryInspectReport {
        byte_length: len,
        entropy_bits: entropy_rounded,
        entropy_label: entropy_label(entropy_rounded).to_string(),
        detected_format: detect_magic(bytes),
        printable_ratio,
        null_byte_count: nulls,
        strings,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_magic_entropy_and_extracts_strings() {
        let mut buf = b"\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR\x00".to_vec();
        buf.extend_from_slice(b"hello_ogun_binary\x00\x00world_token");
        let report = inspect_binary(&buf, 4, 50);
        assert_eq!(
            report.detected_format.as_ref().map(|m| m.format.as_str()),
            Some("PNG")
        );
        assert!(report.strings.iter().any(|s| s == "hello_ogun_binary"));
        assert!(report.strings.iter().any(|s| s == "world_token"));
        assert!(report.entropy_bits > 0.0 && report.entropy_bits <= 8.0);
        assert!(report.null_byte_count >= 2);
    }

    #[test]
    fn empty_and_uniform_payloads_have_zero_entropy() {
        assert!((inspect_binary(&[], 4, 10).entropy_bits - 0.0).abs() < 1e-9);
        assert!((inspect_binary(&[0xAA; 64], 4, 10).entropy_bits - 0.0).abs() < 1e-9);
    }
}
