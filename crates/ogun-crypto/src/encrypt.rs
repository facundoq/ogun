use aes::Aes256;
use aes_gcm::{
    Aes256Gcm, Nonce as AesNonce,
    aead::{Aead, KeyInit},
};
use age::secrecy::SecretString;
use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64_STANDARD};
use cbc::cipher::{BlockDecryptMut, BlockEncryptMut, KeyIvInit, block_padding::Pkcs7};
use chacha20poly1305::{ChaCha20Poly1305, Nonce as ChaChaNonce, XChaCha20Poly1305, XNonce};
use ogun_common::{BinaryOutput, OgunError, ProgressSink, Result};
use pbkdf2::pbkdf2_hmac;
use rand::{RngCore, rngs::OsRng};
use serde::{Deserialize, Serialize};
use sha2::Sha256;
use std::io::{Read, Write};
use zeroize::Zeroizing;

type Aes256CbcEnc = cbc::Encryptor<Aes256>;
type Aes256CbcDec = cbc::Decryptor<Aes256>;

const AES_GCM_MAGIC: &[u8; 5] = b"OGUN1";
const XCHACHA_MAGIC: &[u8; 5] = b"OGUN2";
const CHACHA_MAGIC: &[u8; 5] = b"OGUN3";
const OPENSSL_SALTED_MAGIC: &[u8; 8] = b"Salted__";
const OPENSSL_BASE64_PREFIX: &str = "U2FsdGVkX1";

const OGUN_ARMOR_BEGIN: &str = "-----BEGIN OGUN ENCRYPTED MESSAGE-----";
const OGUN_ARMOR_END: &str = "-----END OGUN ENCRYPTED MESSAGE-----";

const OGUN_SALT_LEN: usize = 16;
const NONCE_12_LEN: usize = 12;
const NONCE_24_LEN: usize = 24;
const AEAD_TAG_LEN: usize = 16;
const PBKDF2_ITERATIONS: u32 = 100_000;

const OPENSSL_SALT_LEN: usize = 8;
const OPENSSL_PBKDF2_ITERATIONS: u32 = 10_000;

/// Supported offline encryption formats and ASCII-armored variants.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum EncryptionAlgorithm {
    /// Binary `age` passphrase-encrypted format.
    Age,
    /// ASCII-armored `age` passphrase-encrypted format.
    AgeArmor,
    /// Binary Ogun AES-256-GCM encrypted format.
    Aes256Gcm,
    /// ASCII-armored Ogun AES-256-GCM encrypted format.
    Aes256GcmArmor,
    /// Binary Ogun XChaCha20-Poly1305 encrypted format.
    #[serde(rename = "xchacha20poly1305")]
    XChaCha20Poly1305,
    /// ASCII-armored Ogun XChaCha20-Poly1305 encrypted format.
    #[serde(rename = "xchacha20poly1305-armor")]
    XChaCha20Poly1305Armor,
    /// Binary Ogun ChaCha20-Poly1305 encrypted format.
    #[serde(rename = "chacha20poly1305")]
    ChaCha20Poly1305,
    /// ASCII-armored Ogun ChaCha20-Poly1305 encrypted format.
    #[serde(rename = "chacha20poly1305-armor")]
    ChaCha20Poly1305Armor,
    /// Binary OpenSSL-compatible AES-256-CBC format.
    #[serde(rename = "openssl-aes256cbc")]
    OpensslAes256Cbc,
    /// Base64-wrapped OpenSSL-compatible AES-256-CBC format.
    #[serde(rename = "openssl-aes256cbc-base64")]
    OpensslAes256CbcBase64,
}

impl std::fmt::Display for EncryptionAlgorithm {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let label = match self {
            Self::Age => "age",
            Self::AgeArmor => "age-armor",
            Self::Aes256Gcm => "aes256gcm",
            Self::Aes256GcmArmor => "aes256gcm-armor",
            Self::XChaCha20Poly1305 => "xchacha20poly1305",
            Self::XChaCha20Poly1305Armor => "xchacha20poly1305-armor",
            Self::ChaCha20Poly1305 => "chacha20poly1305",
            Self::ChaCha20Poly1305Armor => "chacha20poly1305-armor",
            Self::OpensslAes256Cbc => "openssl-aes256cbc",
            Self::OpensslAes256CbcBase64 => "openssl-aes256cbc-base64",
        };
        f.write_str(label)
    }
}

