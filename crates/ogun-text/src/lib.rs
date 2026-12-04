pub mod case;
pub mod cron;
pub mod diff;
pub mod fmt;
pub mod lines;
pub mod regex_tool;
pub mod stats;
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
