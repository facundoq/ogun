//! JSONPath querying and nested JSON-to-CSV flattening utilities.

use ogun_common::{OgunError, Result};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use serde_json_path::JsonPath;
use std::collections::{BTreeMap, BTreeSet};

/// Output of [`query_jsonpath`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JsonPathResult {
    /// Pretty-printed JSON array containing all matched nodes.
    pub matches_json: String,
    /// Total number of matched nodes.
    pub match_count: usize,
}

/// Evaluates an RFC 9535 JSONPath expression against a JSON document.
pub fn query_jsonpath(json_input: &str, query: &str) -> Result<JsonPathResult> {
    let val: Value = serde_json::from_str(json_input)
        .map_err(|e| OgunError::InvalidInput(format!("Invalid JSON input: {e}")))?;
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return Err(OgunError::InvalidInput(
            "JSONPath expression must not be empty".to_string(),
        ));
    }
    let path = JsonPath::parse(trimmed)
        .map_err(|e| OgunError::InvalidInput(format!("Invalid JSONPath '{trimmed}': {e}")))?;
    let nodes: Vec<&Value> = path.query(&val).all();
    let match_count = nodes.len();
    let matches_json = serde_json::to_string_pretty(&nodes)
        .map_err(|e| OgunError::Processing(format!("Failed to format JSONPath results: {e}")))?;
    Ok(JsonPathResult {
        matches_json,
        match_count,
    })
}

fn flatten_value(prefix: &str, val: &Value, out: &mut BTreeMap<String, String>) {
    match val {
        Value::Object(map) => {
            if map.is_empty() && !prefix.is_empty() {
                out.insert(prefix.to_string(), "{}".to_string());
                return;
            }
            for (k, v) in map {
                let next_key = if prefix.is_empty() {
                    k.clone()
                } else {
                    format!("{prefix}.{k}")
                };
                flatten_value(&next_key, v, out);
            }
        }
        Value::Array(items) => {
            if items.iter().all(|v| !v.is_object() && !v.is_array()) {
                let joined: Vec<String> = items.iter().map(scalar_to_string).collect();
                out.insert(prefix.to_string(), joined.join("; "));
            } else {
                for (idx, item) in items.iter().enumerate() {
                    let next_key = if prefix.is_empty() {
                        idx.to_string()
                    } else {
                        format!("{prefix}.{idx}")
                    };
                    flatten_value(&next_key, item, out);
                }
            }
        }
        scalar => {
            out.insert(prefix.to_string(), scalar_to_string(scalar));
        }
    }
}

fn scalar_to_string(val: &Value) -> String {
    match val {
        Value::Null => String::new(),
        Value::Bool(b) => b.to_string(),
        Value::Number(n) => n.to_string(),
        Value::String(s) => s.clone(),
        other => other.to_string(),
    }
}

/// Flattens a JSON object or array of objects into dot-notation RFC 4180 CSV.
pub fn flatten_json_to_csv(json_input: &str) -> Result<String> {
    let val: Value = serde_json::from_str(json_input)
        .map_err(|e| OgunError::InvalidInput(format!("Invalid JSON input: {e}")))?;
    let rows_src: Vec<&Value> = match &val {
        Value::Array(items) => items.iter().collect(),
        other => vec![other],
    };
    if rows_src.is_empty() {
        return Ok(String::new());
    }

    let mut headers = BTreeSet::new();
    let mut flat_rows = Vec::with_capacity(rows_src.len());
    for item in rows_src {
        let mut map = BTreeMap::new();
        flatten_value("", item, &mut map);
        headers.extend(map.keys().cloned());
        flat_rows.push(map);
    }

    let header_list: Vec<String> = headers.into_iter().collect();
    let mut writer = csv::Writer::from_writer(Vec::new());
    writer
        .write_record(&header_list)
        .map_err(|e| OgunError::Processing(format!("CSV header error: {e}")))?;
    for row in flat_rows {
        let fields: Vec<&str> = header_list
            .iter()
            .map(|h| row.get(h).map_or("", String::as_str))
            .collect();
        writer
            .write_record(fields)
            .map_err(|e| OgunError::Processing(format!("CSV row error: {e}")))?;
    }
    let bytes = writer
        .into_inner()
        .map_err(|e| OgunError::Processing(format!("CSV finalize error: {e}")))?;
    String::from_utf8(bytes).map_err(|e| OgunError::Processing(format!("CSV UTF-8 error: {e}")))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn queries_jsonpath_and_flattens_nested_json_to_csv() {
        let json = r#"{"users":[{"name":"Ada","meta":{"role":"admin"}},{"name":"Grace","meta":{"role":"dev"}}]}"#;
        let res = query_jsonpath(json, "$.users[*].name").unwrap();
        assert_eq!(res.match_count, 2);
        assert!(res.matches_json.contains("Ada"));
        assert!(res.matches_json.contains("Grace"));

        let csv = flatten_json_to_csv(
            r#"[{"name":"Ada","meta":{"role":"admin"},"tags":["math","code"]}]"#,
        )
        .unwrap();
        assert!(csv.contains("meta.role,name,tags"));
        assert!(csv.contains("admin,Ada,math; code"));
    }
}
