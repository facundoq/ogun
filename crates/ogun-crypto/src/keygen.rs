//! Offline Ed25519 OpenSSH keypair generation.

use ed25519_dalek::SigningKey;
use ogun_common::{OgunError, Result};
use rand::rngs::OsRng;
use serde::{Deserialize, Serialize};
use ssh_key::{
    HashAlg, LineEnding, PrivateKey,
    private::{Ed25519Keypair, KeypairData},
};
use std::fmt;

/// Options for generating an OpenSSH Ed25519 keypair.
#[derive(Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KeypairOptions {
    /// Key comment appended to the OpenSSH public key line.
    #[serde(default)]
    pub comment: String,
    /// Optional passphrase used to encrypt the private key.
    #[serde(default)]
    pub passphrase: Option<String>,
}

impl fmt::Debug for KeypairOptions {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("KeypairOptions")
            .field("comment", &self.comment)
            .field(
                "passphrase",
                &self.passphrase.as_ref().map(|_| "[REDACTED]"),
            )
            .finish()
    }
}

/// Generated OpenSSH Ed25519 keypair and fingerprint.
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SshKeypairResult {
    /// Key algorithm identifier (`"ssh-ed25519"`).
    pub algorithm: String,
    /// OpenSSH single-line public key.
    pub public_key_openssh: String,
    /// OpenSSH armored private key (redacted in `Debug` output).
    pub private_key_openssh: String,
    /// SHA-256 fingerprint string for the public key.
    pub fingerprint_sha256: String,
}

impl fmt::Debug for SshKeypairResult {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("SshKeypairResult")
            .field("algorithm", &self.algorithm)
            .field("public_key_openssh", &self.public_key_openssh)
            .field("private_key_openssh", &"[REDACTED]")
            .field("fingerprint_sha256", &self.fingerprint_sha256)
            .finish()
    }
}

/// Generate a local Ed25519 OpenSSH keypair completely offline.
pub fn generate_ssh_keypair(opts: &KeypairOptions) -> Result<SshKeypairResult> {
    let signing = SigningKey::generate(&mut OsRng);
    let keypair = Ed25519Keypair::from(signing);
    let mut private_key = PrivateKey::new(KeypairData::Ed25519(keypair), opts.comment.as_str())
        .map_err(|e| OgunError::Processing(format!("Failed to construct SSH key: {e}")))?;

    if let Some(pass) = &opts.passphrase
        && !pass.is_empty()
    {
        private_key = private_key
            .encrypt(&mut OsRng, pass)
            .map_err(|e| OgunError::Processing(format!("Failed to encrypt SSH key: {e}")))?;
    }

    let public_key_openssh = private_key
        .public_key()
        .to_openssh()
        .map_err(|e| OgunError::Processing(format!("Failed to format public key: {e}")))?;

    let private_key_openssh = private_key
        .to_openssh(LineEnding::LF)
        .map_err(|e| OgunError::Processing(format!("Failed to format private key: {e}")))?
        .to_string();

    let fingerprint_sha256 = private_key
        .public_key()
        .fingerprint(HashAlg::Sha256)
        .to_string();

    Ok(SshKeypairResult {
        algorithm: "ssh-ed25519".to_string(),
        public_key_openssh,
        private_key_openssh,
        fingerprint_sha256,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn generates_valid_ed25519_openssh_keypair() {
        let kp = generate_ssh_keypair(&KeypairOptions {
            comment: "user@ogun.local".to_string(),
            passphrase: None,
        })
        .unwrap();

        assert!(kp.public_key_openssh.starts_with("ssh-ed25519 "));
        assert!(kp.public_key_openssh.ends_with("user@ogun.local"));
        assert!(kp.private_key_openssh.contains("BEGIN OPENSSH PRIVATE KEY"));
        assert!(kp.fingerprint_sha256.starts_with("SHA256:"));

        let parsed = PrivateKey::from_openssh(&kp.private_key_openssh).unwrap();
        assert_eq!(
            parsed.public_key().to_openssh().unwrap(),
            kp.public_key_openssh
        );
    }

    #[test]
    fn debug_output_redacts_secrets() {
        let opts = KeypairOptions {
            comment: "audit@ogun.local".to_string(),
            passphrase: Some("super-secret-passphrase".to_string()),
        };
        let opts_dbg = format!("{opts:?}");
        assert!(!opts_dbg.contains("super-secret-passphrase"));
        assert!(opts_dbg.contains("[REDACTED]"));

        let kp = generate_ssh_keypair(&opts).unwrap();
        let kp_dbg = format!("{kp:?}");
        assert!(!kp_dbg.contains("BEGIN OPENSSH PRIVATE KEY"));
        assert!(kp_dbg.contains("[REDACTED]"));
    }
}
