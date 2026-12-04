use aes_gcm::{
    Aes256Gcm, Nonce,
    aead::{Aead, KeyInit},
};
use age::secrecy::SecretString;
use ogun_common::{BinaryOutput, OgunError, ProgressSink, Result};
use pbkdf2::pbkdf2_hmac;
use rand::{RngCore, rngs::OsRng};
use serde::{Deserialize, Serialize};
use sha2::Sha256;
use std::io::{Read, Write};
use zeroize::Zeroize;

const AES_MAGIC: &[u8; 5] = b"OGUN1";
const AES_SALT_LEN: usize = 16;
const AES_NONCE_LEN: usize = 12;
const PBKDF2_ITERATIONS: u32 = 100_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum EncryptionAlgorithm {
    Age,
    AgeArmor,
    Aes256Gcm,
}

impl std::str::FromStr for EncryptionAlgorithm {
    type Err = OgunError;

    fn from_str(s: &str) -> Result<Self> {
        match s.trim().to_ascii_lowercase().as_str() {
            "age" => Ok(Self::Age),
            "age-armor" | "agearmor" | "armor" => Ok(Self::AgeArmor),
            "aes" | "aes256" | "aes-256-gcm" | "aes256gcm" => Ok(Self::Aes256Gcm),
            other => Err(OgunError::InvalidInput(format!(
                "Unsupported encryption algorithm '{other}'. Supported: age, age-armor, aes256gcm"
            ))),
        }
    }
}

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
        EncryptionAlgorithm::Aes256Gcm => {
            let mut salt = [0u8; AES_SALT_LEN];
            let mut nonce_bytes = [0u8; AES_NONCE_LEN];
            OsRng.fill_bytes(&mut salt);
            OsRng.fill_bytes(&mut nonce_bytes);

            let mut key = [0u8; 32];
            pbkdf2_hmac::<Sha256>(passphrase.as_bytes(), &salt, PBKDF2_ITERATIONS, &mut key);
            progress.check(1, Some(2), "Encrypting (AES-256-GCM)")?;

            let cipher = Aes256Gcm::new_from_slice(&key)
                .map_err(|e| OgunError::Processing(format!("AES key init failed: {e}")))?;
            key.zeroize();

            let ciphertext = cipher
                .encrypt(Nonce::from_slice(&nonce_bytes), plaintext)
                .map_err(|e| OgunError::Processing(format!("AES encryption failed: {e}")))?;

            let mut out = Vec::with_capacity(
                AES_MAGIC.len() + AES_SALT_LEN + AES_NONCE_LEN + ciphertext.len(),
            );
            out.extend_from_slice(AES_MAGIC);
            out.extend_from_slice(&salt);
            out.extend_from_slice(&nonce_bytes);
            out.extend_from_slice(&ciphertext);

            progress.check(2, Some(2), "Done")?;
            Ok(
                BinaryOutput::new(out, "application/octet-stream", "ogun.enc")
                    .with_stat("algorithm", "aes256gcm")
                    .with_stat("inputBytes", plaintext.len()),
            )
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

/// Automatically detects Ogun AES-256-GCM (`OGUN1`) vs standard `age` (binary or ASCII-armored)
/// and decrypts with the provided passphrase.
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

    if ciphertext.starts_with(AES_MAGIC) {
        let header_len = AES_MAGIC.len() + AES_SALT_LEN + AES_NONCE_LEN;
        if ciphertext.len() < header_len + 16 {
            return Err(OgunError::InvalidInput(
                "Encrypted AES-256-GCM payload is truncated".to_string(),
            ));
        }
        let salt = &ciphertext[AES_MAGIC.len()..AES_MAGIC.len() + AES_SALT_LEN];
        let nonce_bytes = &ciphertext[AES_MAGIC.len() + AES_SALT_LEN..header_len];
        let body = &ciphertext[header_len..];

        let mut key = [0u8; 32];
        pbkdf2_hmac::<Sha256>(passphrase.as_bytes(), salt, PBKDF2_ITERATIONS, &mut key);
        progress.check(1, Some(2), "Decrypting (AES-256-GCM)")?;

        let cipher = Aes256Gcm::new_from_slice(&key)
            .map_err(|e| OgunError::Processing(format!("AES key init failed: {e}")))?;
        key.zeroize();

        let plaintext = cipher
            .decrypt(Nonce::from_slice(nonce_bytes), body)
            .map_err(|_| {
                OgunError::InvalidInput(
                    "Decryption failed — wrong passphrase or corrupted ciphertext".to_string(),
                )
            })?;

        progress.check(2, Some(2), "Done")?;
        return Ok(
            BinaryOutput::new(plaintext, "application/octet-stream", "bin")
                .with_stat("algorithm", "aes256gcm")
                .with_stat("inputBytes", ciphertext.len()),
        );
    }

    // Age binary or ASCII armor
    let armor_reader = age::armor::ArmoredReader::new(ciphertext);
    let decryptor = age::Decryptor::new(armor_reader).map_err(|e| {
        OgunError::UnsupportedFormat(format!("Not a recognized Ogun AES or Age file: {e}"))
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
    fn roundtrips_aes256gcm_and_age_and_rejects_wrong_passphrase() {
        let mut p = NoopProgress;
        let msg = b"Top secret local notes inside Ogun";

        for algo in [
            EncryptionAlgorithm::Aes256Gcm,
            EncryptionAlgorithm::Age,
            EncryptionAlgorithm::AgeArmor,
        ] {
            let enc = encrypt_bytes(msg, "forge-ember-42", algo, &mut p).unwrap();
            let dec = decrypt_bytes(&enc.bytes, "forge-ember-42", &mut p).unwrap();
            assert_eq!(dec.bytes, msg);

            assert!(decrypt_bytes(&enc.bytes, "wrong-pass", &mut p).is_err());
        }
    }
}
