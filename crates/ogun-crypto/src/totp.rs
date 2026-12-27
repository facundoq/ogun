//! Offline RFC 4226 HOTP, RFC 6238 TOTP, and `otpauth://` URI parsing utilities.

use hmac::{Hmac, Mac};
use ogun_common::{OgunError, Result};
use serde::{Deserialize, Serialize};
use sha1::Sha1;
use sha2::{Sha256, Sha512};
use std::fmt;
use std::str::FromStr;
use zeroize::Zeroizing;

/// HMAC digest algorithm used for HOTP and TOTP generation.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TotpAlgorithm {
    /// HMAC-SHA1 (RFC 6238 default, widest authenticator compatibility).
    #[default]
    Sha1,
    /// HMAC-SHA256.
    Sha256,
    /// HMAC-SHA512.
    Sha512,
}

impl fmt::Display for TotpAlgorithm {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Sha1 => f.write_str("sha1"),
            Self::Sha256 => f.write_str("sha256"),
            Self::Sha512 => f.write_str("sha512"),
        }
    }
}

impl FromStr for TotpAlgorithm {
    type Err = OgunError;

    fn from_str(s: &str) -> Result<Self> {
        match s.trim().to_ascii_lowercase().as_str() {
            "sha1" | "sha-1" => Ok(Self::Sha1),
            "sha256" | "sha-256" => Ok(Self::Sha256),
            "sha512" | "sha-512" => Ok(Self::Sha512),
            other => Err(OgunError::InvalidInput(format!(
                "Unsupported TOTP algorithm '{other}' (expected sha1, sha256, or sha512)"
            ))),
        }
    }
}

/// Parameters controlling RFC 6238 TOTP code generation.
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TotpOptions {
    /// Base32-encoded shared secret (spaces and hyphens ignored).
    pub secret: String,
    /// Number of decimal digits (6, 7, or 8; default 6).
    #[serde(default = "default_digits")]
    pub digits: u32,
    /// Time-step period in seconds (default 30).
    #[serde(default = "default_period")]
    pub period: u64,
    /// HMAC hash algorithm.
    #[serde(default)]
    pub algorithm: TotpAlgorithm,
    /// Optional issuer label for `otpauth://` URI export.
    #[serde(default)]
    pub issuer: Option<String>,
    /// Optional account label for `otpauth://` URI export.
    #[serde(default)]
    pub account: Option<String>,
}

const fn default_digits() -> u32 {
    6
}

const fn default_period() -> u64 {
    30
}

impl fmt::Debug for TotpOptions {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("TotpOptions")
            .field("secret", &"[REDACTED]")
            .field("digits", &self.digits)
            .field("period", &self.period)
            .field("algorithm", &self.algorithm)
            .field("issuer", &self.issuer)
            .field("account", &self.account)
            .finish()
    }
}

/// Generated TOTP code and countdown metadata.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TotpCodeResult {
    /// Zero-padded decimal one-time passcode.
    pub code: String,
    /// Time-step period in seconds.
    pub period: u64,
    /// Seconds remaining before the next rotation.
    pub remaining_seconds: u64,
    /// Active RFC 6238 step counter (`unix_seconds / period`).
    pub counter: u64,
    /// Normalized `otpauth://totp/...` URI derived from the options.
    pub uri: String,
}

/// Parsed fields from an `otpauth://totp/...` or `otpauth://hotp/...` URI.
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OtpAuthUri {
    /// URI mode: `"totp"` or `"hotp"`.
    pub kind: String,
    /// Issuer name if provided in label or query string.
    pub issuer: Option<String>,
    /// Account identifier label.
    pub account: String,
    /// Normalized uppercase Base32 secret.
    pub secret: String,
    /// HMAC hash algorithm.
    pub algorithm: TotpAlgorithm,
    /// Number of decimal digits.
    pub digits: u32,
    /// TOTP time step in seconds.
    pub period: u64,
    /// Initial HOTP counter (when `kind == "hotp"`).
    pub counter: Option<u64>,
}

