use ogun_common::{OgunError, Result};
use quick_xml::{Reader, Writer, events::Event};
use serde::{Deserialize, Serialize};
use std::io::Cursor;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FormatLanguage {
    Json,
    Yaml,
    Xml,
    Sql,
    Csv,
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

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FormatOptions {
    pub language: FormatLanguage,
    #[serde(default)]
    pub minify: bool,
    #[serde(default = "default_indent")]
    pub indent: usize,
}

fn default_indent() -> usize {
    2
}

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
        FormatLanguage::Sql => {
            if opts.minify {
                Ok(input.split_whitespace().collect::<Vec<_>>().join(" "))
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
        FormatLanguage::Csv => {
            let mut rdr = csv::ReaderBuilder::new()
                .has_headers(false)
                .flexible(true)
                .from_reader(input.as_bytes());
            let mut wtr = csv::Writer::from_writer(Vec::new());
            for rec in rdr.records() {
                let r = rec.map_err(|e| OgunError::InvalidInput(format!("Invalid CSV: {e}")))?;
                wtr.write_record(r.iter().map(|s| s.trim()))
                    .map_err(|e| OgunError::Processing(e.to_string()))?;
            }
            let bytes = wtr
                .into_inner()
                .map_err(|e| OgunError::Processing(e.to_string()))?;
            String::from_utf8(bytes).map_err(|e| OgunError::Processing(e.to_string()))
        }
    }
}

fn format_xml(input: &str, minify: bool, indent: usize) -> Result<String> {
    let mut reader = Reader::from_str(input);
    reader.config_mut().trim_text(true);

    let mut writer = if minify {
        Writer::new(Cursor::new(Vec::new()))
    } else {
        Writer::new_with_indent(Cursor::new(Vec::new()), b' ', indent)
    };

    loop {
        match reader.read_event() {
            Ok(Event::Eof) => break,
            Ok(ev) => writer
                .write_event(ev)
                .map_err(|e| OgunError::Processing(format!("XML write failed: {e}")))?,
            Err(e) => return Err(OgunError::InvalidInput(format!("Invalid XML: {e}"))),
        }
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
}
