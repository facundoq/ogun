//! Structured data, bibliography/citation, and document conversion engines.
//!
//! # Examples
//!
//! ```
//! use ogun_doc::{DataFormat, convert_structured_data};
//!
//! let out = convert_structured_data(br#"{"name":"ogun"}"#, DataFormat::Json, DataFormat::Yaml)?;
//! assert!(String::from_utf8_lossy(&out.bytes).contains("name: ogun"));
//! # Ok::<(), ogun_common::OgunError>(())
//! ```

/// BibTeX normalization, validation, and citation format conversions.
pub mod citations;
/// Conversions among plain text, Markdown, HTML, DOCX, and PDF documents.
pub mod document;
/// Conversions among CSV, TSV, JSON, YAML, TOML, XML, and XLSX data formats.
pub mod structured;

pub use citations::{
    BibValidationIssue, BibtexCleanResult, CitationFormat, clean_bibtex, convert_citations,
};
pub use document::{DocumentFormat, convert_document, docx_to_text, markdown_to_pdf, text_to_docx};
pub use structured::{DataFormat, convert_structured_data};
