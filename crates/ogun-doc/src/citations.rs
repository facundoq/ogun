use biblatex::{Bibliography, ChunksExt, Entry, EntryType, RawBibliography};
use ogun_common::{OgunError, Result};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::{BTreeMap, HashSet};

/// Supported bibliographic citation formats.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CitationFormat {
    /// BibTeX bibliography format.
    Bibtex,
    /// Research Information Systems citation format.
    Ris,
    /// Citation Style Language JSON format.
    CslJson,
}

impl std::fmt::Display for CitationFormat {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let label = match self {
            Self::Bibtex => "bibtex",
            Self::Ris => "ris",
            Self::CslJson => "csljson",
        };
        f.write_str(label)
    }
}

impl std::str::FromStr for CitationFormat {
    type Err = OgunError;

    fn from_str(s: &str) -> Result<Self> {
        match s.trim().to_ascii_lowercase().as_str() {
            "bibtex" | "bib" => Ok(Self::Bibtex),
            "ris" => Ok(Self::Ris),
            "csl" | "csljson" | "csl-json" | "json" => Ok(Self::CslJson),
            other => Err(OgunError::InvalidInput(format!(
                "Unsupported citation format '{other}'. Supported: bibtex, ris, csljson"
            ))),
        }
    }
}

/// Single validation warning or error detected while cleaning BibTeX input.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BibValidationIssue {
    /// BibTeX citation entry key.
    pub key: String,
    /// Issue severity level (`warning` or `error`).
    pub severity: String,
    /// Human-readable verification or diagnostic message.
    pub message: String,
}

/// Normalized BibTeX output, counts, and validation diagnostics.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BibtexCleanResult {
    /// Human-readable formatted output.
    pub formatted: String,
    /// Total number of parsed entries.
    pub entry_count: usize,
    /// Number of duplicate entries removed.
    pub duplicates_removed: usize,
    /// Validation findings emitted during cleanup.
    pub issues: Vec<BibValidationIssue>,
}

#[derive(Debug, Clone, Default)]
struct CanonicalRef {
    id: String,
    kind: String,
    title: String,
    authors: Vec<String>,
    year: String,
    journal: String,
    booktitle: String,
    publisher: String,
    volume: String,
    pages: String,
    doi: String,
    url: String,
}

fn entry_field(entry: &Entry, key: &str) -> String {
    entry
        .fields
        .get(key)
        .map(|chunks| chunks.format_verbatim())
        .unwrap_or_default()
        .trim()
        .to_string()
}

fn required_fields(ty: &EntryType) -> &'static [&'static str] {
    match ty {
        EntryType::Article => &["author", "title", "journal", "year"],
        EntryType::Book => &["title", "publisher", "year"],
        EntryType::InProceedings => &["author", "title", "booktitle", "year"],
        _ => &["title"],
    }
}

/// Deduplicate, sort by citation key, validate required fields, and format a BibTeX bibliography.
pub fn clean_bibtex(input: &str, sort: bool, deduplicate: bool) -> Result<BibtexCleanResult> {
    let mut raw = RawBibliography::parse(input)
        .map_err(|e| OgunError::InvalidInput(format!("BibTeX parse error: {e}")))?;

    let mut seen = HashSet::new();
    let mut duplicates_removed = 0usize;
    let mut issues = Vec::new();

    if deduplicate {
        raw.entries.retain(|raw_entry| {
            let key_str = raw_entry.v.key.v.to_string();
            let key_lower = key_str.to_ascii_lowercase();
            if seen.insert(key_lower) {
                true
            } else {
                duplicates_removed += 1;
                issues.push(BibValidationIssue {
                    key: key_str,
                    severity: "warning".to_string(),
                    message: "Duplicate citation key removed".to_string(),
                });
                false
            }
        });
    }

    let bib = Bibliography::from_raw(raw)
        .map_err(|e| OgunError::InvalidInput(format!("BibTeX validation error: {e}")))?;

    let mut entries: Vec<Entry> = Vec::new();
    for entry in bib.into_iter() {
        for req in required_fields(&entry.entry_type) {
            let has_field = entry.fields.contains_key(*req)
                || (*req == "year" && entry.fields.contains_key("date"))
                || (*req == "journal" && entry.fields.contains_key("journaltitle"));
            if !has_field {
                issues.push(BibValidationIssue {
                    key: entry.key.clone(),
                    severity: "warning".to_string(),
                    message: format!(
                        "Missing recommended field '{req}' for @{:?}",
                        entry.entry_type
                    ),
                });
            }
        }
        entries.push(entry);
    }

    if sort {
        entries.sort_by_key(|a| a.key.to_ascii_lowercase());
    }

    let formatted = entries
        .iter()
        .map(Entry::to_bibtex_string)
        .collect::<std::result::Result<Vec<_>, _>>()
        .map_err(|e| OgunError::Processing(format!("BibTeX format error: {e:?}")))?
        .join("\n\n");

    Ok(BibtexCleanResult {
        formatted,
        entry_count: entries.len(),
        duplicates_removed,
        issues,
    })
}

