use serde::{Deserialize, Serialize};
use similar::{Algorithm, ChangeTag, TextDiff};

/// Line diff algorithm choice.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DiffAlgorithm {
    /// Standard Myers shortest-edit-script diff.
    #[default]
    Myers,
    /// Patience diff favoring unique anchor lines.
    Patience,
}

/// Single annotated line entry in a structured text diff.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffLine {
    /// Edit operation tag (`equal`, `insert`, or `delete`).
    pub tag: String,
    /// 1-based line number in the left input.
    pub left_line: Option<usize>,
    /// 1-based line number in the right input.
    pub right_line: Option<usize>,
    /// Text payload.
    pub text: String,
}

/// Unified diff string, per-line entries, and edit counts.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffResult {
    /// Formatted unified diff text.
    pub unified: String,
    /// Structured per-line diff entries.
    pub lines: Vec<DiffLine>,
    /// Total inserted line count.
    pub insertions: usize,
    /// Total deleted line count.
    pub deletions: usize,
    /// Total unchanged line count.
    pub equal: usize,
}

/// Computes a line-level diff between `left` and `right`.
#[must_use]
pub fn diff_texts(left: &str, right: &str, algo: DiffAlgorithm) -> DiffResult {
    let algorithm = match algo {
        DiffAlgorithm::Myers => Algorithm::Myers,
        DiffAlgorithm::Patience => Algorithm::Patience,
    };
    let diff = TextDiff::configure()
        .algorithm(algorithm)
        .diff_lines(left, right);

    let unified = diff
        .unified_diff()
        .context_radius(3)
        .header("before", "after")
        .to_string();

    let mut lines = Vec::new();
    let mut insertions = 0usize;
    let mut deletions = 0usize;
    let mut equal = 0usize;

    for change in diff.iter_all_changes() {
        let tag = match change.tag() {
            ChangeTag::Insert => {
                insertions += 1;
                "insert"
            }
            ChangeTag::Delete => {
                deletions += 1;
                "delete"
            }
            ChangeTag::Equal => {
                equal += 1;
                "equal"
            }
        };
        lines.push(DiffLine {
            tag: tag.to_string(),
            left_line: change.old_index().map(|i| i + 1),
            right_line: change.new_index().map(|i| i + 1),
            text: change.value().trim_end_matches('\n').to_string(),
        });
    }

    DiffResult {
        unified,
        lines,
        insertions,
        deletions,
        equal,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn computes_structured_and_unified_diffs() {
        let res = diff_texts("a\nb\nc\n", "a\nB\nc\nd\n", DiffAlgorithm::Myers);
        assert_eq!(res.deletions, 1);
        assert_eq!(res.insertions, 2);
        assert_eq!(res.equal, 2);
        assert!(res.unified.contains("-b"));
        assert!(res.unified.contains("+B"));
    }
}
