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
/// JSON structural type inference and code generation (TS, Zod, Rust, Go, Python, JSON Schema).
pub mod codegen;
/// Conversions among plain text, Markdown, HTML, DOCX, and PDF documents.
pub mod document;
/// JSONPath querying and nested JSON-to-CSV flattening utilities.
pub mod explorer;
/// Conversions among CSV, TSV, JSON, YAML, TOML, XML, and XLSX data formats.
pub mod structured;

/// Structured multi-sheet workbook and table inspector (XLSX, XLS, XLSB, ODS, FODS, CSV, JSON, YAML, TOML, XML).
pub mod workbook;

pub use citations::{
    BibValidationIssue, BibtexCleanResult, CitationFormat, clean_bibtex, convert_citations,
};
pub use codegen::{CodegenTarget, json_to_types};
pub use document::{DocumentFormat, convert_document, docx_to_text, markdown_to_pdf, text_to_docx};
pub use explorer::{JsonPathResult, flatten_json_to_csv, query_jsonpath};
pub use structured::{DataFormat, convert_structured_data};
pub use workbook::{CellKind, CellView, MergedRegion, SheetView, WorkbookView, inspect_workbook};