impl fmt::Debug for OtpAuthUri {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("OtpAuthUri")
            .field("kind", &self.kind)
            .field("issuer", &self.issuer)
            .field("account", &self.account)
            .field("secret", &"[REDACTED]")
            .field("algorithm", &self.algorithm)
            .field("digits", &self.digits)
            .field("period", &self.period)
            .field("counter", &self.counter)
            .finish()
    }
}

/// Decodes an RFC 4648 Base32 secret string, ignoring whitespace, hyphens, and `=` padding.
fn decode_base32(input: &str) -> Result<Zeroizing<Vec<u8>>> {
    let cleaned: String = input
        .chars()
        .filter(|c| !c.is_whitespace() && *c != '-' && *c != '=')
        .map(|c| c.to_ascii_uppercase())
        .collect();
    if cleaned.is_empty() {
        return Err(OgunError::InvalidInput(
            "Base32 secret must not be empty".to_string(),
        ));
    }
    let mut out = Zeroizing::new(Vec::with_capacity((cleaned.len() * 5) / 8));
    let mut buffer: u32 = 0;
    let mut bits_left: u32 = 0;
    for ch in cleaned.chars() {
        let val = match ch {
            'A'..='Z' => (ch as u32) - ('A' as u32),
            '2'..='7' => (ch as u32) - ('2' as u32) + 26,
            other => {
                return Err(OgunError::InvalidInput(format!(
                    "Invalid Base32 character '{other}'"
                )));
            }
        };
        buffer = (buffer << 5) | val;
        bits_left += 5;
        if bits_left >= 8 {
            bits_left -= 8;
            out.push(((buffer >> bits_left) & 0xFF) as u8);
        }
    }
    if out.is_empty() {
        return Err(OgunError::InvalidInput(
            "Base32 secret decoded to 0 bytes".to_string(),
        ));
    }
    Ok(out)
}

fn compute_hmac_digest(key: &[u8], msg: &[u8], algo: TotpAlgorithm) -> Result<Zeroizing<Vec<u8>>> {
    match algo {
        TotpAlgorithm::Sha1 => {
            let mut mac = Hmac::<Sha1>::new_from_slice(key)
                .map_err(|e| OgunError::InvalidInput(format!("Invalid HMAC key: {e}")))?;
            mac.update(msg);
            Ok(Zeroizing::new(mac.finalize().into_bytes().to_vec()))
        }
        TotpAlgorithm::Sha256 => {
            let mut mac = Hmac::<Sha256>::new_from_slice(key)
                .map_err(|e| OgunError::InvalidInput(format!("Invalid HMAC key: {e}")))?;
            mac.update(msg);
            Ok(Zeroizing::new(mac.finalize().into_bytes().to_vec()))
        }
        TotpAlgorithm::Sha512 => {
            let mut mac = Hmac::<Sha512>::new_from_slice(key)
                .map_err(|e| OgunError::InvalidInput(format!("Invalid HMAC key: {e}")))?;
            mac.update(msg);
            Ok(Zeroizing::new(mac.finalize().into_bytes().to_vec()))
        }
    }
}

fn truncate_dynamic(digest: &[u8], digits: u32) -> Result<String> {
    if !(6..=8).contains(&digits) {
        return Err(OgunError::InvalidInput(format!(
            "Digits must be between 6 and 8 (got {digits})"
        )));
    }
    let last = *digest
        .last()
        .ok_or_else(|| OgunError::Processing("Empty HMAC digest".to_string()))?;
    let offset = usize::from(last & 0x0F);
    let end = offset + 4;
    let slice = digest.get(offset..end).ok_or_else(|| {
        OgunError::Processing("Digest shorter than dynamic truncation offset".to_string())
    })?;
    let b0 = u32::from(slice[0]) & 0x7F;
    let b1 = u32::from(slice[1]);
    let b2 = u32::from(slice[2]);
    let b3 = u32::from(slice[3]);
    let bin_code = (b0 << 24) | (b1 << 16) | (b2 << 8) | b3;
    let modulo = 10u32.pow(digits);
    let otp = bin_code % modulo;
    Ok(format!("{otp:0width$}", width = digits as usize))
}