impl std::str::FromStr for EncryptionAlgorithm {
    type Err = OgunError;

    fn from_str(s: &str) -> Result<Self> {
        match s.trim().to_ascii_lowercase().as_str() {
            "age" => Ok(Self::Age),
            "age-armor" | "agearmor" | "armor" => Ok(Self::AgeArmor),
            "aes" | "aes256" | "aes-256-gcm" | "aes256gcm" => Ok(Self::Aes256Gcm),
            "aes-armor" | "aes256gcm-armor" | "aes-256-gcm-armor" => Ok(Self::Aes256GcmArmor),
            "xchacha" | "xchacha20" | "xchacha20-poly1305" | "xchacha20poly1305" => {
                Ok(Self::XChaCha20Poly1305)
            }
            "xchacha-armor"
            | "xchacha20-armor"
            | "xchacha20-poly1305-armor"
            | "xchacha20poly1305-armor" => Ok(Self::XChaCha20Poly1305Armor),
            "chacha" | "chacha20" | "chacha20-poly1305" | "chacha20poly1305" => {
                Ok(Self::ChaCha20Poly1305)
            }
            "chacha-armor"
            | "chacha20-armor"
            | "chacha20-poly1305-armor"
            | "chacha20poly1305-armor" => Ok(Self::ChaCha20Poly1305Armor),
            "openssl"
            | "aes-256-cbc"
            | "aes256cbc"
            | "openssl-aes256cbc"
            | "openssl-aes-256-cbc" => Ok(Self::OpensslAes256Cbc),
            "openssl-base64"
            | "openssl-armor"
            | "openssl-aes256cbc-base64"
            | "openssl-aes-256-cbc-base64"
            | "aes256cbc-base64" => Ok(Self::OpensslAes256CbcBase64),
            other => Err(OgunError::InvalidInput(format!(
                "Unsupported encryption algorithm '{other}'. Supported: age, age-armor, aes256gcm, aes256gcm-armor, xchacha20poly1305, xchacha20poly1305-armor, chacha20poly1305, chacha20poly1305-armor, openssl-aes256cbc, openssl-aes256cbc-base64"
            ))),
        }
    }
}

fn wrap_base64_64(bytes: &[u8]) -> String {
    let encoded = BASE64_STANDARD.encode(bytes);
    let mut wrapped = String::with_capacity(encoded.len() + encoded.len() / 64 + 2);
    for chunk in encoded.as_bytes().chunks(64) {
        if let Ok(line) = std::str::from_utf8(chunk) {
            wrapped.push_str(line);
            wrapped.push('\n');
        }
    }
    wrapped
}

fn wrap_ogun_armor(raw: &[u8]) -> Vec<u8> {
    let body = wrap_base64_64(raw);
    format!("{OGUN_ARMOR_BEGIN}\n{body}{OGUN_ARMOR_END}\n").into_bytes()
}

fn try_unwrap_ogun_armor(input: &[u8]) -> Result<Option<Vec<u8>>> {
    let Ok(text) = std::str::from_utf8(input) else {
        return Ok(None);
    };
    let trimmed = text.trim();
    if !trimmed.starts_with(OGUN_ARMOR_BEGIN) {
        return Ok(None);
    }
    let after_begin = trimmed
        .strip_prefix(OGUN_ARMOR_BEGIN)
        .ok_or_else(|| OgunError::InvalidInput("Malformed ogun armored header".to_string()))?;
    let Some(end_idx) = after_begin.find(OGUN_ARMOR_END) else {
        return Err(OgunError::InvalidInput(
            "ogun armored message is missing its closing footer".to_string(),
        ));
    };
    let b64: String = after_begin[..end_idx]
        .chars()
        .filter(|c| !c.is_whitespace())
        .collect();
    let decoded = BASE64_STANDARD.decode(b64).map_err(|_| {
        OgunError::InvalidInput("ogun armored message contains invalid Base64 data".to_string())
    })?;
    Ok(Some(decoded))
}

