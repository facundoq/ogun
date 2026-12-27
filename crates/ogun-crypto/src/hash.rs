use md5::{Digest as _, Md5};
use ogun_common::{OgunError, ProgressSink, Result};
use serde::{Deserialize, Serialize};
use sha1::Sha1;
use sha2::{Sha256, Sha512};
use std::io::Read;

const CHUNK_SIZE: usize = 64 * 1024;

/// Supported cryptographic and checksum digest algorithms.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum HashAlgorithm {
    /// BLAKE3 cryptographic hash.
    Blake3,
    /// SHA-256 cryptographic hash.
    Sha256,
    /// SHA-512 cryptographic hash.
    Sha512,
    /// Legacy SHA-1 hash (for checksum compatibility).
    Sha1,
    /// Legacy MD5 hash (for checksum compatibility).
    Md5,
}

impl HashAlgorithm {
    /// Returns the canonical lowercase identifier for this hash algorithm.
    #[must_use]
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Blake3 => "blake3",
            Self::Sha256 => "sha256",
            Self::Sha512 => "sha512",
            Self::Sha1 => "sha1",
            Self::Md5 => "md5",
        }
    }

    /// Returns every supported hash algorithm in canonical order.
    #[must_use]
    pub fn all() -> &'static [Self] {
        &[
            Self::Blake3,
            Self::Sha256,
            Self::Sha512,
            Self::Sha1,
            Self::Md5,
        ]
    }
}

impl std::fmt::Display for HashAlgorithm {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(self.as_str())
    }
}

impl std::str::FromStr for HashAlgorithm {
    type Err = OgunError;

    fn from_str(s: &str) -> Result<Self> {
        match s.trim().to_ascii_lowercase().as_str() {
            "blake3" => Ok(Self::Blake3),
            "sha256" | "sha-256" => Ok(Self::Sha256),
            "sha512" | "sha-512" => Ok(Self::Sha512),
            "sha1" | "sha-1" => Ok(Self::Sha1),
            "md5" => Ok(Self::Md5),
            other => Err(OgunError::InvalidInput(format!(
                "Unknown hash algorithm '{other}'. Supported: blake3, sha256, sha512, sha1, md5"
            ))),
        }
    }
}

/// Computed digest output and byte count for a single algorithm.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HashResult {
    /// Hash algorithm used.
    pub algorithm: HashAlgorithm,
    /// Hexadecimal string representation.
    pub hex: String,
    /// Total bytes read from the input stream.
    pub bytes_processed: u64,
}

/// Outcome of verifying data against an expected hexadecimal digest.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HashVerifyResult {
    /// Whether the computed digest matched `expected_hex`.
    pub matched: bool,
    /// Matched or requested hash algorithm.
    pub algorithm: Option<HashAlgorithm>,
    /// Expected hexadecimal digest string.
    pub expected_hex: String,
    /// Computed digest hex when comparison ran.
    pub computed_hex: Option<String>,
}

/// Verify `bytes` against an expected hex checksum. If `algorithm` is `None`,
/// computes all supported algorithms and checks whether any matches.
pub fn verify_hash(
    bytes: &[u8],
    expected_hex: &str,
    algorithm: Option<HashAlgorithm>,
    progress: &mut dyn ProgressSink,
) -> Result<HashVerifyResult> {
    let expected = expected_hex.trim().to_ascii_lowercase();
    if expected.is_empty() {
        return Err(OgunError::InvalidInput(
            "Expected checksum must not be empty".to_string(),
        ));
    }
    if let Some(algo) = algorithm {
        let computed = hash_bytes(bytes, algo, progress)?;
        let matched = computed.hex.eq_ignore_ascii_case(&expected);
        Ok(HashVerifyResult {
            matched,
            algorithm: Some(algo),
            expected_hex: expected,
            computed_hex: Some(computed.hex),
        })
    } else {
        let all = hash_all_bytes(bytes, progress)?;
        if let Some(found) = all.iter().find(|r| r.hex.eq_ignore_ascii_case(&expected)) {
            Ok(HashVerifyResult {
                matched: true,
                algorithm: Some(found.algorithm),
                expected_hex: expected,
                computed_hex: Some(found.hex.clone()),
            })
        } else {
            Ok(HashVerifyResult {
                matched: false,
                algorithm: None,
                expected_hex: expected,
                computed_hex: None,
            })
        }
    }
}

