//! JSON structural type inference and code generation (TypeScript, Zod, Rust, Go, Python, JSON Schema).

use ogun_common::{OgunError, Result};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::{BTreeMap, BTreeSet};
use std::fmt;
use std::str::FromStr;

/// Target language or schema format for [`json_to_types`].
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum CodegenTarget {
    /// TypeScript `interface` definitions.
    #[default]
    TypeScript,
    /// Zod runtime validator schemas.
    Zod,
    /// Rust `serde` structs.
    Rust,
    /// Go structs with `json` tags.
    Go,
    /// Python `dataclass` definitions.
    Python,
    /// JSON Schema Draft 2020-12 document.
    JsonSchema,
}

impl fmt::Display for CodegenTarget {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::TypeScript => f.write_str("typescript"),
            Self::Zod => f.write_str("zod"),
            Self::Rust => f.write_str("rust"),
            Self::Go => f.write_str("go"),
            Self::Python => f.write_str("python"),
            Self::JsonSchema => f.write_str("json-schema"),
        }
    }
}

impl FromStr for CodegenTarget {
    type Err = OgunError;

    fn from_str(s: &str) -> Result<Self> {
        match s.trim().to_ascii_lowercase().as_str() {
            "ts" | "typescript" => Ok(Self::TypeScript),
            "zod" => Ok(Self::Zod),
            "rs" | "rust" => Ok(Self::Rust),
            "go" | "golang" => Ok(Self::Go),
            "py" | "python" => Ok(Self::Python),
            "schema" | "jsonschema" | "json-schema" => Ok(Self::JsonSchema),
            other => Err(OgunError::InvalidInput(format!(
                "Unsupported codegen target '{other}' (expected typescript, zod, rust, go, python, or json-schema)"
            ))),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum InferredType {
    Any,
    Null,
    Bool,
    Int,
    Float,
    Str,
    Array(Box<Self>),
    Object(BTreeMap<String, FieldSpec>),
    Union(BTreeSet<SimpleKind>),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum SimpleKind {
    Null,
    Bool,
    Int,
    Float,
    Str,
    Array,
    Object,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct FieldSpec {
    ty: InferredType,
    optional: bool,
}

fn infer_value(val: &Value) -> InferredType {
    match val {
        Value::Null => InferredType::Null,
        Value::Bool(_) => InferredType::Bool,
        Value::Number(n) => {
            if n.is_i64() || n.is_u64() {
                InferredType::Int
            } else {
                InferredType::Float
            }
        }
        Value::String(_) => InferredType::Str,
        Value::Array(items) => {
            let Some(first) = items.first() else {
                return InferredType::Array(Box::new(InferredType::Any));
            };
            let mut acc = infer_value(first);
            for item in items.iter().skip(1) {
                acc = merge_types(acc, infer_value(item));
            }
            InferredType::Array(Box::new(acc))
        }
        Value::Object(map) => {
            let mut fields = BTreeMap::new();
            for (k, v) in map {
                fields.insert(
                    k.clone(),
                    FieldSpec {
                        ty: infer_value(v),
                        optional: false,
                    },
                );
            }
            InferredType::Object(fields)
        }
    }
}

fn simple_kind(ty: &InferredType) -> Option<SimpleKind> {
    match ty {
        InferredType::Null => Some(SimpleKind::Null),
        InferredType::Bool => Some(SimpleKind::Bool),
        InferredType::Int => Some(SimpleKind::Int),
        InferredType::Float => Some(SimpleKind::Float),
        InferredType::Str => Some(SimpleKind::Str),
        InferredType::Array(_) => Some(SimpleKind::Array),
        InferredType::Object(_) => Some(SimpleKind::Object),
        InferredType::Any | InferredType::Union(_) => None,
    }
}

fn merge_types(a: InferredType, b: InferredType) -> InferredType {
    if a == b {
        return a;
    }
    match (a, b) {
        (InferredType::Any, other) | (other, InferredType::Any) => other,
        (InferredType::Int, InferredType::Float) | (InferredType::Float, InferredType::Int) => {
            InferredType::Float
        }
        (InferredType::Array(x), InferredType::Array(y)) => {
            InferredType::Array(Box::new(merge_types(*x, *y)))
        }
        (InferredType::Object(mut m1), InferredType::Object(mut m2)) => {
            let all_keys: BTreeSet<String> = m1.keys().chain(m2.keys()).cloned().collect();
            let mut merged = BTreeMap::new();
            for key in all_keys {
                match (m1.remove(&key), m2.remove(&key)) {
                    (Some(f1), Some(f2)) => {
                        merged.insert(
                            key,
                            FieldSpec {
                                ty: merge_types(f1.ty, f2.ty),
                                optional: f1.optional || f2.optional,
                            },
                        );
                    }
                    (Some(mut only), None) | (None, Some(mut only)) => {
                        only.optional = true;
                        merged.insert(key, only);
                    }
                    (None, None) => {}
                }
            }
            InferredType::Object(merged)
        }
        (InferredType::Union(mut set), other) | (other, InferredType::Union(mut set)) => {
            if let InferredType::Union(other_set) = other {
                set.extend(other_set);
            } else if let Some(k) = simple_kind(&other) {
                set.insert(k);
            }
            InferredType::Union(set)
        }
        (x, y) => {
            let mut set = BTreeSet::new();
            if let Some(k) = simple_kind(&x) {
                set.insert(k);
            }
            if let Some(k) = simple_kind(&y) {
                set.insert(k);
            }
            if set.is_empty() {
                InferredType::Any
            } else {
                InferredType::Union(set)
            }
        }
    }
}

fn to_pascal_case(raw: &str) -> String {
    let mut out = String::new();
    for part in raw.split(|c: char| !c.is_ascii_alphanumeric()) {
        if part.is_empty() {
            continue;
        }
        let mut chars = part.chars();
        if let Some(first) = chars.next() {
            out.push(first.to_ascii_uppercase());
            out.extend(chars);
        }
    }
    if out.is_empty() {
        "Root".to_string()
    } else if out.chars().next().is_some_and(|c| c.is_ascii_digit()) {
        format!("Type{out}")
    } else {
        out
    }
}

fn to_snake_case(raw: &str) -> String {
    let mut out = String::new();
    for (i, ch) in raw.chars().enumerate() {
        if ch.is_ascii_alphanumeric() {
            if ch.is_ascii_uppercase() && i > 0 && !out.ends_with('_') {
                out.push('_');
            }
            out.push(ch.to_ascii_lowercase());
        } else if !out.ends_with('_') && !out.is_empty() {
            out.push('_');
        }
    }
    let trimmed = out.trim_matches('_').to_string();
    if trimmed.is_empty() {
        "field".to_string()
    } else if trimmed.chars().next().is_some_and(|c| c.is_ascii_digit()) {
        format!("f_{trimmed}")
    } else if matches!(
        trimmed.as_str(),
        "type"
            | "match"
            | "ref"
            | "mod"
            | "fn"
            | "struct"
            | "enum"
            | "in"
            | "for"
            | "loop"
            | "use"
            | "class"
            | "def"
            | "from"
            | "import"
            | "pass"
            | "return"
    ) {
        format!("{trimmed}_")
    } else {
        trimmed
    }
}

fn is_valid_js_ident(s: &str) -> bool {
    let mut chars = s.chars();
    let Some(first) = chars.next() else {
        return false;
    };
    if !(first.is_ascii_alphabetic() || first == '_' || first == '$') {
        return false;
    }
    chars.all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '$')
}

fn ts_prop_key(k: &str) -> String {
    if is_valid_js_ident(k) {
        k.to_string()
    } else {
        format!("{k:?}")
    }
}

fn emit_ts(ty: &InferredType, name: &str, defs: &mut Vec<String>) -> String {
    match ty {
        InferredType::Any => "unknown".to_string(),
        InferredType::Null => "null".to_string(),
        InferredType::Bool => "boolean".to_string(),
        InferredType::Int | InferredType::Float => "number".to_string(),
        InferredType::Str => "string".to_string(),
        InferredType::Array(inner) => {
            format!("Array<{}>", emit_ts(inner, &format!("{name}Item"), defs))
        }
        InferredType::Union(kinds) => kinds
            .iter()
            .map(|k| match k {
                SimpleKind::Null => "null",
                SimpleKind::Bool => "boolean",
                SimpleKind::Int | SimpleKind::Float => "number",
                SimpleKind::Str => "string",
                SimpleKind::Array => "unknown[]",
                SimpleKind::Object => "Record<string, unknown>",
            })
            .collect::<Vec<_>>()
            .join(" | "),
        InferredType::Object(fields) => {
            let iface = to_pascal_case(name);
            let mut lines = Vec::with_capacity(fields.len() + 2);
            lines.push(format!("export interface {iface} {{"));
            for (k, spec) in fields {
                let child_name = format!("{iface}{}", to_pascal_case(k));
                let t = emit_ts(&spec.ty, &child_name, defs);
                let opt = if spec.optional { "?" } else { "" };
                lines.push(format!("  {}{opt}: {t};", ts_prop_key(k)));
            }
            lines.push("}".to_string());
            defs.push(lines.join("\n"));
            iface
        }
    }
}

fn emit_zod(ty: &InferredType, name: &str, defs: &mut Vec<String>) -> String {
    match ty {
        InferredType::Any => "z.unknown()".to_string(),
        InferredType::Null => "z.null()".to_string(),
        InferredType::Bool => "z.boolean()".to_string(),
        InferredType::Int => "z.number().int()".to_string(),
        InferredType::Float => "z.number()".to_string(),
        InferredType::Str => "z.string()".to_string(),
        InferredType::Array(inner) => {
            format!("z.array({})", emit_zod(inner, &format!("{name}Item"), defs))
        }
        InferredType::Union(kinds) => {
            let opts: Vec<&str> = kinds
                .iter()
                .map(|k| match k {
                    SimpleKind::Null => "z.null()",
                    SimpleKind::Bool => "z.boolean()",
                    SimpleKind::Int => "z.number().int()",
                    SimpleKind::Float => "z.number()",
                    SimpleKind::Str => "z.string()",
                    SimpleKind::Array => "z.array(z.unknown())",
                    SimpleKind::Object => "z.record(z.unknown())",
                })
                .collect();
            if opts.len() == 1 {
                opts[0].to_string()
            } else {
                format!("z.union([{}])", opts.join(", "))
            }
        }
        InferredType::Object(fields) => {
            let schema_name = format!("{}Schema", to_pascal_case(name));
            let mut lines = Vec::with_capacity(fields.len() + 2);
            lines.push(format!("export const {schema_name} = z.object({{"));
            for (k, spec) in fields {
                let child = emit_zod(
                    &spec.ty,
                    &format!("{}{}", to_pascal_case(name), to_pascal_case(k)),
                    defs,
                );
                let opt = if spec.optional { ".optional()" } else { "" };
                lines.push(format!("  {}: {child}{opt},", ts_prop_key(k)));
            }
            lines.push("});".to_string());
            defs.push(lines.join("\n"));
            schema_name
        }
    }
}

fn emit_rust(ty: &InferredType, name: &str, defs: &mut Vec<String>) -> String {
    match ty {
        InferredType::Any | InferredType::Null | InferredType::Union(_) => {
            "serde_json::Value".to_string()
        }
        InferredType::Bool => "bool".to_string(),
        InferredType::Int => "i64".to_string(),
        InferredType::Float => "f64".to_string(),
        InferredType::Str => "String".to_string(),
        InferredType::Array(inner) => {
            format!("Vec<{}>", emit_rust(inner, &format!("{name}Item"), defs))
        }
        InferredType::Object(fields) => {
            let struct_name = to_pascal_case(name);
            let mut lines = Vec::with_capacity(fields.len() * 2 + 3);
            lines.push("#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]".to_string());
            lines.push(format!("pub struct {struct_name} {{"));
            for (k, spec) in fields {
                let field_name = to_snake_case(k);
                let inner = emit_rust(
                    &spec.ty,
                    &format!("{struct_name}{}", to_pascal_case(k)),
                    defs,
                );
                let field_ty = if spec.optional {
                    format!("Option<{inner}>")
                } else {
                    inner
                };
                if &field_name != k {
                    lines.push(format!("    #[serde(rename = {k:?})]"));
                }
                lines.push(format!("    pub {field_name}: {field_ty},"));
            }
            lines.push("}".to_string());
            defs.push(lines.join("\n"));
            struct_name
        }
    }
}

fn emit_go(ty: &InferredType, name: &str, defs: &mut Vec<String>) -> String {
    match ty {
        InferredType::Any | InferredType::Null | InferredType::Union(_) => "any".to_string(),
        InferredType::Bool => "bool".to_string(),
        InferredType::Int => "int64".to_string(),
        InferredType::Float => "float64".to_string(),
        InferredType::Str => "string".to_string(),
        InferredType::Array(inner) => format!("[]{}", emit_go(inner, &format!("{name}Item"), defs)),
        InferredType::Object(fields) => {
            let struct_name = to_pascal_case(name);
            let mut lines = Vec::with_capacity(fields.len() + 2);
            lines.push(format!("type {struct_name} struct {{"));
            for (k, spec) in fields {
                let go_name = to_pascal_case(k);
                let t = emit_go(&spec.ty, &format!("{struct_name}{go_name}"), defs);
                let ptr = if spec.optional { "*" } else { "" };
                let omit = if spec.optional { ",omitempty" } else { "" };
                lines.push(format!("\t{go_name} {ptr}{t} `json:\"{k}{omit}\"`"));
            }
            lines.push("}".to_string());
            defs.push(lines.join("\n"));
            struct_name
        }
    }
}

fn emit_python(ty: &InferredType, name: &str, defs: &mut Vec<String>) -> String {
    match ty {
        InferredType::Any | InferredType::Union(_) => "Any".to_string(),
        InferredType::Null => "None".to_string(),
        InferredType::Bool => "bool".to_string(),
        InferredType::Int => "int".to_string(),
        InferredType::Float => "float".to_string(),
        InferredType::Str => "str".to_string(),
        InferredType::Array(inner) => {
            format!("list[{}]", emit_python(inner, &format!("{name}Item"), defs))
        }
        InferredType::Object(fields) => {
            let cls = to_pascal_case(name);
            let mut lines = Vec::with_capacity(fields.len() + 3);
            lines.push("@dataclass".to_string());
            lines.push(format!("class {cls}:"));
            if fields.is_empty() {
                lines.push("    pass".to_string());
            } else {
                for (k, spec) in fields {
                    let py_name = to_snake_case(k);
                    let t = emit_python(&spec.ty, &format!("{cls}{}", to_pascal_case(k)), defs);
                    if spec.optional {
                        lines.push(format!("    {py_name}: Optional[{t}] = None"));
                    } else {
                        lines.push(format!("    {py_name}: {t}"));
                    }
                }
            }
            defs.push(lines.join("\n"));
            cls
        }
    }
}

fn to_json_schema(ty: &InferredType) -> Value {
    match ty {
        InferredType::Any => Value::Object(Map::new()),
        InferredType::Null => serde_json::json!({ "type": "null" }),
        InferredType::Bool => serde_json::json!({ "type": "boolean" }),
        InferredType::Int => serde_json::json!({ "type": "integer" }),
        InferredType::Float => serde_json::json!({ "type": "number" }),
        InferredType::Str => serde_json::json!({ "type": "string" }),
        InferredType::Array(inner) => serde_json::json!({
            "type": "array",
            "items": to_json_schema(inner),
        }),
        InferredType::Union(kinds) => {
            let list: Vec<&str> = kinds
                .iter()
                .map(|k| match k {
                    SimpleKind::Null => "null",
                    SimpleKind::Bool => "boolean",
                    SimpleKind::Int => "integer",
                    SimpleKind::Float => "number",
                    SimpleKind::Str => "string",
                    SimpleKind::Array => "array",
                    SimpleKind::Object => "object",
                })
                .collect();
            serde_json::json!({ "type": list })
        }
        InferredType::Object(fields) => {
            let mut props = Map::new();
            let mut required = Vec::new();
            for (k, spec) in fields {
                props.insert(k.clone(), to_json_schema(&spec.ty));
                if !spec.optional {
                    required.push(Value::String(k.clone()));
                }
            }
            serde_json::json!({
                "type": "object",
                "properties": props,
                "required": required,
            })
        }
    }
}

/// Infers strongly typed definitions or schemas from a JSON payload.
pub fn json_to_types(json_input: &str, target: CodegenTarget, root_name: &str) -> Result<String> {
    let val: Value = serde_json::from_str(json_input)
        .map_err(|e| OgunError::InvalidInput(format!("Invalid JSON input: {e}")))?;
    let inferred = infer_value(&val);
    let root = if root_name.trim().is_empty() {
        "Root"
    } else {
        root_name.trim()
    };
    let root_pascal = to_pascal_case(root);

    let mut defs = Vec::new();
    match target {
        CodegenTarget::TypeScript => {
            let root_ty = emit_ts(&inferred, &root_pascal, &mut defs);
            if !matches!(inferred, InferredType::Object(_)) {
                defs.push(format!("export type {root_pascal} = {root_ty};"));
            }
            Ok(defs.join("\n\n"))
        }
        CodegenTarget::Zod => {
            let root_ty = emit_zod(&inferred, &root_pascal, &mut defs);
            if !matches!(inferred, InferredType::Object(_)) {
                defs.push(format!("export const {root_pascal}Schema = {root_ty};"));
            }
            Ok(format!(
                "import {{ z }} from 'zod';\n\n{}",
                defs.join("\n\n")
            ))
        }
        CodegenTarget::Rust => {
            let root_ty = emit_rust(&inferred, &root_pascal, &mut defs);
            if !matches!(inferred, InferredType::Object(_)) {
                defs.push(format!("pub type {root_pascal} = {root_ty};"));
            }
            Ok(defs.join("\n\n"))
        }
        CodegenTarget::Go => {
            let root_ty = emit_go(&inferred, &root_pascal, &mut defs);
            if !matches!(inferred, InferredType::Object(_)) {
                defs.push(format!("type {root_pascal} = {root_ty}"));
            }
            Ok(defs.join("\n\n"))
        }
        CodegenTarget::Python => {
            let root_ty = emit_python(&inferred, &root_pascal, &mut defs);
            if !matches!(inferred, InferredType::Object(_)) {
                defs.push(format!("{root_pascal} = {root_ty}"));
            }
            Ok(format!(
                "from dataclasses import dataclass\nfrom typing import Any, Optional\n\n{}",
                defs.join("\n\n")
            ))
        }
        CodegenTarget::JsonSchema => {
            let mut schema = to_json_schema(&inferred);
            if let Some(obj) = schema.as_object_mut() {
                obj.insert(
                    "$schema".to_string(),
                    Value::String("https://json-schema.org/draft/2020-12/schema".to_string()),
                );
                obj.insert("title".to_string(), Value::String(root_pascal));
            }
            serde_json::to_string_pretty(&schema)
                .map_err(|e| OgunError::Processing(format!("Failed to serialize schema: {e}")))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn generates_types_across_all_targets() {
        let sample = r#"[{"id":1,"name":"Ada","score":9.5,"meta":{"active":true}},{"id":2,"name":"Grace","score":10}]"#;
        let ts = json_to_types(sample, CodegenTarget::TypeScript, "UserList").unwrap();
        assert!(ts.contains("meta?:"));
        assert!(ts.contains("export type UserList = Array<"));

        let zod = json_to_types(sample, CodegenTarget::Zod, "User").unwrap();
        assert!(zod.contains("z.object({"));
        assert!(zod.contains(".optional()"));

        let rs = json_to_types(sample, CodegenTarget::Rust, "User").unwrap();
        assert!(rs.contains("pub meta: Option<"));

        let go = json_to_types(sample, CodegenTarget::Go, "User").unwrap();
        assert!(go.contains("omitempty"));

        let py = json_to_types(sample, CodegenTarget::Python, "User").unwrap();
        assert!(py.contains("@dataclass"));

        let schema = json_to_types(sample, CodegenTarget::JsonSchema, "User").unwrap();
        assert!(schema.contains("json-schema.org/draft/2020-12/schema"));
    }
}