fn parse_bibtex_refs(input: &str) -> Result<Vec<CanonicalRef>> {
    let cleaned = clean_bibtex(input, false, true)?;
    let bib = Bibliography::parse(&cleaned.formatted)
        .map_err(|e| OgunError::InvalidInput(format!("BibTeX parse error: {e}")))?;
    let mut out = Vec::new();
    for entry in bib.into_iter() {
        let authors_raw = entry_field(&entry, "author");
        let authors = if authors_raw.is_empty() {
            Vec::new()
        } else {
            authors_raw
                .split(" and ")
                .map(|a| a.trim().to_string())
                .filter(|a| !a.is_empty())
                .collect()
        };
        let year = {
            let y = entry_field(&entry, "year");
            if y.is_empty() {
                entry_field(&entry, "date")
            } else {
                y
            }
        };
        let journal = {
            let j = entry_field(&entry, "journal");
            if j.is_empty() {
                entry_field(&entry, "journaltitle")
            } else {
                j
            }
        };
        out.push(CanonicalRef {
            id: entry.key.clone(),
            kind: entry.entry_type.to_string().to_ascii_lowercase(),
            title: entry_field(&entry, "title"),
            authors,
            year,
            journal,
            booktitle: entry_field(&entry, "booktitle"),
            publisher: entry_field(&entry, "publisher"),
            volume: entry_field(&entry, "volume"),
            pages: entry_field(&entry, "pages"),
            doi: entry_field(&entry, "doi"),
            url: entry_field(&entry, "url"),
        });
    }
    Ok(out)
}

fn parse_ris_refs(input: &str) -> Vec<CanonicalRef> {
    let mut refs = Vec::new();
    let mut cur = CanonicalRef::default();
    let mut active = false;

    for line in input.lines() {
        let trimmed = line.trim();
        if trimmed.len() >= 6
            && trimmed.is_char_boundary(2)
            && trimmed.is_char_boundary(6)
            && &trimmed[2..6] == "  - "
        {
            let tag = &trimmed[0..2];
            let val = trimmed[6..].trim().to_string();
            match tag {
                "TY" => {
                    active = true;
                    cur = CanonicalRef {
                        kind: match val.as_str() {
                            "JOUR" => "article".to_string(),
                            "BOOK" => "book".to_string(),
                            "CONF" | "CPAPER" => "inproceedings".to_string(),
                            _ => "misc".to_string(),
                        },
                        ..Default::default()
                    };
                }
                "ID" => cur.id = val,
                "TI" | "T1" => cur.title = val,
                "AU" | "A1" => cur.authors.push(val),
                "PY" | "Y1" => cur.year = val.chars().take(4).collect(),
                "JO" | "JF" | "T2" => cur.journal = val,
                "PB" => cur.publisher = val,
                "VL" => cur.volume = val,
                "SP" => cur.pages = val,
                "EP" if !cur.pages.is_empty() => {
                    cur.pages = format!("{}--{}", cur.pages, val);
                }
                "DO" => cur.doi = val,
                "UR" => cur.url = val,
                "ER" if active => {
                    if cur.id.is_empty() {
                        cur.id = format!("ref{}", refs.len() + 1);
                    }
                    refs.push(cur);
                    cur = CanonicalRef::default();
                    active = false;
                }
                _ => {}
            }
        }
    }
    if active {
        if cur.id.is_empty() {
            cur.id = format!("ref{}", refs.len() + 1);
        }
        refs.push(cur);
    }
    refs
}

