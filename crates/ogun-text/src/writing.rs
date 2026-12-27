use deunicode::deunicode;
use ogun_common::{OgunError, Result};
use rand::{Rng, SeedableRng, rngs::StdRng};
use serde::{Deserialize, Serialize};
use unicode_normalization::UnicodeNormalization;

/// Unit of generated Lorem Ipsum placeholder output.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LoremUnit {
    /// Generate whole paragraphs.
    Paragraphs,
    /// Generate individual sentences.
    Sentences,
    /// Generate individual words.
    Words,
}

const LOREM_WORDS: &[&str] = &[
    "lorem",
    "ipsum",
    "dolor",
    "sit",
    "amet",
    "consectetur",
    "adipiscing",
    "elit",
    "sed",
    "do",
    "eiusmod",
    "tempor",
    "incididunt",
    "ut",
    "labore",
    "et",
    "dolore",
    "magna",
    "aliqua",
    "enim",
    "ad",
    "minim",
    "veniam",
    "quis",
    "nostrud",
    "exercitation",
    "ullamco",
    "laboris",
    "nisi",
    "aliquip",
    "ex",
    "ea",
    "commodo",
    "consequat",
    "duis",
    "aute",
    "irure",
    "in",
    "reprehenderit",
    "voluptate",
    "velit",
    "esse",
    "cillum",
    "fugiat",
    "nulla",
    "pariatur",
    "excepteur",
    "sint",
    "occaecat",
    "cupidatat",
    "non",
    "proident",
    "sunt",
    "culpa",
    "qui",
    "officia",
    "deserunt",
    "mollit",
    "anim",
    "id",
    "est",
    "laborum",
];

/// Generates `count` units of Lorem Ipsum placeholder text.
#[must_use]
pub fn generate_lorem(count: usize, unit: LoremUnit) -> String {
    let count = count.clamp(1, 500);
    match unit {
        LoremUnit::Words => (0..count)
            .map(|i| LOREM_WORDS[i % LOREM_WORDS.len()])
            .collect::<Vec<_>>()
            .join(" "),
        LoremUnit::Sentences => {
            let mut sentences = Vec::with_capacity(count);
            for s in 0..count {
                let len = 8 + (s * 3) % 7;
                let mut words: Vec<String> = (0..len)
                    .map(|w| LOREM_WORDS[(s * 11 + w) % LOREM_WORDS.len()].to_string())
                    .collect();
                if let Some(first) = words.first_mut() {
                    let mut chars = first.chars();
                    if let Some(c) = chars.next() {
                        *first = c.to_ascii_uppercase().to_string() + chars.as_str();
                    }
                }
                sentences.push(format!("{}.", words.join(" ")));
            }
            sentences.join(" ")
        }
        LoremUnit::Paragraphs => (0..count)
            .map(|p| generate_lorem(4 + (p % 3), LoremUnit::Sentences))
            .collect::<Vec<_>>()
            .join("\n\n"),
    }
}

const FIRST_NAMES: &[&str] = &[
    "Ada", "Alan", "Grace", "Linus", "Maya", "Nadia", "Omar", "Priya", "Sora", "Tessa", "Kofi",
    "Elena",
];
const LAST_NAMES: &[&str] = &[
    "Lovelace", "Turing", "Hopper", "Torvalds", "Okafor", "Silva", "Tanaka", "Patel", "Kowalski",
    "Reyes", "Chen", "Mbatha",
];
const CITIES: &[&str] = &[
    "Lagos",
    "Tokyo",
    "Berlin",
    "Buenos Aires",
    "Montreal",
    "Nairobi",
    "Seoul",
    "Lisbon",
    "Melbourne",
    "Zurich",
];
const DOMAINS: &[&str] = &["example.org", "ogun.dev", "local.test", "forge.io"];

/// Generates deterministic synthetic JSON user records using an optional seed.
#[must_use]
pub fn generate_fake_json(rows: usize, seed: Option<u64>) -> String {
    let rows = rows.clamp(1, 500);
    let mut rng = match seed {
        Some(s) => StdRng::seed_from_u64(s),
        None => StdRng::from_entropy(),
    };
    let records: Vec<serde_json::Value> = (1..=rows)
        .map(|id| {
            let first = FIRST_NAMES[rng.gen_range(0..FIRST_NAMES.len())];
            let last = LAST_NAMES[rng.gen_range(0..LAST_NAMES.len())];
            let domain = DOMAINS[rng.gen_range(0..DOMAINS.len())];
            let city = CITIES[rng.gen_range(0..CITIES.len())];
            let email = format!(
                "{}.{}@{}",
                first.to_lowercase(),
                last.to_lowercase(),
                domain
            );
            serde_json::json!({
                "id": id,
                "name": format!("{first} {last}"),
                "email": email,
                "city": city,
                "active": rng.gen_bool(0.8),
            })
        })
        .collect();
    serde_json::to_string_pretty(&records).unwrap_or_else(|_| "[]".to_string())
}

/// Normalizes text into a lowercase URL slug.
#[must_use]
pub fn sanitize_slug(input: &str, separator: Option<&str>) -> String {
    let base = slug::slugify(input);
    match separator {
        Some(sep) if !sep.is_empty() && sep != "-" => {
            let safe_sep: String = sep.chars().take(16).collect();
            base.replace('-', &safe_sep)
        }
        _ => base,
    }
}