/// Computes an RFC 4226 HOTP code for the given Base32 secret and counter.
pub fn generate_hotp(
    secret_base32: &str,
    counter: u64,
    digits: u32,
    algo: TotpAlgorithm,
) -> Result<String> {
    let key = decode_base32(secret_base32)?;
    let msg = counter.to_be_bytes();
    let digest = compute_hmac_digest(&key, &msg, algo)?;
    truncate_dynamic(&digest, digits)
}

/// Formats an `otpauth://totp/...` URI from TOTP options.
#[must_use]
pub fn format_otpauth_uri(opts: &TotpOptions) -> String {
    let clean_secret: String = opts
        .secret
        .chars()
        .filter(|c| !c.is_whitespace() && *c != '-')
        .map(|c| c.to_ascii_uppercase())
        .collect();
    let issuer = opts.issuer.as_deref().unwrap_or("Ogun").trim();
    let account = opts.account.as_deref().unwrap_or("user@local").trim();
    let label = if issuer.is_empty() {
        urlencoding::encode(account).into_owned()
    } else {
        format!(
            "{}:{}",
            urlencoding::encode(issuer),
            urlencoding::encode(account)
        )
    };
    let algo = opts.algorithm.to_string().to_ascii_uppercase();
    let mut uri = format!(
        "otpauth://totp/{label}?secret={clean_secret}&algorithm={algo}&digits={}&period={}",
        opts.digits, opts.period
    );
    if !issuer.is_empty() {
        uri.push_str("&issuer=");
        uri.push_str(&urlencoding::encode(issuer));
    }
    uri
}

/// Computes an RFC 6238 TOTP code at `unix_seconds` along with countdown metadata.
pub fn generate_totp(opts: &TotpOptions, unix_seconds: u64) -> Result<TotpCodeResult> {
    if opts.period == 0 || opts.period > 3600 {
        return Err(OgunError::InvalidInput(format!(
            "Period must be between 1 and 3600 seconds (got {})",
            opts.period
        )));
    }
    let counter = unix_seconds / opts.period;
    let remaining_seconds = opts.period - (unix_seconds % opts.period);
    let code = generate_hotp(&opts.secret, counter, opts.digits, opts.algorithm)?;
    let uri = format_otpauth_uri(opts);
    Ok(TotpCodeResult {
        code,
        period: opts.period,
        remaining_seconds,
        counter,
        uri,
    })
}

