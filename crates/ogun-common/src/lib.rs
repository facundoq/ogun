use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use thiserror::Error;

/// Unified error type shared across all pure-Rust core crates, CLI, and WASM bindings.
#[derive(Debug, Error, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "code", content = "message")]
pub enum OgunError {
    #[error("Invalid input: {0}")]
    InvalidInput(String),
    #[error("Unsupported format: {0}")]
    UnsupportedFormat(String),
    #[error("Operation cancelled")]
    Cancelled,
    #[error("Processing failed: {0}")]
    Processing(String),
    #[error("I/O error: {0}")]
    Io(String),
}

impl From<std::io::Error> for OgunError {
    fn from(err: std::io::Error) -> Self {
        Self::Io(err.to_string())
    }
}

pub type Result<T> = std::result::Result<T, OgunError>;

/// Structured progress update emitted by long-running operations.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Progress {
    pub current: u64,
    pub total: Option<u64>,
    pub stage: String,
}

impl Progress {
    pub fn new(current: u64, total: Option<u64>, stage: impl Into<String>) -> Self {
        Self {
            current,
            total,
            stage: stage.into(),
        }
    }

    pub fn fraction(&self) -> Option<f64> {
        let total = self.total?;
        if total == 0 {
            return Some(1.0);
        }
        Some((self.current as f64 / total as f64).clamp(0.0, 1.0))
    }
}

/// Sink for reporting progress and polling cooperative cancellation.
/// Return `false` to cancel an in-flight operation cleanly.
pub trait ProgressSink {
    fn report(&mut self, progress: Progress) -> bool;

    /// Helper that reports progress and returns `Err(OgunError::Cancelled)` if cancelled.
    fn check(&mut self, current: u64, total: Option<u64>, stage: &str) -> Result<()> {
        if self.report(Progress::new(current, total, stage)) {
            Ok(())
        } else {
            Err(OgunError::Cancelled)
        }
    }
}

/// A progress sink that ignores updates and never cancels.
#[derive(Debug, Default, Clone, Copy)]
pub struct NoopProgress;

impl ProgressSink for NoopProgress {
    fn report(&mut self, _progress: Progress) -> bool {
        true
    }
}

/// Closure adapter implementing [`ProgressSink`].
pub struct FnProgress<F>(pub F);

impl<F> ProgressSink for FnProgress<F>
where
    F: FnMut(Progress) -> bool,
{
    fn report(&mut self, progress: Progress) -> bool {
        (self.0)(progress)
    }
}

/// Standard wrapper for structured tool results with arbitrary stats metadata.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ToolOutput<T> {
    pub data: T,
    #[serde(default)]
    pub stats: BTreeMap<String, serde_json::Value>,
}

impl<T> ToolOutput<T> {
    pub fn new(data: T) -> Self {
        Self {
            data,
            stats: BTreeMap::new(),
        }
    }

    pub fn with_stat(
        mut self,
        key: impl Into<String>,
        value: impl Into<serde_json::Value>,
    ) -> Self {
        self.stats.insert(key.into(), value.into());
        self
    }
}

/// Standard binary artifact returned by media, archive, document, and encryption tools.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct BinaryOutput {
    #[serde(skip_serializing)]
    pub bytes: Vec<u8>,
    pub mime_type: String,
    pub suggested_ext: String,
    #[serde(default)]
    pub stats: BTreeMap<String, serde_json::Value>,
}

impl BinaryOutput {
    pub fn new(
        bytes: Vec<u8>,
        mime_type: impl Into<String>,
        suggested_ext: impl Into<String>,
    ) -> Self {
        let len = bytes.len();
        let mut stats = BTreeMap::new();
        stats.insert("outputBytes".to_string(), serde_json::json!(len));
        Self {
            bytes,
            mime_type: mime_type.into(),
            suggested_ext: suggested_ext.into(),
            stats,
        }
    }

    pub fn with_stat(
        mut self,
        key: impl Into<String>,
        value: impl Into<serde_json::Value>,
    ) -> Self {
        self.stats.insert(key.into(), value.into());
        self
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn error_serialization_is_structured() {
        let err = OgunError::InvalidInput("empty buffer".to_string());
        let json = serde_json::to_string(&err).unwrap();
        assert_eq!(json, r#"{"code":"InvalidInput","message":"empty buffer"}"#);

        let cancelled = OgunError::Cancelled;
        let json_c = serde_json::to_string(&cancelled).unwrap();
        assert_eq!(json_c, r#"{"code":"Cancelled"}"#);

        let roundtrip: OgunError = serde_json::from_str(&json).unwrap();
        assert_eq!(roundtrip, err);
    }

    #[test]
    fn io_error_converts_cleanly() {
        let io_err = std::io::Error::new(std::io::ErrorKind::UnexpectedEof, "truncated");
        let ogun_err: OgunError = io_err.into();
        assert!(matches!(ogun_err, OgunError::Io(msg) if msg.contains("truncated")));
    }

    #[test]
    fn fn_progress_cancels_when_callback_returns_false() {
        let mut seen = Vec::new();
        let mut sink = FnProgress(|p: Progress| {
            seen.push(p.current);
            p.current < 2
        });

        assert!(sink.check(0, Some(5), "init").is_ok());
        assert!(sink.check(1, Some(5), "work").is_ok());
        let res = sink.check(2, Some(5), "work");
        assert_eq!(res, Err(OgunError::Cancelled));
        assert_eq!(seen, vec![0, 1, 2]);
    }

    #[test]
    fn noop_progress_and_outputs_work() {
        let mut noop = NoopProgress;
        assert!(noop.check(10, Some(10), "done").is_ok());

        let p = Progress::new(50, Some(200), "hashing");
        assert_eq!(p.fraction(), Some(0.25));

        let out = ToolOutput::new("ok").with_stat("items", 3);
        assert_eq!(out.data, "ok");
        assert_eq!(out.stats["items"], serde_json::json!(3));

        let bin = BinaryOutput::new(vec![1, 2, 3], "image/gif", "gif").with_stat("frames", 12);
        assert_eq!(bin.bytes.len(), 3);
        assert_eq!(bin.stats["outputBytes"], serde_json::json!(3));
        assert_eq!(bin.stats["frames"], serde_json::json!(12));
    }
}