fn try_unwrap_openssl_base64(input: &[u8]) -> Result<Option<Vec<u8>>> {
    let Ok(text) = std::str::from_utf8(input) else {
        return Ok(None);
    };
    let trimmed = text.trim();
    if !trimmed.starts_with(OPENSSL_BASE64_PREFIX) {
        return Ok(None);
    }
    let b64: String = trimmed.chars().filter(|c| !c.is_whitespace()).collect();
    let decoded = BASE64_STANDARD.decode(b64).map_err(|_| {
        OgunError::InvalidInput("OpenSSL Base64 ciphertext is corrupted".to_string())
    })?;
    if !decoded.starts_with(OPENSSL_SALTED_MAGIC) {
        return Ok(None);
    }
    Ok(Some(decoded))
}

fn finish_ogun_output(
    raw: Vec<u8>,
    armor: bool,
    algo_name: &str,
    plaintext_len: usize,
) -> BinaryOutput {
    if armor {
        BinaryOutput::new(
            wrap_ogun_armor(&raw),
            "text/plain;charset=utf-8",
            "ogun.asc",
        )
        .with_stat("algorithm", algo_name)
        .with_stat("inputBytes", plaintext_len)
    } else {
        BinaryOutput::new(raw, "application/octet-stream", "ogun.enc")
            .with_stat("algorithm", algo_name)
            .with_stat("inputBytes", plaintext_len)
    }
}

