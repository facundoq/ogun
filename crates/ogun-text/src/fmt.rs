use ogun_common::{OgunError, Result};
use quick_xml::{Reader, Writer, events::Event};
use serde::{Deserialize, Serialize};
use sqlparser::{dialect::GenericDialect, parser::Parser};
use std::io::Cursor;

/// Supported structured text formatting languages.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FormatLanguage {
    /// JavaScript Object Notation.
    Json,
    /// YAML Ain't Markup Language.
    Yaml,
    /// Extensible Markup Language.
    Xml,
    /// Structured Query Language.
    Sql,
    /// Comma-separated values.
    Csv,
}

impl std::fmt::Display for FormatLanguage {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let label = match self {
            Self::Json => "json",
            Self::Yaml => "yaml",
            Self::Xml => "xml",
            Self::Sql => "sql",
            Self::Csv => "csv",
        };
        f.write_str(label)
    }
}

impl std::str::FromStr for FormatLanguage {
    type Err = OgunError;

    fn from_str(s: &str) -> Result<Self> {
        match s.trim().to_ascii_lowercase().as_str() {
            "json" => Ok(Self::Json),
            "yaml" | "yml" => Ok(Self::Yaml),
            "xml" | "svg" => Ok(Self::Xml),
            "sql" => Ok(Self::Sql),
            "csv" => Ok(Self::Csv),
            other => Err(OgunError::InvalidInput(format!(
                "Unsupported formatter language '{other}'. Supported: json, yaml, xml, sql, csv"
            ))),
        }
    }
}

/// Language, minification, and indentation options for [`format_text`].
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FormatOptions {
    /// Input syntax language.
    pub language: FormatLanguage,
    /// Emit compact minified output when true.
    #[serde(default)]
    pub minify: bool,
    /// Spaces per indentation level (clamped to 1–8).
    #[serde(default = "default_indent")]
    pub indent: usize,
}

fn default_indent() -> usize {
    2
}

/// Pretty-prints or minifies JSON, YAML, XML, SQL, or CSV input.
pub fn format_text(input: &str, opts: &FormatOptions) -> Result<String> {
    let indent = opts.indent.clamp(1, 8);
    match opts.language {
        FormatLanguage::Json => {
            let val: serde_json::Value = serde_json::from_str(input)
                .map_err(|e| OgunError::InvalidInput(format!("Invalid JSON: {e}")))?;
            if opts.minify {
                serde_json::to_string(&val)
                    .map_err(|e| OgunError::Processing(format!("JSON serialize failed: {e}")))
            } else {
                let mut buf = Vec::new();
                let spaces = " ".repeat(indent);
                let formatter = serde_json::ser::PrettyFormatter::with_indent(spaces.as_bytes());
                let mut ser = serde_json::Serializer::with_formatter(&mut buf, formatter);
                val.serialize(&mut ser)
                    .map_err(|e| OgunError::Processing(format!("JSON format failed: {e}")))?;
                String::from_utf8(buf).map_err(|e| OgunError::Processing(e.to_string()))
            }
        }
        FormatLanguage::Yaml => {
            let val: serde_yaml_ng::Value = serde_yaml_ng::from_str(input)
                .map_err(|e| OgunError::InvalidInput(format!("Invalid YAML: {e}")))?;
            serde_yaml_ng::to_string(&val)
                .map_err(|e| OgunError::Processing(format!("YAML format failed: {e}")))
        }
        FormatLanguage::Xml => format_xml(input, opts.minify, indent),
        FormatLanguage::Sql => format_sql(input, opts.minify, indent),
        FormatLanguage::Csv => format_csv(input),
    }
}

fn format_sql(input: &str, minify: bool, indent: usize) -> Result<String> {
    let dialect = GenericDialect {};
    let statements = Parser::parse_sql(&dialect, input)
        .map_err(|e| OgunError::InvalidInput(format!("Invalid SQL: {e}")))?;
    if statements.is_empty() {
        return Err(OgunError::InvalidInput(
            "Invalid SQL: no SQL statements found".into(),
        ));
    }

    if minify {
        Ok(statements
            .iter()
            .map(ToString::to_string)
            .collect::<Vec<_>>()
            .join("; "))
    } else {
        let sql_opts = sqlformat::FormatOptions {
            indent: sqlformat::Indent::Spaces(indent as u8),
            uppercase: Some(true),
            ..Default::default()
        };
        Ok(sqlformat::format(
            input,
            &sqlformat::QueryParams::None,
            &sql_opts,
        ))
    }
}

fn offset_to_line_col(input: &str, byte_offset: usize) -> (usize, usize) {
    let clamped = byte_offset.min(input.len());
    let mut line = 1usize;
    let mut col = 1usize;
    for (idx, ch) in input.char_indices() {
        if idx >= clamped {
            break;
        }
        if ch == '\n' {
            line += 1;
            col = 1;
        } else {
            col += 1;
        }
    }
    (line, col)
}

