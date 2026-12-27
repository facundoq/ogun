//! Shared error types, cooperative progress reporting, and structured outputs used across
//! all pure-Rust Ogun crates, the CLI, WASM bindings, and the mobile native FFI bridge.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fmt;
use thiserror::Error;

/// Unified error type shared across all pure-Rust core crates, CLI, and WASM bindings.
///
/// # Examples
///
/// ```
/// use ogun_common::{OgunError, Result};
///
/// fn parse_non_empty(input: &str) -> Result<&str> {
///     if input.is_empty() {
///         return Err(OgunError::InvalidInput("empty input".to_string()));
///     }
///     Ok(input)
/// }
///
/// assert_eq!(parse_non_empty("ogun")?, "ogun");
/// # Ok::<(), OgunError>(())
/// ```
#[derive(Debug, Error, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "code", content = "message")]
#[non_exhaustive]
pub enum OgunError {
    /// Caller supplied invalid or malformed input.
    #[error("Invalid input: {0}")]
    InvalidInput(String),
    /// Requested input or output format is not supported by this operation.
    #[error("Unsupported format: {0}")]
    UnsupportedFormat(String),
    /// Operation was cancelled cooperatively via [`ProgressSink`].
    #[error("Operation cancelled")]
    Cancelled,
    /// Processing failed after input validation succeeded.
    #[error("Processing failed: {0}")]
    Processing(String),
    /// Underlying filesystem or stream I/O error.
    #[error("I/O error: {0}")]
    Io(String),
}

impl From<std::io::Error> for OgunError {
    fn from(err: std::io::Error) -> Self {
        Self::Io(err.to_string())
    }
}

/// Convenience result alias returning [`OgunError`] on failure.
pub type Result<T> = std::result::Result<T, OgunError>;

/// Structured progress update emitted by long-running operations.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Progress {
    /// Completed work units so far.
    pub current: u64,
    /// Total work units expected, when known.
    pub total: Option<u64>,
    /// Human-readable label for the active processing stage.
    pub stage: String,
}

impl Progress {
    /// Creates a new progress update snapshot.
    #[must_use]
    pub fn new(current: u64, total: Option<u64>, stage: impl Into<String>) -> Self {
        Self {
            current,
            total,
            stage: stage.into(),
        }
    }

    /// Returns completion ratio clamped to `0.0..=1.0`, or `None` when total is unknown.
    #[must_use]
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
    /// Reports a progress update and returns `false` if the caller requests cancellation.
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

impl<F> fmt::Debug for FnProgress<F> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_tuple("FnProgress").field(&"<closure>").finish()
    }
}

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
    /// Primary typed result payload.
    pub data: T,
    /// Additional structured metrics and metadata emitted by the tool.
    #[serde(default)]
    pub stats: BTreeMap<String, serde_json::Value>,
}

impl<T> ToolOutput<T> {
    /// Wraps a result payload with an empty statistics map.
    #[must_use]
    pub fn new(data: T) -> Self {
        Self {
            data,
            stats: BTreeMap::new(),
        }
    }

    /// Inserts a named statistic entry and returns the updated output.
    #[must_use]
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
    /// Raw encoded output bytes (skipped during JSON metadata serialization).
    #[serde(skip_serializing)]
    pub bytes: Vec<u8>,
    /// MIME media type describing `bytes`.
    pub mime_type: String,
    /// Recommended file extension without a leading dot.
    pub suggested_ext: String,
    /// Additional structured metrics and metadata emitted by the tool.
    #[serde(default)]
    pub stats: BTreeMap<String, serde_json::Value>,
}

impl BinaryOutput {
    /// Creates a new binary output artifact and records `outputBytes` in `stats`.
    #[must_use]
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

    /// Inserts a named statistic entry and returns the updated artifact.
    #[must_use]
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

    #[test]
    fn core_types_are_send_and_sync() {
        fn assert_send_sync<T: Send + Sync>() {}
        assert_send_sync::<OgunError>();
        assert_send_sync::<Progress>();
        assert_send_sync::<NoopProgress>();
        assert_send_sync::<ToolOutput<String>>();
        assert_send_sync::<BinaryOutput>();
    }
}
