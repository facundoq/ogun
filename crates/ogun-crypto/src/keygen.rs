use ed25519_dalek::SigningKey;
use ogun_common::{OgunError, Result};
use rand::rngs::OsRng;
use serde::{Deserialize, Serialize};
use ssh_key::{
    HashAlg, LineEnding, PrivateKey,
    private::{Ed25519Keypair, KeypairData},
};

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KeypairOptions {
    #[serde(default)]
    pub comment: String,
    #[serde(default)]
    pub passphrase: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SshKeypairResult {
    pub algorithm: String,
    pub public_key_openssh: String,
    pub private_key_openssh: String,
    pub fingerprint_sha256: String,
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
}
