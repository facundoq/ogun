use base64::{Engine as _, engine::general_purpose::URL_SAFE_NO_PAD};
use hmac::{Hmac, Mac};
use ogun_common::{OgunError, Result};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Sha256, Sha384, Sha512};

/// Decoded JWT header, payload claims, signature segment, and expiration metadata.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JwtDecodeResult {
    /// Decoded JWT JSON header object.
    pub header: Value,
    /// Decoded JWT JSON claims payload.
    pub payload: Value,
    /// Raw Base64URL-encoded signature segment.
    pub signature_b64: String,
    /// Declared JWT `alg` header claim.
    pub algorithm: Option<String>,
    /// JWT `iat` Unix timestamp if present.
    pub issued_at: Option<i64>,
    /// JWT `nbf` Unix timestamp if present.
    pub not_before: Option<i64>,
    /// JWT `exp` Unix timestamp if present.
    pub expires_at: Option<i64>,
    /// Whether `exp` is in the past relative to the check timestamp.
    pub is_expired: Option<bool>,
    /// Seconds until expiration (negative if already expired).
    pub expires_in_seconds: Option<i64>,
}

/// Result of HMAC signature verification on a JWT token.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JwtVerifyResult {
    /// Whether the signature verification succeeded.
    pub valid: bool,
    /// Algorithm identifier used for verification.
    pub algorithm: String,
    /// Human-readable verification or diagnostic message.
    pub message: String,
}

fn now_unix_secs() -> i64 {
    #[cfg(target_arch = "wasm32")]
    {
        (js_sys::Date::now() / 1000.0) as i64
    }
    #[cfg(not(target_arch = "wasm32"))]
    {
        use std::time::{SystemTime, UNIX_EPOCH};
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |d| d.as_secs() as i64)
    }
}

fn split_jwt(token: &str) -> Result<(&str, &str, &str)> {
    let trimmed = token.trim().strip_prefix("Bearer ").unwrap_or(token.trim());
    let parts: Vec<&str> = trimmed.split('.').collect();
    if parts.len() != 3 {
        return Err(OgunError::InvalidInput(format!(
            "JWT must have exactly 3 dot-separated segments, found {}",
            parts.len()
        )));
    }
    Ok((parts[0], parts[1], parts[2]))
}

/// Decodes a JWT without verifying its signature, optionally using `now_override` for expiry checks.
pub fn decode_jwt(token: &str, now_override: Option<i64>) -> Result<JwtDecodeResult> {
    let (h_b64, p_b64, sig_b64) = split_jwt(token)?;

    let h_bytes = URL_SAFE_NO_PAD
        .decode(h_b64)
        .map_err(|e| OgunError::InvalidInput(format!("Invalid JWT header base64url: {e}")))?;
    let p_bytes = URL_SAFE_NO_PAD
        .decode(p_b64)
        .map_err(|e| OgunError::InvalidInput(format!("Invalid JWT payload base64url: {e}")))?;

    let header: Value = serde_json::from_slice(&h_bytes)
        .map_err(|e| OgunError::InvalidInput(format!("Invalid JWT header JSON: {e}")))?;
    let payload: Value = serde_json::from_slice(&p_bytes)
        .map_err(|e| OgunError::InvalidInput(format!("Invalid JWT payload JSON: {e}")))?;

    let algorithm = header
        .get("alg")
        .and_then(Value::as_str)
        .map(ToString::to_string);
    let issued_at = payload.get("iat").and_then(Value::as_i64);
    let not_before = payload.get("nbf").and_then(Value::as_i64);
    let expires_at = payload.get("exp").and_then(Value::as_i64);

    let now = now_override.unwrap_or_else(now_unix_secs);
    let (is_expired, expires_in_seconds) = match expires_at {
        Some(exp) => (Some(now >= exp), Some(exp - now)),
        None => (None, None),
    };

    Ok(JwtDecodeResult {
        header,
        payload,
        signature_b64: sig_b64.to_string(),
        algorithm,
        issued_at,
        not_before,
        expires_at,
        is_expired,
        expires_in_seconds,
    })
}

/// Verify an HS256, HS384, or HS512 JWT signature offline using a shared secret.
pub fn verify_jwt_hmac(token: &str, secret: &[u8]) -> Result<JwtVerifyResult> {
    let (h_b64, p_b64, sig_b64) = split_jwt(token)?;
    let decoded = decode_jwt(token, None)?;
    let alg = decoded
        .algorithm
        .unwrap_or_else(|| "unknown".to_string())
        .to_ascii_uppercase();

    let sig_bytes = URL_SAFE_NO_PAD
        .decode(sig_b64)
        .map_err(|e| OgunError::InvalidInput(format!("Invalid JWT signature encoding: {e}")))?;
    let signing_input = format!("{h_b64}.{p_b64}");

    let valid = match alg.as_str() {
        "HS256" => {
            let mut mac = Hmac::<Sha256>::new_from_slice(secret)
                .map_err(|e| OgunError::Processing(e.to_string()))?;
            mac.update(signing_input.as_bytes());
            mac.verify_slice(&sig_bytes).is_ok()
        }
        "HS384" => {
            let mut mac = Hmac::<Sha384>::new_from_slice(secret)
                .map_err(|e| OgunError::Processing(e.to_string()))?;
            mac.update(signing_input.as_bytes());
            mac.verify_slice(&sig_bytes).is_ok()
        }
        "HS512" => {
            let mut mac = Hmac::<Sha512>::new_from_slice(secret)
                .map_err(|e| OgunError::Processing(e.to_string()))?;
            mac.update(signing_input.as_bytes());
            mac.verify_slice(&sig_bytes).is_ok()
        }
        other => {
            return Err(OgunError::UnsupportedFormat(format!(
                "HMAC verification supports HS256, HS384, HS512 (token alg is '{other}')"
            )));
        }
    };

    Ok(JwtVerifyResult {
        valid,
        algorithm: alg,
        message: if valid {
            "Signature verified".to_string()
        } else {
            "Invalid signature for provided secret".to_string()
        },
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_and_verifies_hs256_jwt() {
        // Standard jwt.io test token (secret: "your-256-bit-secret")
        let token = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyLCJleHAiOjE5MDAwMDAwMDB9.5j1oF6y8F2M5eC0dN3l6O4q7v6U2J8o7gX3s3K7l1aQ";
        let dec = decode_jwt(token, Some(1_700_000_000)).unwrap();
        assert_eq!(dec.algorithm.as_deref(), Some("HS256"));
        assert_eq!(dec.payload["name"], "John Doe");
        assert_eq!(dec.is_expired, Some(false));
        assert_eq!(dec.expires_in_seconds, Some(200_000_000));

        // Craft a freshly signed HS256 token and verify it
        let h = URL_SAFE_NO_PAD.encode(br#"{"alg":"HS256","typ":"JWT"}"#);
        let p = URL_SAFE_NO_PAD.encode(br#"{"sub":"ogun","exp":2000000000}"#);
        let input = format!("{h}.{p}");
        let mut mac = Hmac::<Sha256>::new_from_slice(b"supersecret").unwrap();
        mac.update(input.as_bytes());
        let sig = URL_SAFE_NO_PAD.encode(mac.finalize().into_bytes());
        let signed = format!("{input}.{sig}");

        assert!(verify_jwt_hmac(&signed, b"supersecret").unwrap().valid);
        assert!(!verify_jwt_hmac(&signed, b"wrongsecret").unwrap().valid);
    }
}
