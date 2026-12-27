use ogun_common::{OgunError, Result};
use rand::rngs::OsRng;
use rand::seq::SliceRandom;
use regex::RegexBuilder;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

/// Ordering transformation applied by [`transform_lines`].
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LineSortMode {
    /// Preserve original line order.
    #[default]
    None,
    /// Sort ascending lexicographically.
    Asc,
    /// Sort descending lexicographically.
    Desc,
    /// Sort by leading numeric value.
    Numeric,
    /// Sort by character length.
    Length,
    /// Reverse line order.
    Reverse,
    /// Randomly shuffle line order.
    Shuffle,
}

/// Options controlling line filtering, deduplication, sorting, and numbering.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LineOptions {
    /// Trim leading and trailing whitespace on each line.
    #[serde(default)]
    pub trim: bool,
    /// Drop blank lines after optional trimming.
    #[serde(default)]
    pub remove_empty: bool,
    /// Remove duplicate lines preserving first occurrence.
    #[serde(default)]
    pub deduplicate: bool,
    /// Compare lines case-insensitively during deduplication.
    #[serde(default)]
    pub case_insensitive_dedupe: bool,
    /// Line sorting strategy.
    #[serde(default)]
    pub sort: LineSortMode,
    /// Prefix each output line with its 1-based line number.
    #[serde(default)]
    pub number_lines: bool,
}

/// Applies trimming, filtering, deduplication, sorting, and numbering to text lines.
#[must_use]
pub fn transform_lines(input: &str, opts: &LineOptions) -> String {
    let mut lines: Vec<String> = input.lines().map(ToString::to_string).collect();

    if opts.trim {
        lines = lines.into_iter().map(|l| l.trim().to_string()).collect();
    }
    if opts.remove_empty {
        lines.retain(|l| !l.is_empty());
    }
    if opts.deduplicate {
        let mut seen = HashSet::new();
        lines.retain(|l| {
            let key = if opts.case_insensitive_dedupe {
                l.to_lowercase()
            } else {
                l.clone()
            };
            seen.insert(key)
        });
    }

    match opts.sort {
        LineSortMode::None => {}
        LineSortMode::Asc => lines.sort(),
        LineSortMode::Desc => {
            lines.sort();
            lines.reverse();
        }
        LineSortMode::Numeric => {
            lines.sort_by(|a, b| {
                let fa = a.trim().parse::<f64>().unwrap_or(f64::INFINITY);
                let fb = b.trim().parse::<f64>().unwrap_or(f64::INFINITY);
                fa.total_cmp(&fb).then_with(|| a.cmp(b))
            });
        }
        LineSortMode::Length => {
            lines.sort_by(|a, b| {
                a.chars()
                    .count()
                    .cmp(&b.chars().count())
                    .then_with(|| a.cmp(b))
            });
        }
        LineSortMode::Reverse => lines.reverse(),
        LineSortMode::Shuffle => {
            let mut rng = OsRng;
            lines.shuffle(&mut rng);
        }
    }

    if opts.number_lines {
        lines = lines
            .into_iter()
            .enumerate()
            .map(|(i, l)| format!("{}: {l}", i + 1))
            .collect();
    }

    lines.join("\n")
}

/// Parameters for literal or regex search-and-replace.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FindReplaceOptions {
    /// Literal search string or regex pattern.
    pub find: String,
    /// Replacement text.
    pub replace: String,
    /// Interpret `find` as a regular expression.
    #[serde(default)]
    pub is_regex: bool,
    /// Perform case-insensitive matching.
    #[serde(default)]
    pub case_insensitive: bool,
}

/// Transformed output text and replacement count.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FindReplaceResult {
    /// Resulting text after applying replacements.
    pub output: String,
    /// Number of matches replaced.
    pub replacements: usize,
}

/// Replaces occurrences matching `opts` and returns the updated text and match count.
pub fn find_and_replace(input: &str, opts: &FindReplaceOptions) -> Result<FindReplaceResult> {
    if opts.find.is_empty() {
        return Ok(FindReplaceResult {
            output: input.to_string(),
            replacements: 0,
        });
    }

    let pattern = if opts.is_regex {
        opts.find.clone()
    } else {
        regex::escape(&opts.find)
    };

    let re = RegexBuilder::new(&pattern)
        .size_limit(2 * 1024 * 1024)
        .dfa_size_limit(2 * 1024 * 1024)
        .case_insensitive(opts.case_insensitive)
        .build()
        .map_err(|e| OgunError::InvalidInput(format!("Invalid search regex: {e}")))?;

    let replacements = re.find_iter(input).count();
    let output = if opts.is_regex {
        re.replace_all(input, opts.replace.as_str()).into_owned()
    } else {
        re.replace_all(input, regex::NoExpand(opts.replace.as_str()))
            .into_owned()
    };

    Ok(FindReplaceResult {
        output,
        replacements,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn deduplicates_and_sorts_lines() {
        let out = transform_lines(
            "  banana \napple\n\nbanana\ncherry\n",
            &LineOptions {
                trim: true,
                remove_empty: true,
                deduplicate: true,
                sort: LineSortMode::Asc,
                ..Default::default()
            },
        );
        assert_eq!(out, "apple\nbanana\ncherry");
    }

    #[test]
    fn batch_find_and_replace_works() {
        let res = find_and_replace(
            "foo 123 bar 456",
            &FindReplaceOptions {
                find: r"\d+".to_string(),
                replace: "NUM".to_string(),
                is_regex: true,
                case_insensitive: false,
            },
        )
        .unwrap();
        assert_eq!(res.replacements, 2);
        assert_eq!(res.output, "foo NUM bar NUM");
    }
}
