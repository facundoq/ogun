use calamine::{Data, Reader, open_workbook_auto_from_rs};
use ogun_common::{BinaryOutput, OgunError, Result};
use quick_xml::{
    Reader as XmlReader, Writer as XmlWriter,
    events::{BytesEnd, BytesStart, BytesText, Event},
};
use rust_xlsxwriter::Workbook;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::BTreeSet;
use std::io::Cursor;

/// Supported structured tabular and hierarchical data formats.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DataFormat {
    /// Comma-separated values.
    Csv,
    /// Tab-separated values.
    Tsv,
    /// JavaScript Object Notation.
    Json,
    /// YAML Ain't Markup Language.
    Yaml,
    /// Tom's Obvious Minimal Language.
    Toml,
    /// Extensible Markup Language.
    Xml,
    /// Excel OOXML spreadsheet (`.xlsx`).
    Xlsx,
}

impl DataFormat {
    /// Returns the canonical `(mime_type, file_extension)` pair for this format.
    #[must_use]
    pub fn mime_and_ext(&self) -> (&'static str, &'static str) {
        match self {
            Self::Csv => ("text/csv;charset=utf-8", "csv"),
            Self::Tsv => ("text/tab-separated-values;charset=utf-8", "tsv"),
            Self::Json => ("application/json;charset=utf-8", "json"),
            Self::Yaml => ("application/yaml;charset=utf-8", "yaml"),
            Self::Toml => ("application/toml;charset=utf-8", "toml"),
            Self::Xml => ("application/xml;charset=utf-8", "xml"),
            Self::Xlsx => (
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                "xlsx",
            ),
        }
    }
}

impl std::fmt::Display for DataFormat {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let label = match self {
            Self::Csv => "csv",
            Self::Tsv => "tsv",
            Self::Json => "json",
            Self::Yaml => "yaml",
            Self::Toml => "toml",
            Self::Xml => "xml",
            Self::Xlsx => "xlsx",
        };
        f.write_str(label)
    }
}

impl std::str::FromStr for DataFormat {
    type Err = OgunError;

    fn from_str(s: &str) -> Result<Self> {
        match s.trim().to_ascii_lowercase().as_str() {
            "csv" => Ok(Self::Csv),
            "tsv" => Ok(Self::Tsv),
            "json" => Ok(Self::Json),
            "yaml" | "yml" => Ok(Self::Yaml),
            "toml" => Ok(Self::Toml),
            "xml" => Ok(Self::Xml),
            "xlsx" | "xls" | "excel" => Ok(Self::Xlsx),
            other => Err(OgunError::InvalidInput(format!(
                "Unsupported data format '{other}'. Supported: csv, tsv, json, yaml, toml, xml, xlsx"
            ))),
        }
    }
}

fn parse_delimited(bytes: &[u8], delimiter: u8) -> Result<Value> {
    let mut rdr = csv::ReaderBuilder::new()
        .delimiter(delimiter)
        .flexible(true)
        .from_reader(bytes);
    let headers: Vec<String> = rdr
        .headers()
        .map_err(|e| OgunError::InvalidInput(format!("CSV header error: {e}")))?
        .iter()
        .map(ToString::to_string)
        .collect();

    let mut rows = Vec::new();
    for rec in rdr.records() {
        let r = rec.map_err(|e| OgunError::InvalidInput(format!("CSV row error: {e}")))?;
        let mut obj = Map::new();
        for (idx, h) in headers.iter().enumerate() {
            let cell = r.get(idx).unwrap_or("");
            obj.insert(h.clone(), parse_scalar(cell));
        }
        rows.push(Value::Object(obj));
    }
    Ok(Value::Array(rows))
}

fn parse_scalar(s: &str) -> Value {
    let t = s.trim();
    if t.is_empty() {
        return Value::String(String::new());
    }
    if t.eq_ignore_ascii_case("true") {
        return Value::Bool(true);
    }
    if t.eq_ignore_ascii_case("false") {
        return Value::Bool(false);
    }
    if let Ok(i) = t.parse::<i64>() {
        return Value::Number(i.into());
    }
    if let Ok(f) = t.parse::<f64>()
        && let Some(n) = serde_json::Number::from_f64(f)
    {
        return Value::Number(n);
    }
    Value::String(s.to_string())
}

