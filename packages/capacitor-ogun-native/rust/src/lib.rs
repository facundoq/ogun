//! Native disk-to-disk streaming operations exposed to iOS (Swift) and Android (Kotlin)
//! via UniFFI for files exceeding WebView RAM budgets (>200 MB).

use ogun_archive::{ArchiveFormat, create_archive, extract_entry};
use ogun_common::{NoopProgress, OgunError};
use ogun_crypto::{EncryptionAlgorithm, HashAlgorithm, decrypt_bytes, encrypt_bytes, hash_reader};
use std::fs::{self, File};
use std::io::{BufReader, Read};
use std::path::Path;
use std::str::FromStr;
use zeroize::Zeroizing;

/// Error returned across the UniFFI native mobile bridge.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
#[non_exhaustive]
pub enum NativeBridgeError {
    /// Input path, format, or parameter failed validation.
    #[error("Invalid input: {0}")]
    InvalidInput(String),
    /// Filesystem read, write, or metadata error.
    #[error("I/O error: {0}")]
    IoError(String),
    /// Underlying crypto or archive processing error.
    #[error("Processing error: {0}")]
    ProcessingError(String),
}

impl From<std::io::Error> for NativeBridgeError {
    fn from(err: std::io::Error) -> Self {
        Self::IoError(err.to_string())
    }
}

impl From<OgunError> for NativeBridgeError {
    fn from(err: OgunError) -> Self {
        match err {
            OgunError::InvalidInput(msg) | OgunError::UnsupportedFormat(msg) => {
                Self::InvalidInput(msg)
            }
            OgunError::Io(msg) => Self::IoError(msg),
            other => Self::ProcessingError(other.to_string()),
        }
    }
}

/// Digest result returned by [`hash_file_path`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NativeHashResult {
    /// Canonical hash algorithm name.
    pub algorithm: String,
    /// Lowercase hexadecimal digest string.
    pub hex: String,
    /// Total number of bytes streamed from disk.
    pub byte_length: u64,
}

/// Output summary returned by native file-producing operations.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NativeFileResult {
    /// Destination path written on device storage.
    pub output_path: String,
    /// Number of bytes written to `output_path`.
    pub bytes_written: u64,
}

const MAX_NATIVE_ARCHIVE_INPUTS: usize = 5_000;
const MAX_NATIVE_ARCHIVE_BYTES: usize = 1024 * 1024 * 1024; // 1 GiB
const MAX_NATIVE_FILE_BYTES: usize = 512 * 1024 * 1024; // 512 MiB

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

fn read_bounded_file(path: &Path, max_bytes: usize) -> Result<Vec<u8>, NativeBridgeError> {
    let file = File::open(path)?;
    let meta = file.metadata()?;
    let reported_len = usize::try_from(meta.len()).map_err(|_| {
        NativeBridgeError::InvalidInput("Input file exceeds addressable memory".to_string())
    })?;
    if reported_len > max_bytes {
        return Err(NativeBridgeError::InvalidInput(format!(
            "Input file exceeds maximum allowed size ({max_bytes} bytes)"
        )));
    }
    let limit = u64::try_from(max_bytes)
        .ok()
        .and_then(|v| v.checked_add(1))
        .ok_or_else(|| NativeBridgeError::InvalidInput("File size limit overflow".to_string()))?;
    let mut buf = Vec::with_capacity(reported_len);
    file.take(limit).read_to_end(&mut buf)?;
    if buf.len() > max_bytes {
        return Err(NativeBridgeError::InvalidInput(format!(
            "Input file exceeded maximum allowed size ({max_bytes} bytes)"
        )));
    }
    Ok(buf)
}

/// Stream-hash any file directly from device storage without copying into WebView memory.
#[expect(
    clippy::needless_pass_by_value,
    reason = "UniFFI exported signature requires owned String parameters"
)]
pub fn hash_file_path(
    path: String,
    algorithm: String,
) -> Result<NativeHashResult, NativeBridgeError> {
    let safe_path = validate_path(&path)?;
    let algo = HashAlgorithm::from_str(&algorithm)?;
    let file = File::open(safe_path)?;
    let len = file.metadata().ok().map(|m| m.len());
    let mut progress = NoopProgress;
    let res = hash_reader(BufReader::new(file), algo, len, &mut progress)?;
    Ok(NativeHashResult {
        algorithm: res.algorithm.as_str().to_string(),
        hex: res.hex,
        byte_length: res.bytes_processed,
    })
}

/// Encrypt a file on disk using Age or AES-256-GCM.
#[expect(
    clippy::needless_pass_by_value,
    reason = "UniFFI exported signature requires owned String parameters"
)]
pub fn encrypt_file_path(
    input_path: String,
    output_path: String,
    passphrase: String,
    algorithm: String,
) -> Result<NativeFileResult, NativeBridgeError> {
    let safe_in = validate_path(&input_path)?;
    let safe_out = validate_path(&output_path)?;
    ensure_distinct_paths(safe_in, safe_out)?;
    let algo = EncryptionAlgorithm::from_str(&algorithm)?;
    let secret = Zeroizing::new(passphrase);
    let plaintext = read_bounded_file(safe_in, MAX_NATIVE_FILE_BYTES)?;
    let mut progress = NoopProgress;
    let out = encrypt_bytes(&plaintext, secret.as_str(), algo, &mut progress)?;
    fs::write(safe_out, &out.bytes)?;
    Ok(NativeFileResult {
        output_path,
        bytes_written: out.bytes.len() as u64,
    })
}