/// Encrypts `plaintext` with `passphrase` using `algorithm`.
pub fn encrypt_bytes(
    plaintext: &[u8],
    passphrase: &str,
    algorithm: EncryptionAlgorithm,
    progress: &mut dyn ProgressSink,
) -> Result<BinaryOutput> {
    if passphrase.is_empty() {
        return Err(OgunError::InvalidInput(
            "Passphrase must not be empty".to_string(),
        ));
    }

    progress.check(0, Some(2), "Deriving encryption key")?;

    match algorithm {
        EncryptionAlgorithm::Aes256Gcm | EncryptionAlgorithm::Aes256GcmArmor => {
            let armor = matches!(algorithm, EncryptionAlgorithm::Aes256GcmArmor);
            let mut salt = [0u8; OGUN_SALT_LEN];
            let mut nonce_bytes = [0u8; NONCE_12_LEN];
            OsRng.fill_bytes(&mut salt);
            OsRng.fill_bytes(&mut nonce_bytes);

            let mut key = Zeroizing::new([0u8; 32]);
            pbkdf2_hmac::<Sha256>(passphrase.as_bytes(), &salt, PBKDF2_ITERATIONS, &mut *key);
            progress.check(1, Some(2), "Encrypting (AES-256-GCM)")?;

            let cipher = Aes256Gcm::new_from_slice(&*key)
                .map_err(|e| OgunError::Processing(format!("AES key init failed: {e}")))?;
            drop(key);

            let ciphertext = cipher
                .encrypt(AesNonce::from_slice(&nonce_bytes), plaintext)
                .map_err(|e| OgunError::Processing(format!("AES encryption failed: {e}")))?;

            let mut out = Vec::with_capacity(
                AES_GCM_MAGIC.len() + OGUN_SALT_LEN + NONCE_12_LEN + ciphertext.len(),
            );
            out.extend_from_slice(AES_GCM_MAGIC);
            out.extend_from_slice(&salt);
            out.extend_from_slice(&nonce_bytes);
            out.extend_from_slice(&ciphertext);

            progress.check(2, Some(2), "Done")?;
            Ok(finish_ogun_output(
                out,
                armor,
                if armor {
                    "aes256gcm-armor"
                } else {
                    "aes256gcm"
                },
                plaintext.len(),
            ))
        }
        EncryptionAlgorithm::XChaCha20Poly1305 | EncryptionAlgorithm::XChaCha20Poly1305Armor => {
            let armor = matches!(algorithm, EncryptionAlgorithm::XChaCha20Poly1305Armor);
            let mut salt = [0u8; OGUN_SALT_LEN];
            let mut nonce_bytes = [0u8; NONCE_24_LEN];
            OsRng.fill_bytes(&mut salt);
            OsRng.fill_bytes(&mut nonce_bytes);

            let mut key = Zeroizing::new([0u8; 32]);
            pbkdf2_hmac::<Sha256>(passphrase.as_bytes(), &salt, PBKDF2_ITERATIONS, &mut *key);
            progress.check(1, Some(2), "Encrypting (XChaCha20-Poly1305)")?;

            let cipher = XChaCha20Poly1305::new_from_slice(&*key)
                .map_err(|e| OgunError::Processing(format!("XChaCha20 key init failed: {e}")))?;
            drop(key);

            let ciphertext = cipher
                .encrypt(XNonce::from_slice(&nonce_bytes), plaintext)
                .map_err(|e| OgunError::Processing(format!("XChaCha20 encryption failed: {e}")))?;

            let mut out = Vec::with_capacity(
                XCHACHA_MAGIC.len() + OGUN_SALT_LEN + NONCE_24_LEN + ciphertext.len(),
            );
            out.extend_from_slice(XCHACHA_MAGIC);
            out.extend_from_slice(&salt);
            out.extend_from_slice(&nonce_bytes);
            out.extend_from_slice(&ciphertext);

            progress.check(2, Some(2), "Done")?;
            Ok(finish_ogun_output(
                out,
                armor,
                if armor {
                    "xchacha20poly1305-armor"
                } else {
                    "xchacha20poly1305"
                },
                plaintext.len(),
            ))
        }
        EncryptionAlgorithm::ChaCha20Poly1305 | EncryptionAlgorithm::ChaCha20Poly1305Armor => {
            let armor = matches!(algorithm, EncryptionAlgorithm::ChaCha20Poly1305Armor);
            let mut salt = [0u8; OGUN_SALT_LEN];
            let mut nonce_bytes = [0u8; NONCE_12_LEN];
            OsRng.fill_bytes(&mut salt);
            OsRng.fill_bytes(&mut nonce_bytes);

            let mut key = Zeroizing::new([0u8; 32]);
            pbkdf2_hmac::<Sha256>(passphrase.as_bytes(), &salt, PBKDF2_ITERATIONS, &mut *key);
            progress.check(1, Some(2), "Encrypting (ChaCha20-Poly1305)")?;

            let cipher = ChaCha20Poly1305::new_from_slice(&*key)
                .map_err(|e| OgunError::Processing(format!("ChaCha20 key init failed: {e}")))?;
            drop(key);

            let ciphertext = cipher
                .encrypt(ChaChaNonce::from_slice(&nonce_bytes), plaintext)
                .map_err(|e| OgunError::Processing(format!("ChaCha20 encryption failed: {e}")))?;

            let mut out = Vec::with_capacity(
                CHACHA_MAGIC.len() + OGUN_SALT_LEN + NONCE_12_LEN + ciphertext.len(),
            );
            out.extend_from_slice(CHACHA_MAGIC);
            out.extend_from_slice(&salt);
            out.extend_from_slice(&nonce_bytes);
            out.extend_from_slice(&ciphertext);

            progress.check(2, Some(2), "Done")?;
            Ok(finish_ogun_output(
                out,
                armor,
                if armor {
                    "chacha20poly1305-armor"
                } else {
                    "chacha20poly1305"
                },
                plaintext.len(),
            ))
        }
        EncryptionAlgorithm::OpensslAes256Cbc | EncryptionAlgorithm::OpensslAes256CbcBase64 => {
            let as_base64 = matches!(algorithm, EncryptionAlgorithm::OpensslAes256CbcBase64);
            let mut salt = [0u8; OPENSSL_SALT_LEN];
            OsRng.fill_bytes(&mut salt);

            let mut key_iv = Zeroizing::new([0u8; 48]);
            pbkdf2_hmac::<Sha256>(
                passphrase.as_bytes(),
                &salt,
                OPENSSL_PBKDF2_ITERATIONS,
                &mut *key_iv,
            );
            progress.check(1, Some(2), "Encrypting (OpenSSL AES-256-CBC)")?;

            let cipher = Aes256CbcEnc::new_from_slices(&key_iv[..32], &key_iv[32..48])
                .map_err(|e| OgunError::Processing(format!("OpenSSL AES key init failed: {e}")))?;
            drop(key_iv);

            let ciphertext = cipher.encrypt_padded_vec_mut::<Pkcs7>(plaintext);
            let mut raw = Vec::with_capacity(
                OPENSSL_SALTED_MAGIC.len() + OPENSSL_SALT_LEN + ciphertext.len(),
            );
            raw.extend_from_slice(OPENSSL_SALTED_MAGIC);
            raw.extend_from_slice(&salt);
            raw.extend_from_slice(&ciphertext);

            progress.check(2, Some(2), "Done")?;
            if as_base64 {
                Ok(BinaryOutput::new(
                    wrap_base64_64(&raw).into_bytes(),
                    "text/plain;charset=utf-8",
                    "enc.b64",
                )
                .with_stat("algorithm", "openssl-aes256cbc-base64")
                .with_stat("inputBytes", plaintext.len()))
            } else {
                Ok(BinaryOutput::new(raw, "application/octet-stream", "enc")
                    .with_stat("algorithm", "openssl-aes256cbc")
                    .with_stat("inputBytes", plaintext.len()))
            }
        }
        EncryptionAlgorithm::Age | EncryptionAlgorithm::AgeArmor => {
            let armor = matches!(algorithm, EncryptionAlgorithm::AgeArmor);
            let encryptor =
                age::Encryptor::with_user_passphrase(SecretString::from(passphrase.to_string()));
            progress.check(1, Some(2), "Encrypting (Age)")?;

            let mut encrypted = Vec::new();
            if armor {
                let armor_writer = age::armor::ArmoredWriter::wrap_output(
                    &mut encrypted,
                    age::armor::Format::AsciiArmor,
                )
                .map_err(|e| OgunError::Processing(format!("Age armor init failed: {e}")))?;
                let mut writer = encryptor
                    .wrap_output(armor_writer)
                    .map_err(|e| OgunError::Processing(format!("Age encrypt init failed: {e}")))?;
                writer.write_all(plaintext)?;
                let armor_w = writer
                    .finish()
                    .map_err(|e| OgunError::Processing(format!("Age finish failed: {e}")))?;
                armor_w
                    .finish()
                    .map_err(|e| OgunError::Processing(format!("Age armor finish failed: {e}")))?;
            } else {
                let mut writer = encryptor
                    .wrap_output(&mut encrypted)
                    .map_err(|e| OgunError::Processing(format!("Age encrypt init failed: {e}")))?;
                writer.write_all(plaintext)?;
                writer
                    .finish()
                    .map_err(|e| OgunError::Processing(format!("Age finish failed: {e}")))?;
            }

            progress.check(2, Some(2), "Done")?;
            Ok(BinaryOutput::new(
                encrypted,
                if armor {
                    "text/plain;charset=utf-8"
                } else {
                    "application/octet-stream"
                },
                if armor { "age.asc" } else { "age" },
            )
            .with_stat("algorithm", if armor { "age-armor" } else { "age" })
            .with_stat("inputBytes", plaintext.len()))
        }
    }
}