/// Parses an `otpauth://totp/...` or `otpauth://hotp/...` URI into structured fields.
pub fn parse_otpauth_uri(uri: &str) -> Result<OtpAuthUri> {
    let trimmed = uri.trim();
    let rest = trimmed
        .strip_prefix("otpauth://")
        .ok_or_else(|| OgunError::InvalidInput("URI must start with otpauth://".to_string()))?;
    let (kind_raw, after_kind) = rest
        .split_once('/')
        .ok_or_else(|| OgunError::InvalidInput("Missing otpauth label path".to_string()))?;
    let kind = kind_raw.to_ascii_lowercase();
    if kind != "totp" && kind != "hotp" {
        return Err(OgunError::InvalidInput(format!(
            "Unsupported otpauth type '{kind}' (expected totp or hotp)"
        )));
    }
    let (label_enc, query) = after_kind
        .split_once('?')
        .ok_or_else(|| OgunError::InvalidInput("Missing otpauth query parameters".to_string()))?;
    let label = urlencoding::decode(label_enc)
        .map_err(|e| OgunError::InvalidInput(format!("Invalid label encoding: {e}")))?
        .into_owned();
    let (label_issuer, account) = match label.split_once(':') {
        Some((iss, acc)) => (Some(iss.trim().to_string()), acc.trim().to_string()),
        None => (None, label.trim().to_string()),
    };

    let mut secret: Option<String> = None;
    let mut query_issuer: Option<String> = None;
    let mut algorithm = TotpAlgorithm::Sha1;
    let mut digits = 6u32;
    let mut period = 30u64;
    let mut counter: Option<u64> = None;

    for pair in query.split('&') {
        if pair.is_empty() {
            continue;
        }
        let Some((k, v)) = pair.split_once('=') else {
            continue;
        };
        let key = k.to_ascii_lowercase();
        let val = urlencoding::decode(v)
            .map_err(|e| OgunError::InvalidInput(format!("Invalid query value for '{key}': {e}")))?
            .into_owned();
        match key.as_str() {
            "secret" => {
                let normalized: String = val
                    .chars()
                    .filter(|c| !c.is_whitespace() && *c != '-')
                    .map(|c| c.to_ascii_uppercase())
                    .collect();
                secret = Some(normalized);
            }
            "issuer" => query_issuer = Some(val),
            "algorithm" => algorithm = TotpAlgorithm::from_str(&val)?,
            "digits" => {
                digits = val.parse::<u32>().map_err(|_| {
                    OgunError::InvalidInput(format!("Invalid digits value '{val}'"))
                })?;
            }
            "period" => {
                period = val.parse::<u64>().map_err(|_| {
                    OgunError::InvalidInput(format!("Invalid period value '{val}'"))
                })?;
            }
            "counter" => {
                counter = Some(val.parse::<u64>().map_err(|_| {
                    OgunError::InvalidInput(format!("Invalid counter value '{val}'"))
                })?);
            }
            _ => {}
        }
    }

    let secret_val = secret.filter(|s| !s.is_empty()).ok_or_else(|| {
        OgunError::InvalidInput("Missing required 'secret' parameter".to_string())
    })?;
    // Validate Base32 immediately.
    let _ = decode_base32(&secret_val)?;
    if !(6..=8).contains(&digits) {
        return Err(OgunError::InvalidInput(format!(
            "Digits must be between 6 and 8 (got {digits})"
        )));
    }
    if period == 0 || period > 3600 {
        return Err(OgunError::InvalidInput(format!(
            "Period must be between 1 and 3600 seconds (got {period})"
        )));
    }

    Ok(OtpAuthUri {
        kind,
        issuer: query_issuer.or(label_issuer),
        account,
        secret: secret_val,
        algorithm,
        digits,
        period,
        counter,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_rfc6238_test_vectors() {
        // RFC 6238 Appendix B ASCII secrets encoded in Base32.
        let sha1_secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"; // "12345678901234567890"
        let sha256_secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZA"; // 32 bytes
        let sha512_secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNA"; // 64 bytes

        let res1 = generate_totp(
            &TotpOptions {
                secret: sha1_secret.to_string(),
                digits: 8,
                period: 30,
                algorithm: TotpAlgorithm::Sha1,
                issuer: Some("Ogun".to_string()),
                account: Some("alice".to_string()),
            },
            59,
        )
        .unwrap();
        assert_eq!(res1.code, "94287082");

        let res256 = generate_totp(
            &TotpOptions {
                secret: sha256_secret.to_string(),
                digits: 8,
                period: 30,
                algorithm: TotpAlgorithm::Sha256,
                issuer: None,
                account: None,
            },
            59,
        )
        .unwrap();
        assert_eq!(res256.code, "46119246");

        let res512 = generate_totp(
            &TotpOptions {
                secret: sha512_secret.to_string(),
                digits: 8,
                period: 30,
                algorithm: TotpAlgorithm::Sha512,
                issuer: None,
                account: None,
            },
            59,
        )
        .unwrap();
        assert_eq!(res512.code, "90693936");
    }

    #[test]
    fn redacts_secret_in_debug_and_parses_otpauth_uri() {
        let secret = "JBSWY3DPEHPK3PXP";
        let opts = TotpOptions {
            secret: secret.to_string(),
            digits: 6,
            period: 30,
            algorithm: TotpAlgorithm::Sha1,
            issuer: Some("Acme".to_string()),
            account: Some("dev@example.com".to_string()),
        };
        assert!(!format!("{opts:?}").contains(secret));
        let uri = format_otpauth_uri(&opts);
        let parsed = parse_otpauth_uri(&uri).unwrap();
        assert_eq!(parsed.secret, secret);
        assert_eq!(parsed.issuer.as_deref(), Some("Acme"));
        assert_eq!(parsed.account, "dev@example.com");
        assert!(!format!("{parsed:?}").contains(secret));
    }
}
