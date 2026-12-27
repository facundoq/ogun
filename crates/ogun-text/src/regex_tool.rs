use ogun_common::{OgunError, Result};
use regex::RegexBuilder;
use regex_syntax::ast::{Ast, parse::Parser};
use serde::{Deserialize, Serialize};

/// Single numbered or named capture group span within a regex match.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegexCapture {
    /// Zero-based index of the item.
    pub index: usize,
    /// Named capture group label if present.
    pub name: Option<String>,
    /// Matched substring text.
    pub value: String,
    /// Inclusive byte start offset in the input.
    pub start: usize,
    /// Exclusive byte end offset in the input.
    pub end: usize,
}

/// Matched substring span and capture groups from a regex evaluation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegexMatch {
    /// Matched substring text.
    pub value: String,
    /// Inclusive byte start offset in the input.
    pub start: usize,
    /// Exclusive byte end offset in the input.
    pub end: usize,
    /// Capture groups recorded for this match.
    pub captures: Vec<RegexCapture>,
}

/// Match list, optional replacement output, and regex syntax explanation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegexResult {
    /// Total number of regex matches found.
    pub match_count: usize,
    /// Detailed match entries and captures.
    pub matches: Vec<RegexMatch>,
    /// Result text when a replacement template was supplied.
    pub replaced: Option<String>,
    /// Token-by-token human-readable pattern explanation.
    pub explanation: Vec<String>,
}

const MAX_REGEX_AST_DEPTH: usize = 64;
const MAX_REGEX_EXPLANATION_LINES: usize = 200;
const MAX_REGEX_MATCHES: usize = 10_000;

fn explain_ast(ast: &Ast, out: &mut Vec<String>, depth: usize) {
    if depth > MAX_REGEX_AST_DEPTH || out.len() >= MAX_REGEX_EXPLANATION_LINES {
        return;
    }
    match ast {
        Ast::Empty(_) => {}
        Ast::Flags(f) => out.push(format!("Flags: {:?}", f.flags)),
        Ast::Literal(l) => out.push(format!("Literal '{}'", l.c)),
        Ast::Dot(_) => out.push("Dot '.' — matches any character".to_string()),
        Ast::Assertion(a) => out.push(format!("Anchor/Assertion: {:?}", a.kind)),
        Ast::ClassUnicode(c) => out.push(format!("Unicode class {:?}", c.kind)),
        Ast::ClassPerl(c) => out.push(format!(
            "Shorthand class {:?}{}",
            c.kind,
            if c.negated { " (negated)" } else { "" }
        )),
        Ast::ClassBracketed(c) => out.push(format!(
            "Character set [...]{}",
            if c.negated { " (negated)" } else { "" }
        )),
        Ast::Repetition(r) => {
            out.push(format!("Repetition {:?} (greedy: {})", r.op.kind, r.greedy));
            explain_ast(&r.ast, out, depth + 1);
        }
        Ast::Group(g) => {
            out.push(format!("Group {:?}", g.kind));
            explain_ast(&g.ast, out, depth + 1);
        }
        Ast::Alternation(alt) => {
            out.push(format!("Alternation ({} branches)", alt.asts.len()));
            for sub in &alt.asts {
                explain_ast(sub, out, depth + 1);
            }
        }
        Ast::Concat(cat) => {
            for sub in &cat.asts {
                explain_ast(sub, out, depth + 1);
            }
        }
    }
}

/// Evaluates `pattern` with `flags` against `text` and optionally applies `replacement`.
pub fn test_regex(
    pattern: &str,
    flags: &str,
    text: &str,
    replacement: Option<&str>,
) -> Result<RegexResult> {
    if pattern.is_empty() {
        return Ok(RegexResult {
            match_count: 0,
            matches: Vec::new(),
            replaced: replacement.map(|_| text.to_string()),
            explanation: vec!["Empty pattern".to_string()],
        });
    }

    let mut builder = RegexBuilder::new(pattern);
    builder
        .size_limit(2 * 1024 * 1024)
        .dfa_size_limit(2 * 1024 * 1024);
    let mut global = true;
    for ch in flags.chars() {
        match ch {
            'i' => {
                builder.case_insensitive(true);
            }
            'm' => {
                builder.multi_line(true);
            }
            's' => {
                builder.dot_matches_new_line(true);
            }
            'x' => {
                builder.ignore_whitespace(true);
            }
            'g' => {
                global = true;
            }
            '1' => {
                global = false;
            }
            _ => {}
        }
    }

    let re = builder
        .build()
        .map_err(|e| OgunError::InvalidInput(format!("Invalid regex: {e}")))?;

    let mut explanation = Vec::new();
    if let Ok(ast) = Parser::new().parse(pattern) {
        explain_ast(&ast, &mut explanation, 0);
    }

    let cap_names: Vec<Option<String>> = re
        .capture_names()
        .map(|n| n.map(ToString::to_string))
        .collect();

    let mut matches = Vec::new();
    let iter = re.captures_iter(text);
    for caps in iter {
        let Some(full) = caps.get(0) else { continue };
        let mut captures = Vec::new();
        for (idx, name) in cap_names.iter().enumerate().skip(1) {
            if let Some(m) = caps.get(idx) {
                captures.push(RegexCapture {
                    index: idx,
                    name: name.clone(),
                    value: m.as_str().to_string(),
                    start: m.start(),
                    end: m.end(),
                });
            }
        }
        matches.push(RegexMatch {
            value: full.as_str().to_string(),
            start: full.start(),
            end: full.end(),
            captures,
        });
        if !global || matches.len() >= MAX_REGEX_MATCHES {
            break;
        }
    }

    let replaced = replacement.map(|rep| {
        if global {
            re.replace_all(text, rep).into_owned()
        } else {
            re.replace(text, rep).into_owned()
        }
    });

    Ok(RegexResult {
        match_count: matches.len(),
        matches,
        replaced,
        explanation,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_matches_captures_and_explanation() {
        let res = test_regex(
            r"(?P<user>[a-z]+)@(?P<domain>[a-z]+\.[a-z]+)",
            "gi",
            "Contact Alice@ogun.dev or bob@example.org",
            Some("$user [at] $domain"),
        )
        .unwrap();
        assert_eq!(res.match_count, 2);
        assert_eq!(res.matches[0].captures[0].name.as_deref(), Some("user"));
        assert_eq!(res.matches[0].captures[0].value, "Alice");
        assert!(res.replaced.unwrap().contains("Alice [at] ogun.dev"));
        assert!(!res.explanation.is_empty());
    }

    #[test]
    fn bounds_deeply_nested_regex_explanation() {
        let deep = format!("{}a{}", "(".repeat(120), ")".repeat(120));
        let res = test_regex(&deep, "g", "abc", None).unwrap();
        assert_eq!(res.match_count, 1);
        assert!(res.explanation.len() <= MAX_REGEX_EXPLANATION_LINES);
    }
}