fn decrypt_ogun_binary(
    payload: &[u8],
    original_len: usize,
    passphrase: &str,
    progress: &mut dyn ProgressSink,
) -> Result<Option<BinaryOutput>> {
    if payload.starts_with(AES_GCM_MAGIC) {
        let header_len = AES_GCM_MAGIC.len() + OGUN_SALT_LEN + NONCE_12_LEN;
        if payload.len() < header_len + AEAD_TAG_LEN {
            return Err(OgunError::InvalidInput(
                "Encrypted AES-256-GCM payload is truncated".to_string(),
            ));
        }
        let salt = &payload[AES_GCM_MAGIC.len()..AES_GCM_MAGIC.len() + OGUN_SALT_LEN];
        let nonce_bytes = &payload[AES_GCM_MAGIC.len() + OGUN_SALT_LEN..header_len];
        let body = &payload[header_len..];

        let mut key = Zeroizing::new([0u8; 32]);
        pbkdf2_hmac::<Sha256>(passphrase.as_bytes(), salt, PBKDF2_ITERATIONS, &mut *key);
        progress.check(1, Some(2), "Decrypting (AES-256-GCM)")?;

        let cipher = Aes256Gcm::new_from_slice(&*key)
            .map_err(|e| OgunError::Processing(format!("AES key init failed: {e}")))?;
        drop(key);

        let plaintext = cipher
            .decrypt(AesNonce::from_slice(nonce_bytes), body)
            .map_err(|_| {
                OgunError::InvalidInput(
                    "Decryption failed — wrong passphrase or corrupted ciphertext".to_string(),
                )
            })?;

        progress.check(2, Some(2), "Done")?;
        return Ok(Some(
            BinaryOutput::new(plaintext, "application/octet-stream", "bin")
                .with_stat("algorithm", "aes256gcm")
                .with_stat("inputBytes", original_len),
        ));
    }

    if payload.starts_with(XCHACHA_MAGIC) {
        let header_len = XCHACHA_MAGIC.len() + OGUN_SALT_LEN + NONCE_24_LEN;
        if payload.len() < header_len + AEAD_TAG_LEN {
            return Err(OgunError::InvalidInput(
                "Encrypted XChaCha20-Poly1305 payload is truncated".to_string(),
            ));
        }
        let salt = &payload[XCHACHA_MAGIC.len()..XCHACHA_MAGIC.len() + OGUN_SALT_LEN];
        let nonce_bytes = &payload[XCHACHA_MAGIC.len() + OGUN_SALT_LEN..header_len];
        let body = &payload[header_len..];

        let mut key = Zeroizing::new([0u8; 32]);
        pbkdf2_hmac::<Sha256>(passphrase.as_bytes(), salt, PBKDF2_ITERATIONS, &mut *key);
        progress.check(1, Some(2), "Decrypting (XChaCha20-Poly1305)")?;

        let cipher = XChaCha20Poly1305::new_from_slice(&*key)
            .map_err(|e| OgunError::Processing(format!("XChaCha20 key init failed: {e}")))?;
        drop(key);

        let plaintext = cipher
            .decrypt(XNonce::from_slice(nonce_bytes), body)
            .map_err(|_| {
                OgunError::InvalidInput(
                    "Decryption failed — wrong passphrase or corrupted ciphertext".to_string(),
                )
            })?;

        progress.check(2, Some(2), "Done")?;
        return Ok(Some(
            BinaryOutput::new(plaintext, "application/octet-stream", "bin")
                .with_stat("algorithm", "xchacha20poly1305")
                .with_stat("inputBytes", original_len),
        ));
    }

    if payload.starts_with(CHACHA_MAGIC) {
        let header_len = CHACHA_MAGIC.len() + OGUN_SALT_LEN + NONCE_12_LEN;
        if payload.len() < header_len + AEAD_TAG_LEN {
            return Err(OgunError::InvalidInput(
                "Encrypted ChaCha20-Poly1305 payload is truncated".to_string(),
            ));
        }
        let salt = &payload[CHACHA_MAGIC.len()..CHACHA_MAGIC.len() + OGUN_SALT_LEN];
        let nonce_bytes = &payload[CHACHA_MAGIC.len() + OGUN_SALT_LEN..header_len];
        let body = &payload[header_len..];

        let mut key = Zeroizing::new([0u8; 32]);
        pbkdf2_hmac::<Sha256>(passphrase.as_bytes(), salt, PBKDF2_ITERATIONS, &mut *key);
        progress.check(1, Some(2), "Decrypting (ChaCha20-Poly1305)")?;

        let cipher = ChaCha20Poly1305::new_from_slice(&*key)
            .map_err(|e| OgunError::Processing(format!("ChaCha20 key init failed: {e}")))?;
        drop(key);

        let plaintext = cipher
            .decrypt(ChaChaNonce::from_slice(nonce_bytes), body)
            .map_err(|_| {
                OgunError::InvalidInput(
                    "Decryption failed — wrong passphrase or corrupted ciphertext".to_string(),
                )
            })?;

        progress.check(2, Some(2), "Done")?;
        return Ok(Some(
            BinaryOutput::new(plaintext, "application/octet-stream", "bin")
                .with_stat("algorithm", "chacha20poly1305")
                .with_stat("inputBytes", original_len),
        ));
    }

    Ok(None)
}

