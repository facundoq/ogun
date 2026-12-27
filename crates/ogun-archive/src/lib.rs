//! Archive format detection, inspection, safe bounded extraction, and archive creation
//! supporting ZIP, TAR, TAR.GZ, GZ, and 7Z formats.
//!
//! # Examples
//!
//! ```
//! use ogun_archive::{ArchiveFormat, create_archive, inspect_archive};
//!
//! let archive = create_archive(&[("hello.txt", b"ogun")], ArchiveFormat::Zip)?;
//! let report = inspect_archive(&archive.bytes, Some("bundle.zip"))?;
//! assert_eq!(report.entry_count, 1);
//! # Ok::<(), ogun_common::OgunError>(())
//! ```

use flate2::{Compression, read::GzDecoder, write::GzEncoder};
use ogun_common::{BinaryOutput, OgunError, Result};
use serde::{Deserialize, Serialize};
use std::io::{Cursor, Read, Write};
use zip::{ZipArchive, ZipWriter, write::SimpleFileOptions};

/// Maximum decompressed byte limit enforced per extracted archive entry (512 MiB).
pub const MAX_ARCHIVE_EXTRACT_BYTES: u64 = 512 * 1024 * 1024; // 512 MiB
/// Maximum number of entries allowed when inspecting or extracting an archive.
pub const MAX_ARCHIVE_ENTRIES: usize = 50_000;

fn read_bounded<R: Read>(reader: R, max_bytes: u64) -> Result<Vec<u8>> {
    let mut buf = Vec::new();
    reader
        .take(max_bytes.saturating_add(1))
        .read_to_end(&mut buf)?;
    if (buf.len() as u64) > max_bytes {
        return Err(OgunError::InvalidInput(format!(
            "Decompressed entry exceeds maximum allowed size of {max_bytes} bytes"
        )));
    }
    Ok(buf)
}

/// Supported archive container and compression formats.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ArchiveFormat {
    /// ZIP archive container.
    Zip,
    /// Uncompressed TAR archive.
    Tar,
    /// Gzip-compressed TAR archive (`.tar.gz` / `.tgz`).
    TarGz,
    /// Single-stream Gzip file (`.gz`).
    Gz,
    /// 7-Zip archive (`.7z`).
    SevenZ,
}

impl std::fmt::Display for ArchiveFormat {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let label = match self {
            Self::Zip => "zip",
            Self::Tar => "tar",
            Self::TarGz => "tar.gz",
            Self::Gz => "gz",
            Self::SevenZ => "7z",
        };
        f.write_str(label)
    }
}

impl std::str::FromStr for ArchiveFormat {
    type Err = OgunError;

    fn from_str(s: &str) -> Result<Self> {
        match s.trim().to_ascii_lowercase().as_str() {
            "zip" => Ok(Self::Zip),
            "tar" => Ok(Self::Tar),
            "tar.gz" | "tgz" | "targz" => Ok(Self::TarGz),
            "gz" | "gzip" => Ok(Self::Gz),
            "7z" | "sevenz" => Ok(Self::SevenZ),
            other => Err(OgunError::InvalidInput(format!(
                "Unsupported archive format '{other}'. Supported: zip, tar, tar.gz, gz, 7z"
            ))),
        }
    }
}

/// Metadata describing a single entry inside an archive.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchiveEntryInfo {
    /// Entry path inside the archive.
    pub path: String,
    /// Uncompressed size in bytes.
    pub size: u64,
    /// Compressed size in bytes when reported by the container.
    pub compressed_size: Option<u64>,
    /// Whether the entry represents a directory.
    pub is_dir: bool,
}

/// Summary report returned when inspecting an archive.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchiveReport {
    /// Detected archive format.
    pub format: ArchiveFormat,
    /// Total number of parsed entries.
    pub entry_count: usize,
    /// Sum of uncompressed entry sizes in bytes.
    pub total_uncompressed_bytes: u64,
    /// Total size of the archive buffer in bytes.
    pub archive_bytes: usize,
    /// List of entries recorded in the archive.
    pub entries: Vec<ArchiveEntryInfo>,
}