/// Sanitizes text into a safe single-segment filename.
#[must_use]
pub fn sanitize_filename(input: &str) -> String {
    let ascii = deunicode(input);
    let mut out = String::with_capacity(ascii.len());
    for ch in ascii.chars() {
        if ch.is_ascii_alphanumeric() || matches!(ch, '.' | '-' | '_') {
            out.push(ch);
        } else if ch.is_whitespace() {
            out.push('_');
        }
    }
    let trimmed = out.trim_matches(|c| c == '.' || c == '_' || c == '-');
    if trimmed.is_empty() {
        "untitled".to_string()
    } else {
        trimmed.to_string()
    }
}

/// Unicode normalization or ASCII folding mode.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum NormalizationForm {
    /// Strip diacritics and transliterate to ASCII.
    #[default]
    Ascii,
    /// Canonical Composition (NFC).
    Nfc,
    /// Canonical Decomposition (NFD).
    Nfd,
    /// Compatibility Composition (NFKC).
    Nfkc,
    /// Compatibility Decomposition (NFKD).
    Nfkd,
}

/// Applies ASCII folding or the selected Unicode normalization form to `input`.
#[must_use]
pub fn strip_diacritics(input: &str, form: NormalizationForm) -> String {
    match form {
        NormalizationForm::Ascii => deunicode(input),
        NormalizationForm::Nfc => input.nfc().collect(),
        NormalizationForm::Nfd => input.nfd().collect(),
        NormalizationForm::Nfkc => input.nfkc().collect(),
        NormalizationForm::Nfkd => input.nfkd().collect(),
    }
}

/// Converts delimited tabular text into an aligned Markdown table.
pub fn csv_to_markdown_table(input: &str, delimiter: u8) -> Result<String> {
    let mut rdr = csv::ReaderBuilder::new()
        .has_headers(false)
        .delimiter(delimiter)
        .flexible(true)
        .from_reader(input.as_bytes());

    let mut rows: Vec<Vec<String>> = Vec::new();
    for rec in rdr.records() {
        let r = rec.map_err(|e| OgunError::InvalidInput(format!("CSV parse error: {e}")))?;
        rows.push(r.iter().map(|cell| cell.trim().to_string()).collect());
    }
    format_rows_as_markdown(&rows)
}

/// Re-aligns columns and separators in an existing Markdown table.
pub fn format_markdown_table(input: &str) -> Result<String> {
    let mut rows: Vec<Vec<String>> = Vec::new();
    for line in input.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let cells: Vec<String> = trimmed
            .trim_matches('|')
            .split('|')
            .map(|c| c.trim().to_string())
            .collect();
        // Skip existing separator rows like --- | :---:
        let is_sep = cells
            .iter()
            .all(|c| !c.is_empty() && c.chars().all(|ch| matches!(ch, '-' | ':' | ' ')));
        if !is_sep {
            rows.push(cells);
        }
    }
    format_rows_as_markdown(&rows)
}

fn format_rows_as_markdown(rows: &[Vec<String>]) -> Result<String> {
    if rows.is_empty() {
        return Err(OgunError::InvalidInput("Table input is empty".to_string()));
    }
    let col_count = rows.iter().map(Vec::len).max().unwrap_or(0);
    if col_count == 0 {
        return Err(OgunError::InvalidInput(
            "Table has zero columns".to_string(),
        ));
    }

    let mut widths = vec![3usize; col_count];
    for row in rows {
        for (c, cell) in row.iter().enumerate() {
            widths[c] = widths[c].max(cell.chars().count());
        }
    }

    let format_row = |row: &[String]| -> String {
        let mut line = String::from("|");
        for (c, w) in widths.iter().enumerate() {
            let val = row.get(c).map_or("", String::as_str);
            let pad = w.saturating_sub(val.chars().count());
            line.push(' ');
            line.push_str(val);
            for _ in 0..pad {
                line.push(' ');
            }
            line.push_str(" |");
        }
        line
    };

    let mut out = Vec::with_capacity(rows.len() + 1);
    out.push(format_row(&rows[0]));
    let sep = format!(
        "|{}|",
        widths
            .iter()
            .map(|w| format!(" {} ", "-".repeat(*w)))
            .collect::<Vec<_>>()
            .join("|")
    );
    out.push(sep);
    for row in rows.iter().skip(1) {
        out.push(format_row(row));
    }

    Ok(out.join("\n"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn slug_diacritics_lorem_and_markdown_table_work() {
        assert_eq!(
            sanitize_slug("Café & Crème Brûlée!", None),
            "cafe-creme-brulee"
        );
        assert_eq!(
            sanitize_filename("my report: 2026/04?.pdf"),
            "my_report_202604.pdf"
        );
        assert_eq!(
            strip_diacritics("Crème Brûlée", NormalizationForm::Ascii),
            "Creme Brulee"
        );
        assert!(generate_lorem(2, LoremUnit::Paragraphs).contains("\n\n"));

        let fake: serde_json::Value =
            serde_json::from_str(&generate_fake_json(3, Some(42))).unwrap();
        assert_eq!(fake.as_array().unwrap().len(), 3);

        let md = csv_to_markdown_table("Name,Score\nAda,100\nBob,95", b',').unwrap();
        assert!(md.contains("| Name | Score |"));
        assert!(md.contains("| Ada  | 100   |"));
    }
}