fn validate_csv_quotes(input: &str) -> Result<()> {
    let bytes = input.as_bytes();
    let mut i = 0usize;
    let mut line = 1usize;
    let mut col = 1usize;
    let mut at_field_start = true;
    let mut in_quotes = false;
    let mut quote_open_pos = (1usize, 1usize);

    while i < bytes.len() {
        let b = bytes[i];
        if in_quotes {
            if b == b'"' {
                if i + 1 < bytes.len() && bytes[i + 1] == b'"' {
                    i += 2;
                    col += 2;
                    continue;
                }
                in_quotes = false;
                // Next non-EOF character after a closing quote must be comma or newline
                let next = bytes.get(i + 1).copied();
                if let Some(nb) = next
                    && nb != b','
                    && nb != b'\n'
                    && nb != b'\r'
                {
                    return Err(OgunError::InvalidInput(format!(
                        "Invalid CSV: unexpected character '{}' after closing quote at line {line} column {}",
                        nb as char,
                        col + 1
                    )));
                }
            } else if b == b'\n' {
                line += 1;
                col = 0;
            }
            at_field_start = false;
        } else {
            match b {
                b'"' => {
                    if !at_field_start {
                        return Err(OgunError::InvalidInput(format!(
                            "Invalid CSV: unescaped quote inside unquoted field at line {line} column {col}"
                        )));
                    }
                    in_quotes = true;
                    quote_open_pos = (line, col);
                    at_field_start = false;
                }
                b',' => {
                    at_field_start = true;
                }
                b'\n' => {
                    line += 1;
                    col = 0;
                    at_field_start = true;
                }
                b'\r' => {
                    col = col.saturating_sub(1);
                }
                _ => {
                    at_field_start = false;
                }
            }
        }
        i += 1;
        col += 1;
    }

    if in_quotes {
        return Err(OgunError::InvalidInput(format!(
            "Invalid CSV: unclosed quoted field at line {} column {}",
            quote_open_pos.0, quote_open_pos.1
        )));
    }
    Ok(())
}

fn format_csv(input: &str) -> Result<String> {
    if input.trim().is_empty() {
        return Err(OgunError::InvalidInput(
            "Invalid CSV: input is empty".into(),
        ));
    }
    validate_csv_quotes(input)?;

    let mut rdr = csv::ReaderBuilder::new()
        .has_headers(false)
        .flexible(false)
        .from_reader(input.as_bytes());
    let mut wtr = csv::Writer::from_writer(Vec::new());
    let mut record_count = 0usize;
    for rec in rdr.records() {
        let r = rec.map_err(|e| OgunError::InvalidInput(format!("Invalid CSV: {e}")))?;
        record_count += 1;
        wtr.write_record(r.iter().map(str::trim))
            .map_err(|e| OgunError::Processing(e.to_string()))?;
    }
    if record_count == 0 {
        return Err(OgunError::InvalidInput(
            "Invalid CSV: no records found".into(),
        ));
    }
    let bytes = wtr
        .into_inner()
        .map_err(|e| OgunError::Processing(e.to_string()))?;
    String::from_utf8(bytes).map_err(|e| OgunError::Processing(e.to_string()))
}

const MAX_XML_FORMAT_DEPTH: usize = 256;