fn parse_xlsx(bytes: &[u8]) -> Result<Value> {
    let mut workbook = open_workbook_auto_from_rs(Cursor::new(bytes))
        .map_err(|e| OgunError::UnsupportedFormat(format!("Failed to read Excel workbook: {e}")))?;
    let sheet_name = workbook
        .sheet_names()
        .first()
        .cloned()
        .ok_or_else(|| OgunError::InvalidInput("Workbook has no sheets".to_string()))?;
    let range = workbook
        .worksheet_range(&sheet_name)
        .map_err(|e| OgunError::Processing(format!("Failed to read worksheet: {e}")))?;

    let mut iter = range.rows();
    let Some(header_row) = iter.next() else {
        return Ok(Value::Array(Vec::new()));
    };
    let headers: Vec<String> = header_row
        .iter()
        .enumerate()
        .map(|(i, c)| {
            let s = c.to_string();
            if s.is_empty() {
                format!("col_{}", i + 1)
            } else {
                s
            }
        })
        .collect();

    let mut rows = Vec::new();
    for row in iter {
        let mut obj = Map::new();
        for (i, h) in headers.iter().enumerate() {
            let val = match row.get(i) {
                Some(Data::Int(v)) => Value::Number((*v).into()),
                Some(Data::Float(v)) => {
                    serde_json::Number::from_f64(*v).map_or(Value::Null, Value::Number)
                }
                Some(Data::Bool(b)) => Value::Bool(*b),
                Some(Data::String(s)) => Value::String(s.clone()),
                Some(Data::Empty) | None => Value::String(String::new()),
                Some(other) => Value::String(other.to_string()),
            };
            obj.insert(h.clone(), val);
        }
        rows.push(Value::Object(obj));
    }
    Ok(Value::Array(rows))
}

const MAX_XML_DEPTH: usize = 128;

fn parse_xml_simple(bytes: &[u8]) -> Result<Value> {
    let text = std::str::from_utf8(bytes)
        .map_err(|e| OgunError::InvalidInput(format!("XML is not valid UTF-8: {e}")))?;
    let mut reader = XmlReader::from_str(text);
    reader.config_mut().trim_text(true);

    let mut stack: Vec<(String, Map<String, Value>, String)> = Vec::new();
    let mut root: Option<(String, Value)> = None;

    loop {
        match reader.read_event() {
            Ok(Event::Start(e)) => {
                if stack.len() >= MAX_XML_DEPTH {
                    return Err(OgunError::InvalidInput(format!(
                        "XML nesting depth exceeded ({MAX_XML_DEPTH})"
                    )));
                }
                let name = String::from_utf8_lossy(e.name().as_ref()).to_string();
                let mut map = Map::new();
                for attr in e.attributes().flatten() {
                    let k = format!("@{}", String::from_utf8_lossy(attr.key.as_ref()));
                    let v = String::from_utf8_lossy(&attr.value).to_string();
                    map.insert(k, Value::String(v));
                }
                stack.push((name, map, String::new()));
            }
            Ok(Event::Text(t)) => {
                if let Some((_, _, buf)) = stack.last_mut()
                    && let Ok(unesc) = t.unescape()
                {
                    buf.push_str(&unesc);
                }
            }
            Ok(Event::End(_)) => {
                if let Some((name, map, txt)) = stack.pop() {
                    let node_val = if map.is_empty() {
                        parse_scalar(&txt)
                    } else {
                        let mut m = map;
                        if !txt.is_empty() {
                            m.insert("#text".to_string(), Value::String(txt));
                        }
                        Value::Object(m)
                    };
                    if let Some((_, parent_map, _)) = stack.last_mut() {
                        match parent_map.get_mut(&name) {
                            Some(Value::Array(arr)) => arr.push(node_val),
                            Some(prev) => {
                                let old = prev.take();
                                *prev = Value::Array(vec![old, node_val]);
                            }
                            None => {
                                parent_map.insert(name, node_val);
                            }
                        }
                    } else {
                        root = Some((name, node_val));
                    }
                }
            }
            Ok(Event::Eof) => break,
            Err(e) => return Err(OgunError::InvalidInput(format!("Invalid XML: {e}"))),
            _ => {}
        }
    }

    match root {
        Some((_, val)) => Ok(val),
        None => Err(OgunError::InvalidInput("Empty XML document".to_string())),
    }
}

