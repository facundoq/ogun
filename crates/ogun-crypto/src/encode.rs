use base64::{
    Engine as _,
    engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD},
};
use ogun_common::{OgunError, Result};
use serde::{Deserialize, Serialize};

/// Supported binary-to-text encoding schemes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum EncodingFormat {
    /// Standard Base64 encoding.
    Base64,
    /// URL-safe Base64 encoding without padding.
    Base64Url,
    /// Bitcoin-style Base58 encoding.
    Base58,
    /// Lowercase hexadecimal encoding.
    Hex,
    /// Percent URL encoding.
    Url,
}

impl std::fmt::Display for EncodingFormat {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let label = match self {
            Self::Base64 => "base64",
            Self::Base64Url => "base64url",
            Self::Base58 => "base58",
            Self::Hex => "hex",
            Self::Url => "url",
        };
        f.write_str(label)
    }
}

impl std::str::FromStr for EncodingFormat {
    type Err = OgunError;

    fn from_str(s: &str) -> Result<Self> {
        match s.trim().to_ascii_lowercase().as_str() {
            "base64" | "b64" => Ok(Self::Base64),
            "base64url" | "b64url" | "base64-url" => Ok(Self::Base64Url),
            "base58" | "b58" => Ok(Self::Base58),
            "hex" | "base16" => Ok(Self::Hex),
            "url" | "percent" => Ok(Self::Url),
            other => Err(OgunError::InvalidInput(format!(
                "Unsupported encoding '{other}'. Supported: base64, base64url, base58, hex, url"
            ))),
        }
    }
}

/// Encodes raw bytes into the selected text representation.
#[must_use]
pub fn encode_bytes(bytes: &[u8], format: EncodingFormat) -> String {
    match format {
        EncodingFormat::Base64 => STANDARD.encode(bytes),
        EncodingFormat::Base64Url => URL_SAFE_NO_PAD.encode(bytes),
        EncodingFormat::Base58 => bs58::encode(bytes).into_string(),
        EncodingFormat::Hex => hex::encode(bytes),
        EncodingFormat::Url => urlencoding::encode_binary(bytes).into_owned(),
    }
}

/// Decodes a text string from the selected encoding back into raw bytes.
pub fn decode_bytes(input: &str, format: EncodingFormat) -> Result<Vec<u8>> {
    let trimmed = input.trim();
    match format {
        EncodingFormat::Base64 => {
            // Strip optional data URI prefix if pasted directly
            let raw = if let Some((_, b64)) = trimmed.split_once(";base64,") {
                b64
            } else {
                trimmed
            };
            let cleaned: String = raw.chars().filter(|c| !c.is_whitespace()).collect();
            STANDARD
                .decode(&cleaned)
                .map_err(|e| OgunError::InvalidInput(format!("Invalid Base64: {e}")))
        }
        EncodingFormat::Base64Url => {
            let cleaned: String = trimmed
                .chars()
                .filter(|c| !c.is_whitespace() && *c != '=')
                .collect();
            URL_SAFE_NO_PAD
                .decode(&cleaned)
                .map_err(|e| OgunError::InvalidInput(format!("Invalid Base64URL: {e}")))
        }
        EncodingFormat::Base58 => bs58::decode(trimmed)
            .into_vec()
            .map_err(|e| OgunError::InvalidInput(format!("Invalid Base58: {e}"))),
        EncodingFormat::Hex => {
            let cleaned: String = trimmed
                .strip_prefix("0x")
                .or_else(|| trimmed.strip_prefix("0X"))
                .unwrap_or(trimmed)
                .chars()
                .filter(|c| !c.is_whitespace())
                .collect();
            hex::decode(&cleaned).map_err(|e| OgunError::InvalidInput(format!("Invalid Hex: {e}")))
        }
        EncodingFormat::Url => Ok(urlencoding::decode_binary(trimmed.as_bytes()).into_owned()),
    }
}

fn is_safe_mime_type(mime: &str) -> bool {
    if mime.is_empty() || mime.len() > 128 {
        return false;
    }
    let Some((top, sub)) = mime.split_once('/') else {
        return false;
    };
    if top.is_empty() || sub.is_empty() || sub.contains('/') {
        return false;
    }
    let valid_part = |part: &str| {
        part.bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'+' | b'-'))
    };
    valid_part(top) && valid_part(sub)
}

/// Formats raw bytes as a Base64 `data:` URI with the given MIME type.
#[must_use]
pub fn encode_data_uri(bytes: &[u8], mime_type: &str) -> String {
    let trimmed = mime_type.trim();
    let mime = if is_safe_mime_type(trimmed) {
        trimmed
    } else {
        "application/octet-stream"
    };
    format!("data:{mime};base64,{}", STANDARD.encode(bytes))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrips_all_encodings() {
        let sample = b"ogun local encoder: 100% private & offline!";
        for fmt in [
            EncodingFormat::Base64,
            EncodingFormat::Base64Url,
            EncodingFormat::Base58,
            EncodingFormat::Hex,
            EncodingFormat::Url,
        ] {
            let enc = encode_bytes(sample, fmt);
            let dec = decode_bytes(&enc, fmt).unwrap();
            assert_eq!(dec, sample);
        }

        let uri = encode_data_uri(b"GIF89a", "image/gif");
        assert!(uri.starts_with("data:image/gif;base64,"));
        assert_eq!(
            decode_bytes(&uri, EncodingFormat::Base64).unwrap(),
            b"GIF89a"
        );

        let unsafe_uri = encode_data_uri(b"hi", "text/html;charset=utf-8,<script>");
        assert!(unsafe_uri.starts_with("data:application/octet-stream;base64,"));
    }
}