/// Detects an archive format from magic bytes with an optional filename hint.
pub fn detect_format(bytes: &[u8], filename_hint: Option<&str>) -> Result<ArchiveFormat> {
    if bytes.starts_with(&[0x50, 0x4B, 0x03, 0x04]) || bytes.starts_with(&[0x50, 0x4B, 0x05, 0x06])
    {
        return Ok(ArchiveFormat::Zip);
    }
    if bytes.starts_with(&[0x37, 0x7A, 0xBC, 0xAF, 0x27, 0x1C]) {
        return Ok(ArchiveFormat::SevenZ);
    }
    if bytes.starts_with(&[0x1F, 0x8B]) {
        if let Some(name) = filename_hint {
            let lower = name.to_ascii_lowercase();
            if lower.ends_with(".tar.gz") || lower.ends_with(".tgz") {
                return Ok(ArchiveFormat::TarGz);
            }
        }
        // Peek inside gzip to see if it's a tar archive ("ustar" at offset 257)
        let mut dec = GzDecoder::new(bytes);
        let mut head = [0u8; 265];
        if dec.read(&mut head).unwrap_or(0) >= 262 && &head[257..262] == b"ustar" {
            return Ok(ArchiveFormat::TarGz);
        }
        return Ok(ArchiveFormat::Gz);
    }
    if bytes.len() >= 262 && &bytes[257..262] == b"ustar" {
        return Ok(ArchiveFormat::Tar);
    }
    if let Some(name) = filename_hint {
        let lower = name.to_ascii_lowercase();
        if lower.ends_with(".tar") {
            return Ok(ArchiveFormat::Tar);
        }
    }
    Err(OgunError::UnsupportedFormat(
        "Unrecognized archive format (supported: .zip, .tar, .tar.gz, .gz, .7z)".to_string(),
    ))
}

