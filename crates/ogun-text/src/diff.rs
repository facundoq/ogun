use serde::{Deserialize, Serialize};
use similar::{Algorithm, ChangeTag, TextDiff};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DiffAlgorithm {
    #[default]
    Myers,
    Patience,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffLine {
    pub tag: String,
    pub left_line: Option<usize>,
    pub right_line: Option<usize>,
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffResult {
    pub unified: String,
    pub lines: Vec<DiffLine>,
    pub insertions: usize,
    pub deletions: usize,
    pub equal: usize,
}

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