fn format_xml(input: &str, minify: bool, indent: usize) -> Result<String> {
    let mut reader = Reader::from_str(input);
    reader.config_mut().trim_text(true);
    reader.config_mut().check_end_names = true;

    let mut writer = if minify {
        Writer::new(Cursor::new(Vec::new()))
    } else {
        Writer::new_with_indent(Cursor::new(Vec::new()), b' ', indent)
    };

    let mut open_tags: Vec<(String, usize)> = Vec::new();
    let mut root_count = 0usize;

    loop {
        let event_start = reader.buffer_position() as usize;
        match reader.read_event() {
            Ok(Event::Eof) => break,
            Ok(ev) => {
                match &ev {
                    Event::Start(e) => {
                        if open_tags.is_empty() {
                            root_count += 1;
                            if root_count > 1 {
                                let (line, col) = offset_to_line_col(input, event_start);
                                return Err(OgunError::InvalidInput(format!(
                                    "Invalid XML: multiple root elements are not allowed at line {line} column {col}"
                                )));
                            }
                        }
                        if open_tags.len() >= MAX_XML_FORMAT_DEPTH {
                            let (line, col) = offset_to_line_col(input, event_start);
                            return Err(OgunError::InvalidInput(format!(
                                "Invalid XML: nesting depth exceeds limit ({MAX_XML_FORMAT_DEPTH}) at line {line} column {col}"
                            )));
                        }
                        open_tags.push((
                            String::from_utf8_lossy(e.name().as_ref()).into_owned(),
                            event_start,
                        ));
                    }
                    Event::Empty(_) if open_tags.is_empty() => {
                        root_count += 1;
                        if root_count > 1 {
                            let (line, col) = offset_to_line_col(input, event_start);
                            return Err(OgunError::InvalidInput(format!(
                                "Invalid XML: multiple root elements are not allowed at line {line} column {col}"
                            )));
                        }
                    }
                    Event::End(e) if open_tags.pop().is_none() => {
                        let (line, col) = offset_to_line_col(input, event_start);
                        let tag = String::from_utf8_lossy(e.name().as_ref()).into_owned();
                        return Err(OgunError::InvalidInput(format!(
                            "Invalid XML: unexpected closing tag </{tag}> at line {line} column {col}"
                        )));
                    }
                    Event::Text(e) if open_tags.is_empty() && !e.is_empty() => {
                        let (line, col) = offset_to_line_col(input, event_start);
                        return Err(OgunError::InvalidInput(format!(
                            "Invalid XML: unexpected text outside root element at line {line} column {col}"
                        )));
                    }
                    Event::CData(_) if open_tags.is_empty() => {
                        let (line, col) = offset_to_line_col(input, event_start);
                        return Err(OgunError::InvalidInput(format!(
                            "Invalid XML: CDATA section outside root element at line {line} column {col}"
                        )));
                    }
                    _ => {}
                }
                writer
                    .write_event(ev)
                    .map_err(|e| OgunError::Processing(format!("XML write failed: {e}")))?;
            }
            Err(e) => {
                let (line, col) = offset_to_line_col(input, reader.error_position() as usize);
                return Err(OgunError::InvalidInput(format!(
                    "Invalid XML: {e} at line {line} column {col}"
                )));
            }
        }
    }

    if let Some((unclosed, offset)) = open_tags.last() {
        let (line, col) = offset_to_line_col(input, *offset);
        return Err(OgunError::InvalidInput(format!(
            "Invalid XML: unclosed tag <{unclosed}> at line {line} column {col}"
        )));
    }
    if root_count == 0 {
        return Err(OgunError::InvalidInput(
            "Invalid XML: document must contain a root element at line 1 column 1".into(),
        ));
    }

    let bytes = writer.into_inner().into_inner();
    String::from_utf8(bytes).map_err(|e| OgunError::Processing(e.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_json_xml_yaml_and_sql() {
        let json = format_text(
            r#"{"b":1,"a":[2,3]}"#,
            &FormatOptions {
                language: FormatLanguage::Json,
                minify: false,
                indent: 2,
            },
        )
        .unwrap();
        assert!(json.contains("\n  \"a\""));

        let xml = format_text(
            "<root><item>1</item></root>",
            &FormatOptions {
                language: FormatLanguage::Xml,
                minify: false,
                indent: 2,
            },
        )
        .unwrap();
        assert!(xml.contains("  <item>1</item>"));

        let sql = format_text(
            "select id, name from users where active = 1",
            &FormatOptions {
                language: FormatLanguage::Sql,
                minify: false,
                indent: 2,
            },
        )
        .unwrap();
        assert!(sql.contains("SELECT"));
    }

    #[test]
    fn rejects_invalid_xml_sql_csv_and_json() {
        let opts = |language| FormatOptions {
            language,
            minify: false,
            indent: 2,
        };

        // XML rejects plain text, unclosed tags, mismatched tags, and multiple roots
        assert!(format_text(r#"{"a":1}"#, &opts(FormatLanguage::Xml)).is_err());
        assert!(format_text("<root><child></root>", &opts(FormatLanguage::Xml)).is_err());
        assert!(format_text("<root><child>", &opts(FormatLanguage::Xml)).is_err());
        assert!(format_text("<a/><b/>", &opts(FormatLanguage::Xml)).is_err());

        // SQL rejects non-SQL text and broken grammar
        assert!(format_text("hello world", &opts(FormatLanguage::Sql)).is_err());
        assert!(format_text("SELECT FROM WHERE", &opts(FormatLanguage::Sql)).is_err());
        assert!(format_text(r#"{"a":1}"#, &opts(FormatLanguage::Sql)).is_err());

        // CSV rejects mismatched column counts, unclosed quotes, and unescaped quotes
        assert!(format_text("a,b,c\n1,2", &opts(FormatLanguage::Csv)).is_err());
        assert!(format_text("\"unclosed,field", &opts(FormatLanguage::Csv)).is_err());
        assert!(format_text(r#"{"a":1,"b":2}"#, &opts(FormatLanguage::Csv)).is_err());

        // JSON rejects broken syntax
        assert!(format_text("{bad json", &opts(FormatLanguage::Json)).is_err());

        // Deeply nested XML is rejected cleanly
        let deep = format!(
            "{}x{}",
            "<a>".repeat(MAX_XML_FORMAT_DEPTH + 5),
            "</a>".repeat(MAX_XML_FORMAT_DEPTH + 5)
        );
        assert!(format_text(&deep, &opts(FormatLanguage::Xml)).is_err());
    }
}