fn decrypt_openssl_binary(
    payload: &[u8],
    original_len: usize,
    passphrase: &str,
    progress: &mut dyn ProgressSink,
) -> Result<BinaryOutput> {
    let header_len = OPENSSL_SALTED_MAGIC.len() + OPENSSL_SALT_LEN;
    if payload.len() < header_len + 16 || !(payload.len() - header_len).is_multiple_of(16) {
        return Err(OgunError::InvalidInput(
            "OpenSSL AES-256-CBC payload is truncated or misaligned".to_string(),
        ));
    }
    let salt = &payload[OPENSSL_SALTED_MAGIC.len()..header_len];
    let body = &payload[header_len..];

    let mut key_iv = Zeroizing::new([0u8; 48]);
    pbkdf2_hmac::<Sha256>(
        passphrase.as_bytes(),
        salt,
        OPENSSL_PBKDF2_ITERATIONS,
        &mut *key_iv,
    );
    progress.check(1, Some(2), "Decrypting (OpenSSL AES-256-CBC)")?;

    let cipher = Aes256CbcDec::new_from_slices(&key_iv[..32], &key_iv[32..48])
        .map_err(|e| OgunError::Processing(format!("OpenSSL AES key init failed: {e}")))?;
    drop(key_iv);

    let plaintext = cipher.decrypt_padded_vec_mut::<Pkcs7>(body).map_err(|_| {
        OgunError::InvalidInput(
            "OpenSSL decryption failed — wrong passphrase or corrupted ciphertext".to_string(),
        )
    })?;

    progress.check(2, Some(2), "Done")?;
    Ok(
        BinaryOutput::new(plaintext, "application/octet-stream", "bin")
            .with_stat("algorithm", "openssl-aes256cbc")
            .with_stat("inputBytes", original_len),
    )
}