fn value_to_rows(val: &Value) -> (Vec<String>, Vec<Vec<String>>) {
    let items: Vec<&Map<String, Value>> = match val {
        Value::Array(arr) => arr.iter().filter_map(Value::as_object).collect(),
        Value::Object(obj) => {
            if obj.len() == 1
                && let Some(Value::Array(arr)) = obj.values().next()
            {
                arr.iter().filter_map(Value::as_object).collect()
            } else {
                vec![obj]
            }
        }
        _ => Vec::new(),
    };

    if items.is_empty() {
        return (vec!["value".to_string()], vec![vec![val.to_string()]]);
    }

    let mut key_set = BTreeSet::new();
    for obj in &items {
        for k in obj.keys() {
            key_set.insert(k.clone());
        }
    }
    let headers: Vec<String> = key_set.into_iter().collect();
    let rows = items
        .iter()
        .map(|obj| {
            headers
                .iter()
                .map(|h| match obj.get(h) {
                    Some(Value::String(s)) => s.clone(),
                    Some(Value::Null) | None => String::new(),
                    Some(other) => other.to_string(),
                })
                .collect()
        })
        .collect();
    (headers, rows)
}

fn write_xml_value(
    writer: &mut XmlWriter<Cursor<Vec<u8>>>,
    tag: &str,
    val: &Value,
    depth: usize,
) -> Result<()> {
    if depth > MAX_XML_DEPTH {
        return Err(OgunError::InvalidInput(format!(
            "XML nesting depth exceeded ({MAX_XML_DEPTH})"
        )));
    }
    let safe_tag: String = tag
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.') {
                c
            } else {
                '_'
            }
        })
        .collect();
    let tag_name = if safe_tag.is_empty() || safe_tag.starts_with(|c: char| c.is_ascii_digit()) {
        format!("item_{safe_tag}")
    } else {
        safe_tag
    };

    match val {
        Value::Array(arr) => {
            for item in arr {
                write_xml_value(writer, &tag_name, item, depth + 1)?;
            }
        }
        Value::Object(map) => {
            writer
                .write_event(Event::Start(BytesStart::new(&tag_name)))
                .map_err(|e| OgunError::Processing(e.to_string()))?;
            for (k, v) in map {
                write_xml_value(writer, k, v, depth + 1)?;
            }
            writer
                .write_event(Event::End(BytesEnd::new(&tag_name)))
                .map_err(|e| OgunError::Processing(e.to_string()))?;
        }
        scalar => {
            writer
                .write_event(Event::Start(BytesStart::new(&tag_name)))
                .map_err(|e| OgunError::Processing(e.to_string()))?;
            let text = match scalar {
                Value::String(s) => s.clone(),
                Value::Null => String::new(),
                other => other.to_string(),
            };
            writer
                .write_event(Event::Text(BytesText::new(&text)))
                .map_err(|e| OgunError::Processing(e.to_string()))?;
            writer
                .write_event(Event::End(BytesEnd::new(&tag_name)))
                .map_err(|e| OgunError::Processing(e.to_string()))?;
        }
    }
    Ok(())
}