enum StreamHasher {
    Blake3(Box<blake3::Hasher>),
    Sha256(Sha256),
    Sha512(Sha512),
    Sha1(Sha1),
    Md5(Md5),
}

impl StreamHasher {
    fn new(algo: HashAlgorithm) -> Self {
        match algo {
            HashAlgorithm::Blake3 => Self::Blake3(Box::new(blake3::Hasher::new())),
            HashAlgorithm::Sha256 => Self::Sha256(Sha256::new()),
            HashAlgorithm::Sha512 => Self::Sha512(Sha512::new()),
            HashAlgorithm::Sha1 => Self::Sha1(Sha1::new()),
            HashAlgorithm::Md5 => Self::Md5(Md5::new()),
        }
    }

    fn update(&mut self, data: &[u8]) {
        match self {
            Self::Blake3(h) => {
                h.update(data);
            }
            Self::Sha256(h) => h.update(data),
            Self::Sha512(h) => h.update(data),
            Self::Sha1(h) => h.update(data),
            Self::Md5(h) => h.update(data),
        }
    }

    fn finalize_hex(self) -> String {
        match self {
            Self::Blake3(h) => h.finalize().to_hex().to_string(),
            Self::Sha256(h) => hex::encode(h.finalize()),
            Self::Sha512(h) => hex::encode(h.finalize()),
            Self::Sha1(h) => hex::encode(h.finalize()),
            Self::Md5(h) => hex::encode(h.finalize()),
        }
    }
}

/// Stream-hash any `Read` source with chunked progress and cooperative cancellation.
pub fn hash_reader<R: Read>(
    mut reader: R,
    algorithm: HashAlgorithm,
    total_bytes: Option<u64>,
    progress: &mut dyn ProgressSink,
) -> Result<HashResult> {
    let mut hasher = StreamHasher::new(algorithm);
    let mut buf = [0u8; CHUNK_SIZE];
    let mut processed: u64 = 0;

    let stage_hash = format!("Hashing ({algorithm})");
    let stage_fin = format!("Finalizing ({algorithm})");
    progress.check(0, total_bytes, &stage_hash)?;

    loop {
        let n = reader.read(&mut buf)?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
        processed += n as u64;
        progress.check(processed, total_bytes, &stage_hash)?;
    }

    progress.check(processed, total_bytes.or(Some(processed)), &stage_fin)?;

    Ok(HashResult {
        algorithm,
        hex: hasher.finalize_hex(),
        bytes_processed: processed,
    })
}

/// Convenience helper for hashing an in-memory byte slice.
pub fn hash_bytes(
    bytes: &[u8],
    algorithm: HashAlgorithm,
    progress: &mut dyn ProgressSink,
) -> Result<HashResult> {
    hash_reader(bytes, algorithm, Some(bytes.len() as u64), progress)
}

