use ogun_common::{OgunError, Result};
use rand::Rng;
use rand::rngs::OsRng;
use serde::{Deserialize, Serialize};

const LOWERCASE: &str = "abcdefghijklmnopqrstuvwxyz";
const UPPERCASE: &str = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const DIGITS: &str = "0123456789";
const SYMBOLS: &str = "!@#$%^&*()-_=+[]{};:,.<>/?";
const AMBIGUOUS: &str = "Il1O0o|`'\"";

pub const MIN_PASSWORD_LENGTH: usize = 4;
pub const MAX_PASSWORD_LENGTH: usize = 256;
pub const MAX_PASSWORD_COUNT: usize = 1000;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PasswordOptions {
    pub length: usize,
    pub uppercase: bool,
    pub lowercase: bool,
    pub digits: bool,
    pub symbols: bool,
    #[serde(default)]
    pub exclude_ambiguous: bool,
    #[serde(default = "default_count")]
    pub count: usize,
}

fn default_count() -> usize {
    1
}

impl Default for PasswordOptions {
    fn default() -> Self {
        Self {
            length: 24,
            uppercase: true,
            lowercase: true,
            digits: true,
            symbols: true,
            exclude_ambiguous: false,
            count: 1,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PasswordStrength {
    Weak,
    Fair,
    Strong,
    VeryStrong,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PasswordResult {
    pub passwords: Vec<String>,
    pub entropy_bits: f64,
    pub charset_size: usize,
    pub strength: PasswordStrength,
}

fn filter_ambiguous(chars: &str, exclude: bool) -> Vec<char> {
    if exclude {
        chars.chars().filter(|c| !AMBIGUOUS.contains(*c)).collect()
    } else {
        chars.chars().collect()
    }
}

pub fn classify_entropy(bits: f64) -> PasswordStrength {
    if bits < 40.0 {
        PasswordStrength::Weak
    } else if bits < 60.0 {
        PasswordStrength::Fair
    } else if bits < 90.0 {
        PasswordStrength::Strong
    } else {
        PasswordStrength::VeryStrong
    }
}

/// Generate cryptographically secure random passwords guaranteeing at least one
/// character from each enabled character class when `length >= enabled_classes`.
pub fn generate_passwords(opts: &PasswordOptions) -> Result<PasswordResult> {
    if opts.length < MIN_PASSWORD_LENGTH || opts.length > MAX_PASSWORD_LENGTH {
        return Err(OgunError::InvalidInput(format!(
            "length must be between {MIN_PASSWORD_LENGTH} and {MAX_PASSWORD_LENGTH}, got {}",
            opts.length
        )));
    }
    if opts.count == 0 || opts.count > MAX_PASSWORD_COUNT {
        return Err(OgunError::InvalidInput(format!(
            "count must be between 1 and {MAX_PASSWORD_COUNT}, got {}",
            opts.count
        )));
    }

    let mut groups: Vec<Vec<char>> = Vec::new();
    if opts.lowercase {
        groups.push(filter_ambiguous(LOWERCASE, opts.exclude_ambiguous));
    }
    if opts.uppercase {
        groups.push(filter_ambiguous(UPPERCASE, opts.exclude_ambiguous));
    }
    if opts.digits {
        groups.push(filter_ambiguous(DIGITS, opts.exclude_ambiguous));
    }
    if opts.symbols {
        groups.push(filter_ambiguous(SYMBOLS, opts.exclude_ambiguous));
    }

    if groups.is_empty() {
        return Err(OgunError::InvalidInput(
            "At least one character class (lowercase, uppercase, digits, symbols) must be enabled"
                .to_string(),
        ));
    }

    let pool: Vec<char> = groups.iter().flatten().copied().collect();
    let charset_size = pool.len();
    let entropy_bits = (opts.length as f64) * (charset_size as f64).log2();
    let strength = classify_entropy(entropy_bits);

    let mut rng = OsRng;
    let mut passwords = Vec::with_capacity(opts.count);

    for _ in 0..opts.count {
        let mut chars: Vec<char> = Vec::with_capacity(opts.length);

        // Ensure every selected class appears at least once
        for group in &groups {
            if chars.len() < opts.length {
                let idx = rng.gen_range(0..group.len());
                chars.push(group[idx]);
            }
        }
        while chars.len() < opts.length {
            let idx = rng.gen_range(0..pool.len());
            chars.push(pool[idx]);
        }

        // Fisher-Yates shuffle with OsRng
        for i in (1..chars.len()).rev() {
            let j = rng.gen_range(0..=i);
            chars.swap(i, j);
        }

        passwords.push(chars.into_iter().collect());
    }

    Ok(PasswordResult {
        passwords,
        entropy_bits: (entropy_bits * 100.0).round() / 100.0,
        charset_size,
        strength,
    })
}

/// Curated compact Diceware-inspired wordlist (256 distinct, easy-to-type memorable English words).
const WORDLIST: &[&str] = &[
    "acorn", "agate", "alder", "amber", "anchor", "anvil", "apple", "apron", "arbor", "arrow",
    "aspen", "atlas", "attic", "badge", "baker", "bamboo", "banjo", "basil", "basin", "beacon",
    "beaver", "berry", "bison", "blade", "blaze", "bloom", "board", "boulder", "branch", "brass",
    "breeze", "brick", "bridge", "brook", "brush", "bucket", "cabin", "cactus", "cairn", "camel",
    "candle", "cannon", "canopy", "canyon", "cargo", "carpet", "carrot", "castle", "cedar",
    "cellar", "chalk", "charm", "cherry", "chisel", "cider", "cinder", "citron", "clamp", "cliff",
    "cloak", "clock", "cloud", "clover", "cobalt", "cocoa", "comet", "compass", "copper", "coral",
    "corner", "cotton", "cradle", "crane", "creek", "crest", "crown", "crystal", "cypress",
    "dagger", "daisy", "delta", "desert", "diamond", "dolphin", "donkey", "dragon", "drizzle",
    "drum", "eagle", "earth", "ebony", "echo", "elm", "ember", "emerald", "engine", "falcon",
    "fennel", "fern", "fiddle", "field", "fig", "finch", "fjord", "flame", "flint", "flora",
    "flute", "forest", "forge", "fossil", "fountain", "fox", "frost", "funnel", "galaxy", "garden",
    "garnet", "geyser", "ginger", "glacier", "glass", "glider", "globe", "granite", "grape",
    "gravel", "griffin", "grove", "hammer", "harbor", "harvest", "hawk", "hazel", "hearth",
    "heather", "helmet", "heron", "hickory", "hill", "hollow", "honey", "horizon", "hornet",
    "igloo", "indigo", "ink", "island", "ivory", "ivy", "jacket", "jade", "jaguar", "jasper",
    "jigsaw", "juniper", "kayak", "kelp", "kettle", "kestrel", "kiln", "kite", "knight", "lagoon",
    "lantern", "larch", "lark", "laser", "laurel", "lava", "lemon", "leopard", "lichen", "lilac",
    "linden", "linen", "lion", "lizard", "locket", "lotus", "lumber", "lynx", "magnet", "magpie",
    "mango", "maple", "marble", "market", "marsh", "meadow", "melon", "mercury", "mesa", "meteor",
    "mint", "mirror", "mist", "mitten", "mocha", "monarch", "moon", "moose", "mortar", "moss",
    "muffin", "mulberry", "mustard", "myrtle", "nebula", "nectar", "needle", "nettle", "nickel",
    "nimbus", "nutmeg", "oak", "oasis", "obsidian", "ocean", "ochre", "olive", "onyx", "opal",
    "orange", "orbit", "orchid", "oriole", "osprey", "otter", "owl", "paddle", "palace", "palm",
    "panda", "panther", "papaya", "paper", "parrot", "pebble", "pecan", "pelican", "pencil",
    "peony", "pepper", "perch", "petal", "pewter", "phoenix", "piano", "pickle", "pigeon",
    "pillar", "pine", "pirate", "plaza",
];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PassphraseOptions {
    #[serde(default = "default_word_count")]
    pub words: usize,
    #[serde(default = "default_separator")]
    pub separator: String,
    #[serde(default)]
    pub capitalize: bool,
    #[serde(default)]
    pub include_number: bool,
    #[serde(default = "default_count")]
    pub count: usize,
}

fn default_word_count() -> usize {
    6
}

fn default_separator() -> String {
    "-".to_string()
}

impl Default for PassphraseOptions {
    fn default() -> Self {
        Self {
            words: 6,
            separator: "-".to_string(),
            capitalize: false,
            include_number: false,
            count: 1,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PassphraseResult {
    pub passphrases: Vec<String>,
    pub entropy_bits: f64,
    pub wordlist_size: usize,
    pub strength: PasswordStrength,
}

pub fn generate_passphrases(opts: &PassphraseOptions) -> Result<PassphraseResult> {
    if opts.words < 2 || opts.words > 24 {
        return Err(OgunError::InvalidInput(format!(
            "words must be between 2 and 24, got {}",
            opts.words
        )));
    }
    if opts.count == 0 || opts.count > MAX_PASSWORD_COUNT {
        return Err(OgunError::InvalidInput(format!(
            "count must be between 1 and {MAX_PASSWORD_COUNT}, got {}",
            opts.count
        )));
    }
    if opts.separator.len() > 32 {
        return Err(OgunError::InvalidInput(
            "Passphrase separator must be at most 32 bytes".to_string(),
        ));
    }

    let mut rng = OsRng;
    let mut passphrases = Vec::with_capacity(opts.count);
    let wordlist_size = WORDLIST.len();
    let extra_bits = if opts.include_number {
        100.0_f64.log2()
    } else {
        0.0
    };
    let entropy_bits = (opts.words as f64) * (wordlist_size as f64).log2() + extra_bits;
    let strength = classify_entropy(entropy_bits);

    for _ in 0..opts.count {
        let mut chosen: Vec<String> = (0..opts.words)
            .map(|_| {
                let w = WORDLIST[rng.gen_range(0..wordlist_size)];
                if opts.capitalize {
                    let mut chars = w.chars();
                    match chars.next() {
                        Some(first) => first.to_ascii_uppercase().to_string() + chars.as_str(),
                        None => String::new(),
                    }
                } else {
                    w.to_string()
                }
            })
            .collect();

        if opts.include_number {
            let num = rng.gen_range(10..100);
            chosen.push(num.to_string());
        }
        passphrases.push(chosen.join(&opts.separator));
    }

    Ok(PassphraseResult {
        passphrases,
        entropy_bits: (entropy_bits * 100.0).round() / 100.0,
        wordlist_size,
        strength,
    })
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PinOptions {
    #[serde(default = "default_pin_len")]
    pub length: usize,
    #[serde(default = "default_count")]
    pub count: usize,
}

fn default_pin_len() -> usize {
    6
}

pub fn generate_pins(opts: &PinOptions) -> Result<Vec<String>> {
    if opts.length < 3 || opts.length > 32 {
        return Err(OgunError::InvalidInput(format!(
            "PIN length must be between 3 and 32, got {}",
            opts.length
        )));
    }
    if opts.count == 0 || opts.count > MAX_PASSWORD_COUNT {
        return Err(OgunError::InvalidInput(format!(
            "count must be between 1 and {MAX_PASSWORD_COUNT}, got {}",
            opts.count
        )));
    }
    let mut rng = OsRng;
    let mut pins = Vec::with_capacity(opts.count);
    for _ in 0..opts.count {
        let pin: String = (0..opts.length)
            .map(|_| char::from(b'0' + rng.gen_range(0..10)))
            .collect();
        pins.push(pin);
    }
    Ok(pins)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn generates_passwords_respecting_classes_and_entropy() {
        let opts = PasswordOptions {
            length: 24,
            uppercase: true,
            lowercase: true,
            digits: true,
            symbols: true,
            exclude_ambiguous: true,
            count: 10,
        };
        let res = generate_passwords(&opts).unwrap();
        assert_eq!(res.passwords.len(), 10);
        assert_eq!(res.strength, PasswordStrength::VeryStrong);
        assert!(res.entropy_bits > 140.0);

        for pw in &res.passwords {
            assert_eq!(pw.chars().count(), 24);
            assert!(pw.chars().any(|c| c.is_ascii_lowercase()));
            assert!(pw.chars().any(|c| c.is_ascii_uppercase()));
            assert!(pw.chars().any(|c| c.is_ascii_digit()));
            assert!(pw.chars().any(|c| SYMBOLS.contains(c)));
            assert!(!pw.chars().any(|c| AMBIGUOUS.contains(c)));
        }
    }

    #[test]
    fn rejects_empty_charset_or_bad_length() {
        let empty = PasswordOptions {
            lowercase: false,
            uppercase: false,
            digits: false,
            symbols: false,
            ..Default::default()
        };
        assert!(generate_passwords(&empty).is_err());

        let short = PasswordOptions {
            length: 2,
            ..Default::default()
        };
        assert!(generate_passwords(&short).is_err());

        let huge_sep = PassphraseOptions {
            separator: "x".repeat(64),
            ..Default::default()
        };
        assert!(generate_passphrases(&huge_sep).is_err());
    }
}