/// Inspects an archive buffer and returns entry metadata without extracting payloads.
pub fn inspect_archive(bytes: &[u8], filename_hint: Option<&str>) -> Result<ArchiveReport> {
    let format = detect_format(bytes, filename_hint)?;
    let mut entries = Vec::new();
    let mut total_uncompressed = 0u64;

    match format {
        ArchiveFormat::Zip => {
            let mut archive = ZipArchive::new(Cursor::new(bytes))
                .map_err(|e| OgunError::InvalidInput(format!("Invalid ZIP: {e}")))?;
            if archive.len() > MAX_ARCHIVE_ENTRIES {
                return Err(OgunError::InvalidInput(format!(
                    "Archive exceeds maximum allowed entry count ({MAX_ARCHIVE_ENTRIES})"
                )));
            }
            for i in 0..archive.len() {
                let f = archive
                    .by_index(i)
                    .map_err(|e| OgunError::Processing(format!("ZIP entry error: {e}")))?;
                total_uncompressed = total_uncompressed.saturating_add(f.size());
                entries.push(ArchiveEntryInfo {
                    path: f.name().to_string(),
                    size: f.size(),
                    compressed_size: Some(f.compressed_size()),
                    is_dir: f.is_dir(),
                });
            }
        }
        ArchiveFormat::Tar => {
            let mut archive = tar::Archive::new(Cursor::new(bytes));
            for entry in archive
                .entries()
                .map_err(|e| OgunError::InvalidInput(format!("Invalid TAR: {e}")))?
            {
                if entries.len() >= MAX_ARCHIVE_ENTRIES {
                    return Err(OgunError::InvalidInput(format!(
                        "Archive exceeds maximum allowed entry count ({MAX_ARCHIVE_ENTRIES})"
                    )));
                }
                let e = entry.map_err(|e| OgunError::Processing(e.to_string()))?;
                let path = e
                    .path()
                    .map(|p| p.to_string_lossy().into_owned())
                    .unwrap_or_default();
                let size = e.size();
                total_uncompressed = total_uncompressed.saturating_add(size);
                entries.push(ArchiveEntryInfo {
                    path,
                    size,
                    compressed_size: None,
                    is_dir: e.header().entry_type().is_dir(),
                });
            }
        }
        ArchiveFormat::TarGz => {
            let dec = GzDecoder::new(Cursor::new(bytes));
            let mut archive = tar::Archive::new(dec);
            for entry in archive
                .entries()
                .map_err(|e| OgunError::InvalidInput(format!("Invalid TAR.GZ: {e}")))?
            {
                if entries.len() >= MAX_ARCHIVE_ENTRIES {
                    return Err(OgunError::InvalidInput(format!(
                        "Archive exceeds maximum allowed entry count ({MAX_ARCHIVE_ENTRIES})"
                    )));
                }
                let e = entry.map_err(|e| OgunError::Processing(e.to_string()))?;
                let path = e
                    .path()
                    .map(|p| p.to_string_lossy().into_owned())
                    .unwrap_or_default();
                let size = e.size();
                total_uncompressed = total_uncompressed.saturating_add(size);
                entries.push(ArchiveEntryInfo {
                    path,
                    size,
                    compressed_size: None,
                    is_dir: e.header().entry_type().is_dir(),
                });
            }
        }
        ArchiveFormat::Gz => {
            let mut dec = GzDecoder::new(Cursor::new(bytes));
            let mut buf = [0u8; 16384];
            let mut count = 0u64;
            loop {
                let n = dec.read(&mut buf)?;
                if n == 0 {
                    break;
                }
                count = count.saturating_add(n as u64);
                if count > MAX_ARCHIVE_EXTRACT_BYTES {
                    return Err(OgunError::InvalidInput(format!(
                        "Decompressed gzip stream exceeds maximum allowed size of {MAX_ARCHIVE_EXTRACT_BYTES} bytes"
                    )));
                }
            }
            total_uncompressed = count;
            let inner_name = filename_hint
                .and_then(|n| n.strip_suffix(".gz"))
                .unwrap_or("decompressed.bin")
                .to_string();
            entries.push(ArchiveEntryInfo {
                path: inner_name,
                size: total_uncompressed,
                compressed_size: Some(bytes.len() as u64),
                is_dir: false,
            });
        }
        ArchiveFormat::SevenZ => {
            let mut reader = sevenz_rust::SevenZReader::new(
                Cursor::new(bytes),
                bytes.len() as u64,
                sevenz_rust::Password::empty(),
            )
            .map_err(|e| OgunError::InvalidInput(format!("Invalid 7z archive: {e}")))?;
            reader
                .for_each_entries(|entry, _| {
                    if entries.len() >= MAX_ARCHIVE_ENTRIES {
                        return Err(sevenz_rust::Error::other(format!(
                            "Archive exceeds maximum allowed entry count ({MAX_ARCHIVE_ENTRIES})"
                        )));
                    }
                    total_uncompressed = total_uncompressed.saturating_add(entry.size());
                    entries.push(ArchiveEntryInfo {
                        path: entry.name().to_string(),
                        size: entry.size(),
                        compressed_size: None,
                        is_dir: entry.is_directory(),
                    });
                    Ok(true)
                })
                .map_err(|e| OgunError::Processing(format!("7z read error: {e}")))?;
        }
    }

    Ok(ArchiveReport {
        format,
        entry_count: entries.len(),
        total_uncompressed_bytes: total_uncompressed,
        archive_bytes: bytes.len(),
        entries,
    })
}

