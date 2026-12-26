//! Native disk-to-disk streaming operations exposed to iOS (Swift) and Android (Kotlin)
//! via UniFFI for files exceeding WebView RAM budgets (>200 MB).

use ogun_archive::{ArchiveFormat, create_archive, extract_entry};
use ogun_common::NoopProgress;
use ogun_crypto::{
    EncryptionAlgorithm, HashAlgorithm, decrypt_bytes, encrypt_bytes, hash_reader,
};
use std::fs::{self, File};
use std::io::BufReader;
use std::path::Path;
use std::str::FromStr;

#[derive(Debug, thiserror::Error)]
pub enum NativeBridgeError {
    #[error("Invalid input: {0}")]
    InvalidInput(String),
    #[error("I/O error: {0}")]
    IoError(String),
    #[error("Processing error: {0}")]
    ProcessingError(String),
}

#[derive(Debug, Clone)]
pub struct NativeHashResult {
    pub algorithm: String,
    pub hex: String,
    pub byte_length: u64,
}

#[derive(Debug, Clone)]
pub struct NativeFileResult {
    pub output_path: String,
    pub bytes_written: u64,
}

const MAX_NATIVE_ARCHIVE_INPUTS: usize = 5_000;
const MAX_NATIVE_ARCHIVE_BYTES: usize = 1024 * 1024 * 1024; // 1 GiB

fn validate_path(raw: &str) -> Result<&Path, NativeBridgeError> {
    if raw.trim().is_empty() || raw.contains('\0') {
        return Err(NativeBridgeError::InvalidInput(
            "Path must not be empty or contain NUL bytes".to_string(),
        ));
    }
    Ok(Path::new(raw))
}

fn ensure_distinct_paths(input: &Path, output: &Path) -> Result<(), NativeBridgeError> {
    let in_cmp = fs::canonicalize(input).unwrap_or_else(|_| input.to_path_buf());
    let out_cmp = fs::canonicalize(output).unwrap_or_else(|_| output.to_path_buf());
    if in_cmp == out_cmp {
        return Err(NativeBridgeError::InvalidInput(
            "Input and output paths must be distinct".to_string(),
        ));
    }
    Ok(())
}

/// Stream-hash any file directly from device storage without copying into WebView memory.
pub fn hash_file_path(path: String, algorithm: String) -> Result<NativeHashResult, NativeBridgeError> {
    let safe_path = validate_path(&path)?;
    let algo = HashAlgorithm::from_str(&algorithm)
        .map_err(|e| NativeBridgeError::InvalidInput(e.to_string()))?;
    let file = File::open(safe_path).map_err(|e| NativeBridgeError::IoError(e.to_string()))?;
    let len = file.metadata().ok().map(|m| m.len());
    let mut progress = NoopProgress;
    let res = hash_reader(BufReader::new(file), algo, len, &mut progress)
        .map_err(|e| NativeBridgeError::ProcessingError(e.to_string()))?;
    Ok(NativeHashResult {
        algorithm: res.algorithm.as_str().to_string(),
        hex: res.hex,
        byte_length: res.bytes_processed,
    })
}

/// Encrypt a file on disk using Age or AES-256-GCM.
pub fn encrypt_file_path(
    input_path: String,
    output_path: String,
    passphrase: String,
    algorithm: String,
) -> Result<NativeFileResult, NativeBridgeError> {
    let safe_in = validate_path(&input_path)?;
    let safe_out = validate_path(&output_path)?;
    ensure_distinct_paths(safe_in, safe_out)?;
    let algo = EncryptionAlgorithm::from_str(&algorithm)
        .map_err(|e| NativeBridgeError::InvalidInput(e.to_string()))?;
    let plaintext = fs::read(safe_in).map_err(|e| NativeBridgeError::IoError(e.to_string()))?;
    let mut progress = NoopProgress;
    let out = encrypt_bytes(&plaintext, &passphrase, algo, &mut progress)
        .map_err(|e| NativeBridgeError::ProcessingError(e.to_string()))?;
    fs::write(safe_out, &out.bytes).map_err(|e| NativeBridgeError::IoError(e.to_string()))?;
    Ok(NativeFileResult {
        output_path,
        bytes_written: out.bytes.len() as u64,
    })
}

/// Decrypt an Age or AES-256-GCM file directly to device storage.
pub fn decrypt_file_path(
    input_path: String,
    output_path: String,
    passphrase: String,
) -> Result<NativeFileResult, NativeBridgeError> {
    let safe_in = validate_path(&input_path)?;
    let safe_out = validate_path(&output_path)?;
    ensure_distinct_paths(safe_in, safe_out)?;
    let ciphertext = fs::read(safe_in).map_err(|e| NativeBridgeError::IoError(e.to_string()))?;
    let mut progress = NoopProgress;
    let out = decrypt_bytes(&ciphertext, &passphrase, &mut progress)
        .map_err(|e| NativeBridgeError::ProcessingError(e.to_string()))?;
    fs::write(safe_out, &out.bytes).map_err(|e| NativeBridgeError::IoError(e.to_string()))?;
    Ok(NativeFileResult {
        output_path,
        bytes_written: out.bytes.len() as u64,
    })
}