fn parse_csl_refs(input: &str) -> Result<Vec<CanonicalRef>> {
    let val: Value = serde_json::from_str(input)
        .map_err(|e| OgunError::InvalidInput(format!("Invalid CSL-JSON: {e}")))?;
    let arr = match val {
        Value::Array(a) => a,
        Value::Object(_) => vec![val],
        _ => {
            return Err(OgunError::InvalidInput(
                "CSL-JSON must be array or object".to_string(),
            ));
        }
    };
    let mut out = Vec::new();
    for (idx, item) in arr.into_iter().enumerate() {
        let authors = item
            .get("author")
            .and_then(Value::as_array)
            .map(|a| {
                a.iter()
                    .filter_map(|p| {
                        let fam = p.get("family").and_then(Value::as_str).unwrap_or("");
                        let giv = p.get("given").and_then(Value::as_str).unwrap_or("");
                        let full = format!("{giv} {fam}").trim().to_string();
                        if full.is_empty() {
                            p.get("literal")
                                .and_then(Value::as_str)
                                .map(ToString::to_string)
                        } else {
                            Some(full)
                        }
                    })
                    .collect()
            })
            .unwrap_or_default();

        let year = item
            .pointer("/issued/date-parts/0/0")
            .map(|v| v.to_string().trim_matches('"').to_string())
            .unwrap_or_default();

        out.push(CanonicalRef {
            id: item
                .get("id")
                .and_then(Value::as_str)
                .map_or_else(|| format!("ref{}", idx + 1), ToString::to_string),
            kind: match item.get("type").and_then(Value::as_str).unwrap_or("misc") {
                "article-journal" => "article".to_string(),
                "book" => "book".to_string(),
                "paper-conference" => "inproceedings".to_string(),
                _ => "misc".to_string(),
            },
            title: item
                .get("title")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string(),
            authors,
            year,
            journal: item
                .get("container-title")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string(),
            booktitle: String::new(),
            publisher: item
                .get("publisher")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string(),
            volume: item
                .get("volume")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string(),
            pages: item
                .get("page")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string(),
            doi: item
                .get("DOI")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string(),
            url: item
                .get("URL")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string(),
        });
    }
    Ok(out)
}

fn emit_bibtex(refs: &[CanonicalRef]) -> String {
    refs.iter()
        .map(|r| {
            let mut fields = BTreeMap::new();
            if !r.authors.is_empty() {
                fields.insert("author", r.authors.join(" and "));
            }
            if !r.title.is_empty() {
                fields.insert("title", r.title.clone());
            }
            if !r.journal.is_empty() {
                fields.insert("journal", r.journal.clone());
            }
            if !r.booktitle.is_empty() {
                fields.insert("booktitle", r.booktitle.clone());
            }
            if !r.publisher.is_empty() {
                fields.insert("publisher", r.publisher.clone());
            }
            if !r.year.is_empty() {
                fields.insert("year", r.year.clone());
            }
            if !r.volume.is_empty() {
                fields.insert("volume", r.volume.clone());
            }
            if !r.pages.is_empty() {
                fields.insert("pages", r.pages.clone());
            }
            if !r.doi.is_empty() {
                fields.insert("doi", r.doi.clone());
            }
            if !r.url.is_empty() {
                fields.insert("url", r.url.clone());
            }
            let body = fields
                .into_iter()
                .map(|(k, v)| format!("  {k} = {{{v}}},"))
                .collect::<Vec<_>>()
                .join("\n");
            format!("@{}{{{},\n{body}\n}}", r.kind, r.id)
        })
        .collect::<Vec<_>>()
        .join("\n\n")
}

fn emit_ris(refs: &[CanonicalRef]) -> String {
    refs.iter()
        .map(|r| {
            let mut lines = Vec::new();
            let ty = match r.kind.as_str() {
                "article" => "JOUR",
                "book" => "BOOK",
                "inproceedings" => "CONF",
                _ => "GEN",
            };
            lines.push(format!("TY  - {ty}"));
            lines.push(format!("ID  - {}", r.id));
            for a in &r.authors {
                lines.push(format!("AU  - {a}"));
            }
            if !r.title.is_empty() {
                lines.push(format!("TI  - {}", r.title));
            }
            if !r.journal.is_empty() {
                lines.push(format!("JO  - {}", r.journal));
            }
            if !r.year.is_empty() {
                lines.push(format!("PY  - {}", r.year));
            }
            if !r.volume.is_empty() {
                lines.push(format!("VL  - {}", r.volume));
            }
            if !r.pages.is_empty() {
                lines.push(format!("SP  - {}", r.pages));
            }
            if !r.publisher.is_empty() {
                lines.push(format!("PB  - {}", r.publisher));
            }
            if !r.doi.is_empty() {
                lines.push(format!("DO  - {}", r.doi));
            }
            if !r.url.is_empty() {
                lines.push(format!("UR  - {}", r.url));
            }
            lines.push("ER  - ".to_string());
            lines.join("\n")
        })
        .collect::<Vec<_>>()
        .join("\n\n")
}