/// Extract a single file entry by path from a `.zip`, `.tar`, `.tar.gz`, `.gz`, or `.7z` archive.
pub fn extract_entry(
    bytes: &[u8],
    target_path: &str,
    filename_hint: Option<&str>,
) -> Result<BinaryOutput> {
    let format = detect_format(bytes, filename_hint)?;
    let mut extracted: Option<Vec<u8>> = None;

    match format {
        ArchiveFormat::Zip => {
            let mut archive = ZipArchive::new(Cursor::new(bytes))
                .map_err(|e| OgunError::InvalidInput(format!("Invalid ZIP: {e}")))?;
            let f = archive
                .by_name(target_path)
                .map_err(|_| OgunError::InvalidInput(format!("Entry '{target_path}' not found")))?;
            extracted = Some(read_bounded(f, MAX_ARCHIVE_EXTRACT_BYTES)?);
        }
        ArchiveFormat::Tar => {
            let mut archive = tar::Archive::new(Cursor::new(bytes));
            for entry in archive
                .entries()
                .map_err(|e| OgunError::InvalidInput(format!("Invalid TAR: {e}")))?
            {
                let e = entry.map_err(|e| OgunError::Processing(e.to_string()))?;
                if e.path().is_ok_and(|p| p.to_string_lossy() == target_path) {
                    extracted = Some(read_bounded(e, MAX_ARCHIVE_EXTRACT_BYTES)?);
                    break;
                }
            }
        }
        ArchiveFormat::TarGz => {
            let dec = GzDecoder::new(Cursor::new(bytes));
            let mut archive = tar::Archive::new(dec);
            for entry in archive
                .entries()
                .map_err(|e| OgunError::InvalidInput(format!("Invalid TAR.GZ: {e}")))?
            {
                let e = entry.map_err(|e| OgunError::Processing(e.to_string()))?;
                if e.path().is_ok_and(|p| p.to_string_lossy() == target_path) {
                    extracted = Some(read_bounded(e, MAX_ARCHIVE_EXTRACT_BYTES)?);
                    break;
                }
            }
        }
        ArchiveFormat::Gz => {
            let dec = GzDecoder::new(Cursor::new(bytes));
            extracted = Some(read_bounded(dec, MAX_ARCHIVE_EXTRACT_BYTES)?);
        }
        ArchiveFormat::SevenZ => {
            let mut reader = sevenz_rust::SevenZReader::new(
                Cursor::new(bytes),
                bytes.len() as u64,
                sevenz_rust::Password::empty(),
            )
            .map_err(|e| OgunError::InvalidInput(format!("Invalid 7z archive: {e}")))?;
            let mut too_large = false;
            reader
                .for_each_entries(|entry, r| {
                    if entry.name() == target_path {
                        match read_bounded(r, MAX_ARCHIVE_EXTRACT_BYTES) {
                            Ok(buf) => {
                                extracted = Some(buf);
                            }
                            Err(_) => {
                                too_large = true;
                            }
                        }
                        return Ok(false);
                    }
                    Ok(true)
                })
                .map_err(|e| OgunError::Processing(format!("7z extract error: {e}")))?;
            if too_large {
                return Err(OgunError::InvalidInput(format!(
                    "Decompressed entry exceeds maximum allowed size of {MAX_ARCHIVE_EXTRACT_BYTES} bytes"
                )));
            }
        }
    }

    let data = extracted
        .ok_or_else(|| OgunError::InvalidInput(format!("Entry '{target_path}' not found")))?;
    let ext = target_path
        .rsplit('.')
        .next()
        .filter(|e| e.len() <= 8)
        .unwrap_or("bin");
    Ok(BinaryOutput::new(data, "application/octet-stream", ext))
}

