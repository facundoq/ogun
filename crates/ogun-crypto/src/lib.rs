//! Local offline cryptography, hashing, encoding, JWT, ID, password, and SSH keypair utilities.
//!
//! # Examples
//!
//! ```
//! use ogun_common::NoopProgress;
//! use ogun_crypto::{EncodingFormat, HashAlgorithm, decode_bytes, encode_bytes, hash_bytes};
//!
//! let mut progress = NoopProgress;
//! let digest = hash_bytes(b"abc", HashAlgorithm::Sha256, &mut progress)?;
//! assert_eq!(digest.hex.len(), 64);
//!
//! let encoded = encode_bytes(b"ogun", EncodingFormat::Base64);
//! assert_eq!(decode_bytes(&encoded, EncodingFormat::Base64)?, b"ogun");
//! # Ok::<(), ogun_common::OgunError>(())
//! ```

/// Offline X.509 / TLS certificate inspection for PEM chains and DER binaries.
pub mod cert;
/// Base64, Base64URL, Base58, hexadecimal, and percent encoding/decoding.
pub mod encode;
/// Passphrase-based encryption and decryption (Age, AEAD, and OpenSSL CBC).
pub mod encrypt;
/// Streaming and one-shot cryptographic hashing and digest verification.
pub mod hash;
/// Bulk UUID v4/v7, ULID, and NanoID generation.
pub mod id;
/// JWT decoding and HMAC signature verification.
pub mod jwt;
/// Offline Ed25519 OpenSSH keypair generation.
pub mod keygen;
/// Cryptographically random passwords, passphrases, and numeric PINs.
pub mod password;
/// Offline RFC 4226 HOTP, RFC 6238 TOTP, and `otpauth://` URI parsing utilities.
pub mod totp;

pub use cert::{CertInfo, inspect_certificates};
pub use encode::{EncodingFormat, decode_bytes, encode_bytes, encode_data_uri};
pub use encrypt::{EncryptionAlgorithm, decrypt_bytes, encrypt_bytes};
pub use hash::{
    HashAlgorithm, HashResult, HashVerifyResult, hash_all_bytes, hash_bytes, hash_reader,
    verify_hash,
};
pub use id::{IdFormat, IdOptions, generate_ids};
pub use jwt::{JwtDecodeResult, JwtVerifyResult, decode_jwt, verify_jwt_hmac};
pub use keygen::{KeypairOptions, SshKeypairResult, generate_ssh_keypair};
pub use password::{
    PassphraseOptions, PassphraseResult, PasswordOptions, PasswordResult, PasswordStrength,
    PinOptions, generate_passphrases, generate_passwords, generate_pins,
};
pub use totp::{
    OtpAuthUri, TotpAlgorithm, TotpCodeResult, TotpOptions, format_otpauth_uri, generate_hotp,
    generate_totp, parse_otpauth_uri,
};