fn emit_csl(refs: &[CanonicalRef]) -> String {
    let items: Vec<Value> = refs
        .iter()
        .map(|r| {
            let csl_type = match r.kind.as_str() {
                "article" => "article-journal",
                "book" => "book",
                "inproceedings" => "paper-conference",
                _ => "document",
            };
            let authors: Vec<Value> = r
                .authors
                .iter()
                .map(|a| {
                    if let Some((fam, giv)) = a.split_once(',') {
                        json!({ "family": fam.trim(), "given": giv.trim() })
                    } else {
                        let parts: Vec<&str> = a.split_whitespace().collect();
                        if let Some((fam, given_parts)) = parts.split_last()
                            && !given_parts.is_empty()
                        {
                            let giv = given_parts.join(" ");
                            json!({ "family": fam, "given": giv })
                        } else {
                            json!({ "literal": a })
                        }
                    }
                })
                .collect();

            let mut obj = serde_json::Map::new();
            obj.insert("id".to_string(), json!(r.id));
            obj.insert("type".to_string(), json!(csl_type));
            if !r.title.is_empty() {
                obj.insert("title".to_string(), json!(r.title));
            }
            if !authors.is_empty() {
                obj.insert("author".to_string(), Value::Array(authors));
            }
            if let Ok(yr) = r.year.parse::<i64>() {
                obj.insert("issued".to_string(), json!({ "date-parts": [[yr]] }));
            }
            if !r.journal.is_empty() {
                obj.insert("container-title".to_string(), json!(r.journal));
            }
            if !r.publisher.is_empty() {
                obj.insert("publisher".to_string(), json!(r.publisher));
            }
            if !r.volume.is_empty() {
                obj.insert("volume".to_string(), json!(r.volume));
            }
            if !r.pages.is_empty() {
                obj.insert("page".to_string(), json!(r.pages));
            }
            if !r.doi.is_empty() {
                obj.insert("DOI".to_string(), json!(r.doi));
            }
            if !r.url.is_empty() {
                obj.insert("URL".to_string(), json!(r.url));
            }
            Value::Object(obj)
        })
        .collect();
    serde_json::to_string_pretty(&items).unwrap_or_else(|_| "[]".to_string())
}

/// Converts bibliographic citations between BibTeX, RIS, and CSL-JSON.
pub fn convert_citations(input: &str, from: CitationFormat, to: CitationFormat) -> Result<String> {
    let refs = match from {
        CitationFormat::Bibtex => parse_bibtex_refs(input)?,
        CitationFormat::Ris => parse_ris_refs(input),
        CitationFormat::CslJson => parse_csl_refs(input)?,
    };
    if refs.is_empty() {
        return Err(OgunError::InvalidInput(
            "No citation entries found in input".to_string(),
        ));
    }
    Ok(match to {
        CitationFormat::Bibtex => emit_bibtex(&refs),
        CitationFormat::Ris => emit_ris(&refs),
        CitationFormat::CslJson => emit_csl(&refs),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cleans_bibtex_and_converts_ris_and_csl() {
        let bib = r#"
@article{turing1950,
  author = {Alan Turing},
  title = {Computing Machinery and Intelligence},
  journal = {Mind},
  year = {1950}
}
@article{turing1950,
  author = {Alan Turing},
  title = {Duplicate}
}
"#;
        let cleaned = clean_bibtex(bib, true, true).unwrap();
        assert_eq!(cleaned.entry_count, 1);
        assert_eq!(cleaned.duplicates_removed, 1);

        let ris = convert_citations(bib, CitationFormat::Bibtex, CitationFormat::Ris).unwrap();
        assert!(ris.contains("TY  - JOUR"));
        assert!(ris.contains("TI  - Computing Machinery and Intelligence"));

        let csl = convert_citations(&ris, CitationFormat::Ris, CitationFormat::CslJson).unwrap();
        assert!(csl.contains("article-journal"));
        assert!(csl.contains("1950"));
    }

    #[test]
    fn parse_ris_handles_multibyte_utf8_without_panicking() {
        let ris = "€€  - title\nTY  - JOUR\nTI  - Safe\nER  - \n";
        let csl = convert_citations(ris, CitationFormat::Ris, CitationFormat::CslJson).unwrap();
        assert!(csl.contains("Safe"));
    }
}
