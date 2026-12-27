use convert_case::{Case, Casing};
use ogun_common::{OgunError, Result};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// Supported text casing styles.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CaseStyle {
    /// UPPERCASE conversion.
    Upper,
    /// lowercase conversion.
    Lower,
    /// Title Case conversion.
    Title,
    /// Sentence case conversion.
    Sentence,
    /// camelCase conversion.
    Camel,
    /// PascalCase conversion.
    Pascal,
    /// snake_case conversion.
    Snake,
    /// kebab-case conversion.
    Kebab,
    /// CONSTANT_CASE conversion.
    Constant,
    /// dot.case conversion.
    Dot,
}

impl std::fmt::Display for CaseStyle {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let label = match self {
            Self::Upper => "upper",
            Self::Lower => "lower",
            Self::Title => "title",
            Self::Sentence => "sentence",
            Self::Camel => "camel",
            Self::Pascal => "pascal",
            Self::Snake => "snake",
            Self::Kebab => "kebab",
            Self::Constant => "constant",
            Self::Dot => "dot",
        };
        f.write_str(label)
    }
}

impl std::str::FromStr for CaseStyle {
    type Err = OgunError;

    fn from_str(s: &str) -> Result<Self> {
        match s.trim().to_ascii_lowercase().as_str() {
            "upper" | "uppercase" => Ok(Self::Upper),
            "lower" | "lowercase" => Ok(Self::Lower),
            "title" | "titlecase" => Ok(Self::Title),
            "sentence" | "sentencecase" => Ok(Self::Sentence),
            "camel" | "camelcase" => Ok(Self::Camel),
            "pascal" | "pascalcase" => Ok(Self::Pascal),
            "snake" | "snake_case" => Ok(Self::Snake),
            "kebab" | "kebab-case" => Ok(Self::Kebab),
            "constant" | "constant_case" | "screaming" => Ok(Self::Constant),
            "dot" | "dot.case" => Ok(Self::Dot),
            other => Err(OgunError::InvalidInput(format!(
                "Unknown case style '{other}'"
            ))),
        }
    }
}

fn to_sentence_case(input: &str) -> String {
    let lower = input.to_lowercase();
    let mut out = String::with_capacity(lower.len());
    let mut capitalize_next = true;
    for ch in lower.chars() {
        if capitalize_next && ch.is_alphabetic() {
            for up in ch.to_uppercase() {
                out.push(up);
            }
            capitalize_next = false;
        } else {
            out.push(ch);
            if matches!(ch, '.' | '!' | '?' | '\n') {
                capitalize_next = true;
            }
        }
    }
    out
}

/// Converts `input` into the specified casing style.
#[must_use]
pub fn convert_text_case(input: &str, style: CaseStyle) -> String {
    match style {
        CaseStyle::Upper => input.to_uppercase(),
        CaseStyle::Lower => input.to_lowercase(),
        CaseStyle::Title => input.to_case(Case::Title),
        CaseStyle::Sentence => to_sentence_case(input),
        CaseStyle::Camel => input.to_case(Case::Camel),
        CaseStyle::Pascal => input.to_case(Case::Pascal),
        CaseStyle::Snake => input.to_case(Case::Snake),
        CaseStyle::Kebab => input.to_case(Case::Kebab),
        CaseStyle::Constant => input.to_case(Case::Constant),
        CaseStyle::Dot => input.to_case(Case::Snake).replace('_', "."),
    }
}

/// Returns `input` converted into every supported casing style keyed by style name.
#[must_use]
pub fn convert_all_cases(input: &str) -> BTreeMap<String, String> {
    let mut map = BTreeMap::new();
    for (name, style) in [
        ("uppercase", CaseStyle::Upper),
        ("lowercase", CaseStyle::Lower),
        ("titleCase", CaseStyle::Title),
        ("sentenceCase", CaseStyle::Sentence),
        ("camelCase", CaseStyle::Camel),
        ("pascalCase", CaseStyle::Pascal),
        ("snakeCase", CaseStyle::Snake),
        ("kebabCase", CaseStyle::Kebab),
        ("constantCase", CaseStyle::Constant),
        ("dotCase", CaseStyle::Dot),
    ] {
        map.insert(name.to_string(), convert_text_case(input, style));
    }
    map
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_all_case_styles() {
        assert_eq!(
            convert_text_case("hello world_example", CaseStyle::Camel),
            "helloWorldExample"
        );
        assert_eq!(
            convert_text_case("helloWorldExample", CaseStyle::Snake),
            "hello_world_example"
        );
        assert_eq!(
            convert_text_case("helloWorldExample", CaseStyle::Kebab),
            "hello-world-example"
        );
        assert_eq!(
            convert_text_case("helloWorldExample", CaseStyle::Constant),
            "HELLO_WORLD_EXAMPLE"
        );
        assert_eq!(
            convert_text_case("HELLO. WORLD!", CaseStyle::Sentence),
            "Hello. World!"
        );
    }
}
