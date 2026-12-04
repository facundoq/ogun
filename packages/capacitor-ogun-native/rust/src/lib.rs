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

/// Stream-hash any file directly from device storage without copying into WebView memory.
pub fn hash_file_path(path: String, algorithm: String) -> Result<NativeHashResult, NativeBridgeError> {
    let algo = HashAlgorithm::from_str(&algorithm)
        .map_err(|e| NativeBridgeError::InvalidInput(e.to_string()))?;
    let file = File::open(&path).map_err(|e| NativeBridgeError::IoError(e.to_string()))?;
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
    let algo = EncryptionAlgorithm::from_str(&algorithm)
        .map_err(|e| NativeBridgeError::InvalidInput(e.to_string()))?;
    let plaintext =
        fs::read(&input_path).map_err(|e| NativeBridgeError::IoError(e.to_string()))?;
    let mut progress = NoopProgress;
    let out = encrypt_bytes(&plaintext, &passphrase, algo, &mut progress)
        .map_err(|e| NativeBridgeError::ProcessingError(e.to_string()))?;
    fs::write(&output_path, &out.bytes).map_err(|e| NativeBridgeError::IoError(e.to_string()))?;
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
    let ciphertext =
        fs::read(&input_path).map_err(|e| NativeBridgeError::IoError(e.to_string()))?;
    let mut progress = NoopProgress;
    let out = decrypt_bytes(&ciphertext, &passphrase, &mut progress)
        .map_err(|e| NativeBridgeError::ProcessingError(e.to_string()))?;
    fs::write(&output_path, &out.bytes).map_err(|e| NativeBridgeError::IoError(e.to_string()))?;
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
    let fmt = ArchiveFormat::from_str(&format)
        .map_err(|e| NativeBridgeError::InvalidInput(e.to_string()))?;
    let mut owned: Vec<(String, Vec<u8>)> = Vec::with_capacity(input_paths.len());
    for p in input_paths {
        let data = fs::read(&p).map_err(|e| NativeBridgeError::IoError(e.to_string()))?;
        let name = Path::new(&p)
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_else(|| "file.bin".to_string());
        owned.push((name, data));
    }
    let refs: Vec<(&str, &[u8])> = owned.iter().map(|(n, d)| (n.as_str(), d.as_slice())).collect();
    let out = create_archive(&refs, fmt)
        .map_err(|e| NativeBridgeError::ProcessingError(e.to_string()))?;
    fs::write(&output_path, &out.bytes).map_err(|e| NativeBridgeError::IoError(e.to_string()))?;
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
    let bytes =
        fs::read(&archive_path).map_err(|e| NativeBridgeError::IoError(e.to_string()))?;
    let out = extract_entry(&bytes, &entry_path, Some(&archive_path))
        .map_err(|e| NativeBridgeError::ProcessingError(e.to_string()))?;
    fs::write(&output_path, &out.bytes).map_err(|e| NativeBridgeError::IoError(e.to_string()))?;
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
}
