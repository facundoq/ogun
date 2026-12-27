use serde::{Deserialize, Serialize};
use unicode_segmentation::UnicodeSegmentation;

/// Length, grapheme, word, sentence, paragraph, line, byte, and timing statistics.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TextStats {
    /// Total Unicode scalar values.
    pub characters: usize,
    /// Unicode scalar values excluding whitespace.
    pub characters_no_spaces: usize,
    /// Extended grapheme cluster count.
    pub graphemes: usize,
    /// Word count using Unicode word boundaries.
    pub words: usize,
    /// Estimated sentence count.
    pub sentences: usize,
    /// Non-empty paragraph block count.
    pub paragraphs: usize,
    /// Total line count.
    pub lines: usize,
    /// UTF-8 byte length.
    pub bytes: usize,
    /// Estimated reading time in seconds (200 wpm).
    pub reading_time_seconds: u64,
    /// Estimated speaking time in seconds (130 wpm).
    pub speaking_time_seconds: u64,
}

/// Computes Unicode-aware text metrics and estimated reading/speaking times.
#[must_use]
pub fn analyze_text(text: &str) -> TextStats {
    let characters = text.chars().count();
    let characters_no_spaces = text.chars().filter(|c| !c.is_whitespace()).count();
    let graphemes = text.graphemes(true).count();
    let words = text.unicode_words().count();
    let sentences = text
        .unicode_sentences()
        .filter(|s| s.chars().any(|c| !c.is_whitespace()))
        .count();
    let paragraphs = text
        .split("\n\n")
        .filter(|p| p.chars().any(|c| !c.is_whitespace()))
        .count();
    let lines = if text.is_empty() {
        0
    } else {
        text.lines().count()
    };
    let bytes = text.len();

    // Standard averages: 200 WPM reading, 130 WPM speaking
    let reading_time_seconds = if words == 0 {
        0
    } else {
        ((words as f64 / 200.0) * 60.0).ceil() as u64
    };
    let speaking_time_seconds = if words == 0 {
        0
    } else {
        ((words as f64 / 130.0) * 60.0).ceil() as u64
    };

    TextStats {
        characters,
        characters_no_spaces,
        graphemes,
        words,
        sentences,
        paragraphs,
        lines,
        bytes,
        reading_time_seconds,
        speaking_time_seconds,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn counts_unicode_words_graphemes_and_sentences() {
        let s = "Hello, world! Café 🚀.\n\nSecond paragraph here.";
        let st = analyze_text(s);
        assert_eq!(st.words, 6);
        assert_eq!(st.sentences, 3);
        assert_eq!(st.paragraphs, 2);
        assert_eq!(st.lines, 3);
        assert!(st.reading_time_seconds >= 1);
    }
}
