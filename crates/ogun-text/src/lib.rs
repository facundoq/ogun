//! Text formatting, diffing, case conversion, regex, cron, line transforms, writing helpers, and stats.
//!
//! # Examples
//!
//! ```
//! use ogun_text::{CaseStyle, analyze_text, convert_text_case};
//!
//! assert_eq!(convert_text_case("hello world", CaseStyle::Snake), "hello_world");
//! let stats = analyze_text("one two three");
//! assert_eq!(stats.words, 3);
//! # Ok::<(), ogun_common::OgunError>(())
//! ```

/// Case-style conversion across naming conventions.
pub mod case;
/// Cron schedule explanation and next-run calculation.
pub mod cron;
/// Line-by-line unified diffing (Myers and Patience).
pub mod diff;
/// Pretty-printing and minification for JSON, YAML, XML, SQL, and CSV.
pub mod fmt;
/// Line sorting, deduplication, numbering, and find-and-replace.
pub mod lines;
/// Regular expression matching, capture inspection, and replacement.
pub mod regex_tool;
/// Character, grapheme, word, sentence, and reading-time statistics.
pub mod stats;
/// Lorem ipsum, mock JSON, slug/filename sanitization, diacritic stripping, and Markdown tables.
pub mod writing;

pub use case::{CaseStyle, convert_all_cases, convert_text_case};
pub use cron::{CronResult, inspect_cron};
pub use diff::{DiffAlgorithm, DiffLine, DiffResult, diff_texts};
pub use fmt::{FormatLanguage, FormatOptions, format_text};
pub use lines::{
    FindReplaceOptions, FindReplaceResult, LineOptions, LineSortMode, find_and_replace,
    transform_lines,
};
pub use regex_tool::{RegexMatch, RegexResult, test_regex};
pub use stats::{TextStats, analyze_text};
pub use writing::{
    LoremUnit, NormalizationForm, csv_to_markdown_table, format_markdown_table, generate_fake_json,
    generate_lorem, sanitize_filename, sanitize_slug, strip_diacritics,
};