/// Decrypt an Age or AES-256-GCM file directly to device storage.
#[expect(
    clippy::needless_pass_by_value,
    reason = "UniFFI exported signature requires owned String parameters"
)]
pub fn decrypt_file_path(
    input_path: String,
    output_path: String,
    passphrase: String,
) -> Result<NativeFileResult, NativeBridgeError> {
    let safe_in = validate_path(&input_path)?;
    let safe_out = validate_path(&output_path)?;
    ensure_distinct_paths(safe_in, safe_out)?;
    let secret = Zeroizing::new(passphrase);
    let ciphertext = read_bounded_file(safe_in, MAX_NATIVE_FILE_BYTES)?;
    let mut progress = NoopProgress;
    let out = decrypt_bytes(&ciphertext, secret.as_str(), &mut progress)?;
    fs::write(safe_out, &out.bytes)?;
    Ok(NativeFileResult {
        output_path,
        bytes_written: out.bytes.len() as u64,
    })
}

/// Compress multiple local file paths into `.zip`, `.tar`, or `.tar.gz` directly on disk.
#[expect(
    clippy::needless_pass_by_value,
    reason = "UniFFI exported signature requires owned String and Vec parameters"
)]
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
    let fmt = ArchiveFormat::from_str(&format)?;
    let mut total_bytes = 0usize;
    let mut owned: Vec<(String, Vec<u8>)> = Vec::with_capacity(input_paths.len());
    for p in input_paths {
        let safe_in = validate_path(&p)?;
        let remaining = MAX_NATIVE_ARCHIVE_BYTES.saturating_sub(total_bytes);
        let data = read_bounded_file(safe_in, remaining)?;
        total_bytes = total_bytes.checked_add(data.len()).ok_or_else(|| {
            NativeBridgeError::InvalidInput("Archive input byte total overflow".to_string())
        })?;
        let name = safe_in.file_name().map_or_else(
            || "file.bin".to_string(),
            |n| n.to_string_lossy().into_owned(),
        );
        owned.push((name, data));
    }
    let refs: Vec<(&str, &[u8])> = owned
        .iter()
        .map(|(n, d)| (n.as_str(), d.as_slice()))
        .collect();
    let out = create_archive(&refs, fmt)?;
    fs::write(safe_out, &out.bytes)?;
    Ok(NativeFileResult {
        output_path,
        bytes_written: out.bytes.len() as u64,
    })
}

/// Extract a single entry from a `.zip`, `.tar`, `.tar.gz`, `.gz`, or `.7z` archive to disk.
#[expect(
    clippy::needless_pass_by_value,
    reason = "UniFFI exported signature requires owned String parameters"
)]
pub fn extract_archive_path(
    archive_path: String,
    entry_path: String,
    output_path: String,
) -> Result<NativeFileResult, NativeBridgeError> {
    let safe_archive = validate_path(&archive_path)?;
    let safe_out = validate_path(&output_path)?;
    ensure_distinct_paths(safe_archive, safe_out)?;
    let bytes = read_bounded_file(safe_archive, MAX_NATIVE_FILE_BYTES)?;
    let out = extract_entry(&bytes, &entry_path, Some(&archive_path))?;
    fs::write(safe_out, &out.bytes)?;
    Ok(NativeFileResult {
        output_path,
        bytes_written: out.bytes.len() as u64,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    static TEST_DIR_COUNTER: AtomicU64 = AtomicU64::new(0);

    fn unique_test_dir(label: &str) -> std::path::PathBuf {
        let id = TEST_DIR_COUNTER.fetch_add(1, Ordering::Relaxed);
        let dir = std::env::temp_dir().join(format!(
            "ogun_native_ffi_{label}_{}_{}",
            std::process::id(),
            id
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn roundtrip_disk_hash_and_archive() {
        let dir = unique_test_dir("roundtrip");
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

    #[test]
    fn enforces_bounded_file_reads_and_error_conversions() {
        let dir = unique_test_dir("bounded");
        let path = dir.join("tiny.bin");
        fs::write(&path, b"0123456789").unwrap();
        assert!(matches!(
            read_bounded_file(&path, 5),
            Err(NativeBridgeError::InvalidInput(_))
        ));
        assert_eq!(read_bounded_file(&path, 10).unwrap(), b"0123456789");
        let _ = fs::remove_dir_all(&dir);

        let io_err: NativeBridgeError =
            std::io::Error::new(std::io::ErrorKind::NotFound, "missing").into();
        assert!(matches!(io_err, NativeBridgeError::IoError(msg) if msg.contains("missing")));

        let ogun_err: NativeBridgeError = OgunError::InvalidInput("bad".to_string()).into();
        assert!(matches!(ogun_err, NativeBridgeError::InvalidInput(msg) if msg == "bad"));
    }

    #[test]
    fn public_types_are_send_and_sync() {
        fn assert_send_sync<T: Send + Sync>() {}
        assert_send_sync::<NativeBridgeError>();
        assert_send_sync::<NativeHashResult>();
        assert_send_sync::<NativeFileResult>();
    }
}