/// Automatically detects ogun AEAD (`OGUN1` AES-256-GCM, `OGUN2` XChaCha20-Poly1305,
/// `OGUN3` ChaCha20-Poly1305 — binary or ASCII-armored), OpenSSL `Salted__` AES-256-CBC
/// (binary or `-a` Base64), and standard `age` (binary or ASCII-armored) and decrypts
/// with the provided passphrase.
pub fn decrypt_bytes(
    ciphertext: &[u8],
    passphrase: &str,
    progress: &mut dyn ProgressSink,
) -> Result<BinaryOutput> {
    if passphrase.is_empty() {
        return Err(OgunError::InvalidInput(
            "Passphrase must not be empty".to_string(),
        ));
    }

    progress.check(0, Some(2), "Detecting format & deriving key")?;

    // 1. ogun ASCII-armored AEAD container
    if let Some(decoded) = try_unwrap_ogun_armor(ciphertext)? {
        if let Some(out) = decrypt_ogun_binary(&decoded, ciphertext.len(), passphrase, progress)? {
            return Ok(out);
        }
        return Err(OgunError::UnsupportedFormat(
            "ogun armored block does not contain a recognized cipher header".to_string(),
        ));
    }

    // 2. Raw binary ogun AEAD containers (OGUN1 / OGUN2 / OGUN3)
    if let Some(out) = decrypt_ogun_binary(ciphertext, ciphertext.len(), passphrase, progress)? {
        return Ok(out);
    }

    // 3. OpenSSL Salted__ AES-256-CBC (raw binary or Base64 -a)
    if ciphertext.starts_with(OPENSSL_SALTED_MAGIC) {
        return decrypt_openssl_binary(ciphertext, ciphertext.len(), passphrase, progress);
    }
    if let Some(decoded) = try_unwrap_openssl_base64(ciphertext)? {
        return decrypt_openssl_binary(&decoded, ciphertext.len(), passphrase, progress);
    }

    // 4. Age binary or ASCII armor
    let armor_reader = age::armor::ArmoredReader::new(ciphertext);
    let decryptor = age::Decryptor::new(armor_reader).map_err(|e| {
        OgunError::UnsupportedFormat(format!(
            "Not a recognized Age, ogun AEAD, or OpenSSL encrypted file: {e}"
        ))
    })?;
    progress.check(1, Some(2), "Decrypting (Age)")?;

    let identity = age::scrypt::Identity::new(SecretString::from(passphrase.to_string()));
    let mut reader = decryptor
        .decrypt(std::iter::once(&identity as &dyn age::Identity))
        .map_err(|_| {
            OgunError::InvalidInput(
                "Age decryption failed — wrong passphrase or corrupted file".to_string(),
            )
        })?;

    let mut plaintext = Vec::new();
    reader.read_to_end(&mut plaintext)?;
    progress.check(2, Some(2), "Done")?;

    Ok(
        BinaryOutput::new(plaintext, "application/octet-stream", "bin")
            .with_stat("algorithm", "age")
            .with_stat("inputBytes", ciphertext.len()),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use ogun_common::NoopProgress;

    #[test]
    fn roundtrips_all_algorithms_and_rejects_wrong_passphrase() {
        let mut p = NoopProgress;
        let msg = "Top secret local notes inside ogun — with UTF-8 accents: café, niño, árbol!"
            .as_bytes();

        for algo in [
            EncryptionAlgorithm::Age,
            EncryptionAlgorithm::AgeArmor,
            EncryptionAlgorithm::Aes256Gcm,
            EncryptionAlgorithm::Aes256GcmArmor,
            EncryptionAlgorithm::XChaCha20Poly1305,
            EncryptionAlgorithm::XChaCha20Poly1305Armor,
            EncryptionAlgorithm::ChaCha20Poly1305,
            EncryptionAlgorithm::ChaCha20Poly1305Armor,
            EncryptionAlgorithm::OpensslAes256Cbc,
            EncryptionAlgorithm::OpensslAes256CbcBase64,
        ] {
            let enc = encrypt_bytes(msg, "forge-ember-42", algo, &mut p).unwrap();
            let dec = decrypt_bytes(&enc.bytes, "forge-ember-42", &mut p).unwrap();
            assert_eq!(dec.bytes, msg, "roundtrip failed for {algo:?}");

            assert!(
                decrypt_bytes(&enc.bytes, "wrong-pass", &mut p).is_err(),
                "wrong passphrase should fail for {algo:?}"
            );
        }
    }

    #[test]
    fn decrypts_real_openssl_cli_vector() {
        // Generated via:
        // printf 'Ogun OpenSSL interop test payload!' | openssl enc -aes-256-cbc -pbkdf2 -salt -a -pass pass:ember-secret-99
        let vector = b"U2FsdGVkX1+f+/Fqx0jH3ZvjrZi9DFYQY2XcVn4wHmrQnyvVGg0WJKyAQNFSGLRc\nL0GmoQfrwyyjO20s6lv74A==\n";
        let mut p = NoopProgress;
        let dec = decrypt_bytes(vector, "ember-secret-99", &mut p).unwrap();
        assert_eq!(dec.bytes, b"Ogun OpenSSL interop test payload!");
        assert_eq!(
            dec.stats.get("algorithm").and_then(|v| v.as_str()),
            Some("openssl-aes256cbc")
        );
    }
}