/// Compute all supported hashes in a single pass over `bytes`.
pub fn hash_all_bytes(bytes: &[u8], progress: &mut dyn ProgressSink) -> Result<Vec<HashResult>> {
    let total = bytes.len() as u64;
    let mut h_blake3 = blake3::Hasher::new();
    let mut h_sha256 = Sha256::new();
    let mut h_sha512 = Sha512::new();
    let mut h_sha1 = Sha1::new();
    let mut h_md5 = Md5::new();

    progress.check(0, Some(total), "Hashing (all algorithms)")?;

    let mut processed: u64 = 0;
    for chunk in bytes.chunks(CHUNK_SIZE) {
        h_blake3.update(chunk);
        h_sha256.update(chunk);
        h_sha512.update(chunk);
        h_sha1.update(chunk);
        h_md5.update(chunk);
        processed += chunk.len() as u64;
        progress.check(processed, Some(total), "Hashing (all algorithms)")?;
    }

    Ok(vec![
        HashResult {
            algorithm: HashAlgorithm::Blake3,
            hex: h_blake3.finalize().to_hex().to_string(),
            bytes_processed: total,
        },
        HashResult {
            algorithm: HashAlgorithm::Sha256,
            hex: hex::encode(h_sha256.finalize()),
            bytes_processed: total,
        },
        HashResult {
            algorithm: HashAlgorithm::Sha512,
            hex: hex::encode(h_sha512.finalize()),
            bytes_processed: total,
        },
        HashResult {
            algorithm: HashAlgorithm::Sha1,
            hex: hex::encode(h_sha1.finalize()),
            bytes_processed: total,
        },
        HashResult {
            algorithm: HashAlgorithm::Md5,
            hex: hex::encode(h_md5.finalize()),
            bytes_processed: total,
        },
    ])
}

#[cfg(test)]
mod tests {
    use super::*;
    use ogun_common::{FnProgress, NoopProgress, Progress};

    #[test]
    fn nist_and_blake3_empty_vectors() {
        let mut p = NoopProgress;
        assert_eq!(
            hash_bytes(b"", HashAlgorithm::Blake3, &mut p).unwrap().hex,
            "af1349b9f5f9a1a6a0404dea36dcc9499bcb25c9adc112b7cc9a93cae41f3262"
        );
        assert_eq!(
            hash_bytes(b"", HashAlgorithm::Sha256, &mut p).unwrap().hex,
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
        assert_eq!(
            hash_bytes(b"", HashAlgorithm::Sha512, &mut p).unwrap().hex,
            "cf83e1357eefb8bdf1542850d66d8007d620e4050b5715dc83f4a921d36ce9ce47d0d13c5d85f2b0ff8318d2877eec2f63b931bd47417a81a538327af927da3e"
        );
        assert_eq!(
            hash_bytes(b"", HashAlgorithm::Sha1, &mut p).unwrap().hex,
            "da39a3ee5e6b4b0d3255bfef95601890afd80709"
        );
        assert_eq!(
            hash_bytes(b"", HashAlgorithm::Md5, &mut p).unwrap().hex,
            "d41d8cd98f00b204e9800998ecf8427e"
        );
    }

    #[test]
    fn nist_and_blake3_abc_and_fox_vectors() {
        let mut p = NoopProgress;
        assert_eq!(
            hash_bytes(b"abc", HashAlgorithm::Sha256, &mut p)
                .unwrap()
                .hex,
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        assert_eq!(
            hash_bytes(b"abc", HashAlgorithm::Sha1, &mut p).unwrap().hex,
            "a9993e364706816aba3e25717850c26c9cd0d89d"
        );
        assert_eq!(
            hash_bytes(b"abc", HashAlgorithm::Md5, &mut p).unwrap().hex,
            "900150983cd24fb0d6963f7d28e17f72"
        );

        let fox = b"The quick brown fox jumps over the lazy dog";
        let all = hash_all_bytes(fox, &mut p).unwrap();
        assert_eq!(all.len(), 5);
        assert_eq!(
            all[1].hex,
            "d7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592"
        );
        assert_eq!(all[4].hex, "9e107d9d372bb6826bd81d3542a419d6");
    }

    #[test]
    fn cancellation_stops_streaming_hash() {
        let data = vec![0x42u8; CHUNK_SIZE * 4];
        let mut calls = 0usize;
        let mut sink = FnProgress(|_p: Progress| {
            calls += 1;
            calls < 3
        });

        let err = hash_bytes(&data, HashAlgorithm::Blake3, &mut sink).unwrap_err();
        assert_eq!(err, OgunError::Cancelled);
        assert_eq!(calls, 3);
    }
}