/// Converts structured data bytes between CSV, TSV, JSON, YAML, TOML, XML, and XLSX.
pub fn convert_structured_data(
    input: &[u8],
    from: DataFormat,
    to: DataFormat,
) -> Result<BinaryOutput> {
    let value = match from {
        DataFormat::Csv => parse_delimited(input, b',')?,
        DataFormat::Tsv => parse_delimited(input, b'\t')?,
        DataFormat::Json => serde_json::from_slice(input)
            .map_err(|e| OgunError::InvalidInput(format!("Invalid JSON: {e}")))?,
        DataFormat::Yaml => serde_yaml_ng::from_slice(input)
            .map_err(|e| OgunError::InvalidInput(format!("Invalid YAML: {e}")))?,
        DataFormat::Toml => {
            let s = std::str::from_utf8(input)
                .map_err(|e| OgunError::InvalidInput(format!("Invalid UTF-8: {e}")))?;
            toml::from_str::<Value>(s)
                .map_err(|e| OgunError::InvalidInput(format!("Invalid TOML: {e}")))?
        }
        DataFormat::Xml => parse_xml_simple(input)?,
        DataFormat::Xlsx => parse_xlsx(input)?,
    };

    let bytes = match to {
        DataFormat::Json => serde_json::to_vec_pretty(&value)
            .map_err(|e| OgunError::Processing(format!("JSON encode failed: {e}")))?,
        DataFormat::Yaml => serde_yaml_ng::to_string(&value)
            .map_err(|e| OgunError::Processing(format!("YAML encode failed: {e}")))?
            .into_bytes(),
        DataFormat::Toml => {
            let wrapped = match &value {
                Value::Object(_) => value.clone(),
                other => serde_json::json!({ "items": other }),
            };
            toml::to_string_pretty(&wrapped)
                .map_err(|e| OgunError::Processing(format!("TOML encode failed: {e}")))?
                .into_bytes()
        }
        DataFormat::Csv | DataFormat::Tsv => {
            let delim = if matches!(to, DataFormat::Tsv) {
                b'\t'
            } else {
                b','
            };
            let (headers, rows) = value_to_rows(&value);
            let mut wtr = csv::WriterBuilder::new()
                .delimiter(delim)
                .from_writer(Vec::new());
            wtr.write_record(&headers)
                .map_err(|e| OgunError::Processing(e.to_string()))?;
            for row in rows {
                wtr.write_record(&row)
                    .map_err(|e| OgunError::Processing(e.to_string()))?;
            }
            wtr.into_inner()
                .map_err(|e| OgunError::Processing(e.to_string()))?
        }
        DataFormat::Xml => {
            let mut writer = XmlWriter::new_with_indent(Cursor::new(Vec::new()), b' ', 2);
            writer
                .write_event(Event::Start(BytesStart::new("root")))
                .map_err(|e| OgunError::Processing(e.to_string()))?;
            match &value {
                Value::Array(arr) => {
                    for item in arr {
                        write_xml_value(&mut writer, "row", item, 0)?;
                    }
                }
                Value::Object(map) => {
                    for (k, v) in map {
                        write_xml_value(&mut writer, k, v, 0)?;
                    }
                }
                other => write_xml_value(&mut writer, "value", other, 0)?,
            }
            writer
                .write_event(Event::End(BytesEnd::new("root")))
                .map_err(|e| OgunError::Processing(e.to_string()))?;
            writer.into_inner().into_inner()
        }
        DataFormat::Xlsx => {
            let (headers, rows) = value_to_rows(&value);
            let mut wb = Workbook::new();
            let ws = wb.add_worksheet();
            for (c, h) in headers.iter().enumerate() {
                ws.write_string(0, c as u16, h)
                    .map_err(|e| OgunError::Processing(e.to_string()))?;
            }
            for (r, row) in rows.iter().enumerate() {
                for (c, cell) in row.iter().enumerate() {
                    if let Ok(n) = cell.parse::<f64>() {
                        ws.write_number((r + 1) as u32, c as u16, n)
                            .map_err(|e| OgunError::Processing(e.to_string()))?;
                    } else {
                        ws.write_string((r + 1) as u32, c as u16, cell)
                            .map_err(|e| OgunError::Processing(e.to_string()))?;
                    }
                }
            }
            wb.save_to_buffer()
                .map_err(|e| OgunError::Processing(format!("XLSX encode failed: {e}")))?
        }
    };

    let (mime, ext) = to.mime_and_ext();
    Ok(BinaryOutput::new(bytes, mime, ext).with_stat("inputBytes", input.len()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_csv_json_yaml_toml_xml_and_xlsx() {
        let csv_in = b"name,age\nAda,36\nAlan,41\n";
        let json = convert_structured_data(csv_in, DataFormat::Csv, DataFormat::Json).unwrap();
        let json_str = String::from_utf8(json.bytes.clone()).unwrap();
        assert!(json_str.contains("Ada"));

        let yaml =
            convert_structured_data(&json.bytes, DataFormat::Json, DataFormat::Yaml).unwrap();
        let toml =
            convert_structured_data(&yaml.bytes, DataFormat::Yaml, DataFormat::Toml).unwrap();
        let xml = convert_structured_data(&toml.bytes, DataFormat::Toml, DataFormat::Xml).unwrap();
        assert!(
            String::from_utf8(xml.bytes)
                .unwrap()
                .contains("<name>Ada</name>")
        );

        let xlsx = convert_structured_data(csv_in, DataFormat::Csv, DataFormat::Xlsx).unwrap();
        let back = convert_structured_data(&xlsx.bytes, DataFormat::Xlsx, DataFormat::Csv).unwrap();
        let back_str = String::from_utf8(back.bytes).unwrap();
        assert!(back_str.contains("Ada"));
        assert!(back_str.contains("41"));
    }

    #[test]
    fn rejects_excessively_nested_xml() {
        let open = "<a>".repeat(MAX_XML_DEPTH + 10);
        let close = "</a>".repeat(MAX_XML_DEPTH + 10);
        let deep = format!("{open}x{close}");
        let err = convert_structured_data(deep.as_bytes(), DataFormat::Xml, DataFormat::Json)
            .unwrap_err();
        assert!(matches!(err, OgunError::InvalidInput(_)));
    }
}
