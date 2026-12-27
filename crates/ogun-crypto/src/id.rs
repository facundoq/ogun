use ogun_common::{OgunError, Result};
use rand::{Rng, RngCore, rngs::OsRng};
use serde::{Deserialize, Serialize};
use ulid::Ulid;
use uuid::Uuid;

/// Maximum number of identifiers generated in a single batch call.
pub const MAX_ID_COUNT: usize = 10_000;
/// Default URL-safe alphabet used for NanoID generation.
pub const DEFAULT_NANOID_ALPHABET: &str =
    "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz-";

/// Supported unique identifier formats.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum IdFormat {
    /// Random UUID version 4.
    UuidV4,
    /// Time-ordered UUID version 7.
    UuidV7,
    /// Universally Unique Lexicographically Sortable Identifier.
    Ulid,
    /// Customizable compact NanoID string.
    NanoId,
}

/// Options controlling batch identifier generation.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IdOptions {
    /// Identifier format to generate.
    pub format: IdFormat,
    /// Number of items to generate.
    pub count: usize,
    /// Include uppercase ASCII letters.
    #[serde(default)]
    pub uppercase: bool,
    /// NanoID length (default 21).
    #[serde(default)]
    pub length: Option<usize>,
    /// Custom alphabet for NanoID.
    #[serde(default)]
    pub alphabet: Option<String>,
}

impl Default for IdOptions {
    fn default() -> Self {
        Self {
            format: IdFormat::UuidV4,
            count: 1,
            uppercase: false,
            length: None,
            alphabet: None,
        }
    }
}

fn now_unix_ms() -> u64 {
    #[cfg(target_arch = "wasm32")]
    {
        js_sys::Date::now() as u64
    }
    #[cfg(not(target_arch = "wasm32"))]
    {
        use std::time::{SystemTime, UNIX_EPOCH};
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |d| d.as_millis() as u64)
    }
}

fn random_u128_80bit() -> u128 {
    let mut bytes = [0u8; 16];
    OsRng.fill_bytes(&mut bytes);
    u128::from_be_bytes(bytes) & ((1u128 << 80) - 1)
}

/// Bulk-generate cryptographically random UUID v4, UUID v7, or sortable ULIDs.
pub fn generate_ids(opts: &IdOptions) -> Result<Vec<String>> {
    if opts.count == 0 || opts.count > MAX_ID_COUNT {
        return Err(OgunError::InvalidInput(format!(
            "count must be between 1 and {MAX_ID_COUNT}, got {}",
            opts.count
        )));
    }

    let mut out = Vec::with_capacity(opts.count);
    match opts.format {
        IdFormat::UuidV4 => {
            for _ in 0..opts.count {
                let s = Uuid::new_v4().to_string();
                out.push(if opts.uppercase {
                    s.to_ascii_uppercase()
                } else {
                    s
                });
            }
        }
        IdFormat::UuidV7 => {
            for _ in 0..opts.count {
                let s = Uuid::now_v7().to_string();
                out.push(if opts.uppercase {
                    s.to_ascii_uppercase()
                } else {
                    s
                });
            }
        }
        IdFormat::Ulid => {
            let mut last_ts = now_unix_ms();
            let mut last_rand = random_u128_80bit();
            for i in 0..opts.count {
                let ts = now_unix_ms();
                if i > 0 {
                    if ts > last_ts {
                        last_ts = ts;
                        last_rand = random_u128_80bit();
                    } else {
                        last_rand = last_rand.wrapping_add(1) & ((1u128 << 80) - 1);
                    }
                }
                let s = Ulid::from_parts(last_ts, last_rand).to_string();
                out.push(if opts.uppercase {
                    s
                } else {
                    s.to_ascii_lowercase()
                });
            }
        }
        IdFormat::NanoId => {
            let len = opts.length.unwrap_or(21);
            if len == 0 || len > 256 {
                return Err(OgunError::InvalidInput(format!(
                    "NanoID length must be between 1 and 256, got {len}"
                )));
            }
            let alpha_str = opts
                .alphabet
                .as_deref()
                .filter(|s| !s.is_empty())
                .unwrap_or(DEFAULT_NANOID_ALPHABET);
            let chars: Vec<char> = alpha_str.chars().collect();
            if chars.len() < 2 {
                return Err(OgunError::InvalidInput(
                    "NanoID alphabet must contain at least 2 characters".to_string(),
                ));
            }
            let mut rng = OsRng;
            for _ in 0..opts.count {
                let id: String = (0..len)
                    .map(|_| chars[rng.gen_range(0..chars.len())])
                    .collect();
                out.push(if opts.uppercase {
                    id.to_ascii_uppercase()
                } else {
                    id
                });
            }
        }
    }

    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn generates_valid_uuid_v4_v7_and_ulid() {
        let v4 = generate_ids(&IdOptions {
            format: IdFormat::UuidV4,
            count: 20,
            uppercase: false,
            ..Default::default()
        })
        .unwrap();
        assert_eq!(v4.len(), 20);
        let unique: HashSet<_> = v4.iter().collect();
        assert_eq!(unique.len(), 20);
        for id in &v4 {
            let parsed = Uuid::parse_str(id).unwrap();
            assert_eq!(parsed.get_version_num(), 4);
        }

        let v7 = generate_ids(&IdOptions {
            format: IdFormat::UuidV7,
            count: 5,
            uppercase: true,
            ..Default::default()
        })
        .unwrap();
        for id in &v7 {
            assert_eq!(id, &id.to_ascii_uppercase());
            let parsed = Uuid::parse_str(id).unwrap();
            assert_eq!(parsed.get_version_num(), 7);
        }

        let ulids = generate_ids(&IdOptions {
            format: IdFormat::Ulid,
            count: 10,
            uppercase: true,
            ..Default::default()
        })
        .unwrap();
        assert_eq!(ulids.len(), 10);
        for id in &ulids {
            assert_eq!(id.len(), 26);
            assert!(Ulid::from_string(id).is_ok());
        }
        // Monotonic within batch
        for pair in ulids.windows(2) {
            assert!(pair[0] <= pair[1]);
        }

        let nanos = generate_ids(&IdOptions {
            format: IdFormat::NanoId,
            count: 5,
            uppercase: false,
            length: Some(12),
            alphabet: Some("abcdef0123456789".to_string()),
        })
        .unwrap();
        assert_eq!(nanos.len(), 5);
        assert!(nanos.iter().all(|s| s.len() == 12));
    }

    #[test]
    fn rejects_invalid_count() {
        assert!(
            generate_ids(&IdOptions {
                format: IdFormat::UuidV4,
                count: 0,
                ..Default::default()
            })
            .is_err()
        );
        assert!(
            generate_ids(&IdOptions {
                format: IdFormat::UuidV4,
                count: MAX_ID_COUNT + 1,
                ..Default::default()
            })
            .is_err()
        );
    }
}