/// Compress multiple local file paths into `.zip`, `.tar`, or `.tar.gz` directly on disk.
pub fn compress_archive_paths(
    input_paths: Vec<String>,
    output_path: String,
    format: String,
) -> Result<NativeFileResult, NativeBridgeError> {
    if input_paths.len() > MAX_NATIVE_ARCHIVE_INPUTS {
        return Err(NativeBridgeError::InvalidInput(format!(
            "Too many input files (max {MAX_NATIVE_ARCHIVE_INPUTS})"
        )));
    }
    let safe_out = validate_path(&output_path)?;
    let fmt = ArchiveFormat::from_str(&format)
        .map_err(|e| NativeBridgeError::InvalidInput(e.to_string()))?;
    let mut total_bytes = 0usize;
    let mut owned: Vec<(String, Vec<u8>)> = Vec::with_capacity(input_paths.len());
    for p in input_paths {
        let safe_in = validate_path(&p)?;
        let meta = fs::metadata(safe_in).map_err(|e| NativeBridgeError::IoError(e.to_string()))?;
        let file_len = usize::try_from(meta.len()).map_err(|_| {
            NativeBridgeError::InvalidInput("Input file exceeds addressable memory".to_string())
        })?;
        total_bytes = total_bytes.checked_add(file_len).ok_or_else(|| {
            NativeBridgeError::InvalidInput("Archive input byte total overflow".to_string())
        })?;
        if total_bytes > MAX_NATIVE_ARCHIVE_BYTES {
            return Err(NativeBridgeError::InvalidInput(format!(
                "Total archive input exceeds limit ({MAX_NATIVE_ARCHIVE_BYTES} bytes)"
            )));
        }
        let data = fs::read(safe_in).map_err(|e| NativeBridgeError::IoError(e.to_string()))?;
        let name = safe_in
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_else(|| "file.bin".to_string());
        owned.push((name, data));
    }
    let refs: Vec<(&str, &[u8])> = owned.iter().map(|(n, d)| (n.as_str(), d.as_slice())).collect();
    let out = create_archive(&refs, fmt)
        .map_err(|e| NativeBridgeError::ProcessingError(e.to_string()))?;
    fs::write(safe_out, &out.bytes).map_err(|e| NativeBridgeError::IoError(e.to_string()))?;
    Ok(NativeFileResult {
        output_path,
        bytes_written: out.bytes.len() as u64,
    })
}

/// Extract a single entry from a `.zip`, `.tar`, `.tar.gz`, `.gz`, or `.7z` archive to disk.
pub fn extract_archive_path(
    archive_path: String,
    entry_path: String,
    output_path: String,
) -> Result<NativeFileResult, NativeBridgeError> {
    let safe_archive = validate_path(&archive_path)?;
    let safe_out = validate_path(&output_path)?;
    ensure_distinct_paths(safe_archive, safe_out)?;
    let bytes = fs::read(safe_archive).map_err(|e| NativeBridgeError::IoError(e.to_string()))?;
    let out = extract_entry(&bytes, &entry_path, Some(&archive_path))
        .map_err(|e| NativeBridgeError::ProcessingError(e.to_string()))?;
    fs::write(safe_out, &out.bytes).map_err(|e| NativeBridgeError::IoError(e.to_string()))?;
    Ok(NativeFileResult {
        output_path,
        bytes_written: out.bytes.len() as u64,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrip_disk_hash_and_archive() {
        let dir = std::env::temp_dir().join("ogun_native_ffi_test");
        let _ = fs::create_dir_all(&dir);
        let src = dir.join("hello.txt");
        let zip = dir.join("bundle.zip");
        let extracted = dir.join("extracted.txt");
        fs::write(&src, b"hello ogun native").unwrap();

        let h = hash_file_path(src.to_string_lossy().into_owned(), "sha256".into()).unwrap();
        assert_eq!(h.byte_length, 17);
        assert_eq!(h.hex.len(), 64);

        let packed = compress_archive_paths(
            vec![src.to_string_lossy().into_owned()],
            zip.to_string_lossy().into_owned(),
            "zip".into(),
        )
        .unwrap();
        assert!(packed.bytes_written > 0);

        let unp = extract_archive_path(
            zip.to_string_lossy().into_owned(),
            "hello.txt".into(),
            extracted.to_string_lossy().into_owned(),
        )
        .unwrap();
        assert_eq!(unp.bytes_written, 17);
        assert_eq!(fs::read(&extracted).unwrap(), b"hello ogun native");

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_empty_nul_and_overlapping_paths() {
        assert!(matches!(
            hash_file_path("   ".into(), "sha256".into()),
            Err(NativeBridgeError::InvalidInput(_))
        ));
        assert!(matches!(
            hash_file_path("safe\0evil.txt".into(), "sha256".into()),
            Err(NativeBridgeError::InvalidInput(_))
        ));
        assert!(matches!(
            encrypt_file_path(
                "/tmp/same.bin".into(),
                "/tmp/same.bin".into(),
                "pass".into(),
                "aes256gcm".into()
            ),
            Err(NativeBridgeError::InvalidInput(_))
        ));
    }
}