/// Pack multiple `(filename, bytes)` entries into a `.zip`, `.7z`, `.tar`, or `.tar.gz` archive.
pub fn create_archive(entries: &[(&str, &[u8])], format: ArchiveFormat) -> Result<BinaryOutput> {
    if entries.is_empty() {
        return Err(OgunError::InvalidInput(
            "Provide at least one file to archive".to_string(),
        ));
    }

    let input_total: usize = entries.iter().map(|(_, b)| b.len()).sum();

    match format {
        ArchiveFormat::Zip => {
            let mut cursor = Cursor::new(Vec::new());
            {
                let mut zip = ZipWriter::new(&mut cursor);
                let opts = SimpleFileOptions::default()
                    .compression_method(zip::CompressionMethod::Deflated);
                for (name, data) in entries {
                    zip.start_file(*name, opts)
                        .map_err(|e| OgunError::Processing(e.to_string()))?;
                    zip.write_all(data)?;
                }
                zip.finish()
                    .map_err(|e| OgunError::Processing(e.to_string()))?;
            }
            Ok(
                BinaryOutput::new(cursor.into_inner(), "application/zip", "zip")
                    .with_stat("inputBytes", input_total)
                    .with_stat("fileCount", entries.len()),
            )
        }
        ArchiveFormat::Tar => {
            let mut builder = tar::Builder::new(Vec::new());
            for (name, data) in entries {
                let mut header = tar::Header::new_gnu();
                header.set_size(data.len() as u64);
                header.set_mode(0o644);
                header.set_cksum();
                builder
                    .append_data(&mut header, *name, *data)
                    .map_err(|e| OgunError::Processing(e.to_string()))?;
            }
            let raw = builder
                .into_inner()
                .map_err(|e| OgunError::Processing(e.to_string()))?;
            Ok(BinaryOutput::new(raw, "application/x-tar", "tar")
                .with_stat("inputBytes", input_total)
                .with_stat("fileCount", entries.len()))
        }
        ArchiveFormat::TarGz => {
            let tar_out = create_archive(entries, ArchiveFormat::Tar)?;
            let mut enc = GzEncoder::new(Vec::new(), Compression::default());
            enc.write_all(&tar_out.bytes)?;
            let gz = enc.finish()?;
            Ok(BinaryOutput::new(gz, "application/gzip", "tar.gz")
                .with_stat("inputBytes", input_total)
                .with_stat("fileCount", entries.len()))
        }
        ArchiveFormat::Gz => {
            let mut enc = GzEncoder::new(Vec::new(), Compression::default());
            enc.write_all(entries[0].1)?;
            let gz = enc.finish()?;
            Ok(BinaryOutput::new(gz, "application/gzip", "gz")
                .with_stat("inputBytes", entries[0].1.len()))
        }
        ArchiveFormat::SevenZ => {
            let mut cursor = Cursor::new(Vec::new());
            let mut sz = sevenz_rust::SevenZWriter::new(&mut cursor)
                .map_err(|e| OgunError::Processing(format!("7z init failed: {e}")))?;
            for (name, data) in entries {
                let mut entry = sevenz_rust::SevenZArchiveEntry::default();
                entry.name = (*name).to_string();
                entry.has_stream = !data.is_empty();
                entry.is_directory = false;
                if data.is_empty() {
                    sz.push_archive_entry::<Cursor<&[u8]>>(entry, None)
                        .map_err(|e| OgunError::Processing(format!("7z write failed: {e}")))?;
                } else {
                    sz.push_archive_entry(entry, Some(Cursor::new(*data)))
                        .map_err(|e| OgunError::Processing(format!("7z write failed: {e}")))?;
                }
            }
            sz.finish()
                .map_err(|e| OgunError::Processing(format!("7z finish failed: {e}")))?;
            Ok(
                BinaryOutput::new(cursor.into_inner(), "application/x-7z-compressed", "7z")
                    .with_stat("inputBytes", input_total)
                    .with_stat("fileCount", entries.len()),
            )
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn creates_inspects_and_extracts_zip_7z_tar_and_targz() {
        let files: &[(&str, &[u8])] = &[
            ("hello.txt", b"Hello from ogun archive!"),
            ("nested/data.json", br#"{"ok":true}"#),
            ("empty.txt", b""),
        ];

        for fmt in [
            ArchiveFormat::Zip,
            ArchiveFormat::SevenZ,
            ArchiveFormat::Tar,
            ArchiveFormat::TarGz,
        ] {
            let packed = create_archive(files, fmt).unwrap();
            let report = inspect_archive(&packed.bytes, None).unwrap();
            assert_eq!(report.format, fmt);
            assert_eq!(report.entry_count, 3);

            let extracted = extract_entry(&packed.bytes, "hello.txt", None).unwrap();
            assert_eq!(extracted.bytes, b"Hello from ogun archive!");

            let empty = extract_entry(&packed.bytes, "empty.txt", None).unwrap();
            assert!(empty.bytes.is_empty());
        }
    }

    #[test]
    fn read_bounded_rejects_oversized_payload() {
        let ok = read_bounded(Cursor::new(vec![1u8; 16]), 16).unwrap();
        assert_eq!(ok.len(), 16);

        let err = read_bounded(Cursor::new(vec![1u8; 17]), 16).unwrap_err();
        assert!(matches!(err, OgunError::InvalidInput(_)));
    }
}
