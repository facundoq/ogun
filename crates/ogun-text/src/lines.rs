use ogun_common::{OgunError, Result};
use rand::rngs::OsRng;
use rand::seq::SliceRandom;
use regex::RegexBuilder;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LineSortMode {
    #[default]
    None,
    Asc,
    Desc,
    Numeric,
    Length,
    Reverse,
    Shuffle,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LineOptions {
    #[serde(default)]
    pub trim: bool,
    #[serde(default)]
    pub remove_empty: bool,
    #[serde(default)]
    pub deduplicate: bool,
    #[serde(default)]
    pub case_insensitive_dedupe: bool,
    #[serde(default)]
    pub sort: LineSortMode,
    #[serde(default)]
    pub number_lines: bool,
}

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

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FindReplaceOptions {
    pub find: String,
    pub replace: String,
    #[serde(default)]
    pub is_regex: bool,
    #[serde(default)]
    pub case_insensitive: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FindReplaceResult {
    pub output: String,
    pub replacements: usize,
}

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
