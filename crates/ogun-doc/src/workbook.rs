use calamine::{Data, Dimensions, Reader, Sheets, open_workbook_auto_from_rs};
use ogun_common::{OgunError, Result};
use quick_xml::{Reader as XmlReader, events::Event};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeSet;
use std::io::Cursor;

/// Maximum number of sheets extracted from a single workbook.
const MAX_SHEETS: usize = 100;
/// Maximum number of rows extracted per sheet.
const MAX_ROWS_PER_SHEET: usize = 50_000;
/// Maximum number of columns extracted per sheet.
const MAX_COLS_PER_SHEET: usize = 500;
/// Maximum total cell count extracted across all sheets.
const MAX_TOTAL_CELLS: usize = 500_000;
/// Maximum repetition count expanded from ODS/FODS repeat attributes.
const MAX_ODS_REPEAT: usize = 1_000;
/// Maximum XML nesting depth when parsing generic XML tables.
const MAX_XML_DEPTH: usize = 128;

/// Semantic kind of a parsed spreadsheet cell.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CellKind {
    /// Blank or missing cell.
    Empty,
    /// Text string cell.
    Text,
    /// Numeric value cell (integer or floating-point).
    Number,
    /// Boolean cell (`TRUE` / `FALSE`).
    Bool,
    /// Date, datetime, or duration cell.
    Date,
    /// Formula error cell (e.g. `#DIV/0!`, `#REF!`).
    Error,
}

/// A single cell inside a parsed worksheet grid.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CellView {
    /// Human-readable display representation.
    pub display: String,
    /// Semantic cell type.
    pub kind: CellKind,
    /// Optional raw numeric value for sorting and summary statistics.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub numeric: Option<f64>,
    /// Optional raw formula string (prefixed with `=`).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub formula: Option<String>,
}

impl CellView {
    fn empty() -> Self {
        Self {
            display: String::new(),
            kind: CellKind::Empty,
            numeric: None,
            formula: None,
        }
    }

    fn text(s: String) -> Self {
        if s.is_empty() {
            Self::empty()
        } else {
            Self {
                display: s,
                kind: CellKind::Text,
                numeric: None,
                formula: None,
            }
        }
    }

    fn from_scalar_str(raw: &str) -> Self {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            return Self::empty();
        }
        if trimmed.eq_ignore_ascii_case("true") {
            return Self {
                display: "TRUE".to_string(),
                kind: CellKind::Bool,
                numeric: None,
                formula: None,
            };
        }
        if trimmed.eq_ignore_ascii_case("false") {
            return Self {
                display: "FALSE".to_string(),
                kind: CellKind::Bool,
                numeric: None,
                formula: None,
            };
        }
        if let Ok(i) = trimmed.parse::<i64>() {
            return Self {
                display: trimmed.to_string(),
                kind: CellKind::Number,
                numeric: Some(i as f64),
                formula: None,
            };
        }
        if let Ok(f) = trimmed.parse::<f64>()
            && f.is_finite()
            && !trimmed.starts_with("0x")
            && !trimmed.starts_with("0X")
        {
            return Self {
                display: raw.to_string(),
                kind: CellKind::Number,
                numeric: Some(f),
                formula: None,
            };
        }
        Self {
            display: raw.to_string(),
            kind: CellKind::Text,
            numeric: None,
            formula: None,
        }
    }
}

/// Rectangular merged cell region using 0-based inclusive row/column indices.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MergedRegion {
    /// Starting 0-based row index (inclusive).
    pub start_row: usize,
    /// Starting 0-based column index (inclusive).
    pub start_col: usize,
    /// Ending 0-based row index (inclusive).
    pub end_row: usize,
    /// Ending 0-based column index (inclusive).
    pub end_col: usize,
}

/// Parsed representation of a single worksheet or tabular section.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SheetView {
    /// Worksheet tab name.
    pub name: String,
    /// Total rows present in this extracted sheet slice.
    pub row_count: usize,
    /// Maximum column count present across rows in this sheet.
    pub col_count: usize,
    /// Row-major cell matrix.
    pub rows: Vec<Vec<CellView>>,
    /// Merged cell ranges relative to `rows`.
    pub merged_regions: Vec<MergedRegion>,
    /// True if row/column/cell limits truncated this sheet.
    pub truncated: bool,
}

/// Parsed multi-sheet workbook or structured table document.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkbookView {
    /// Canonical lowercase format identifier (e.g. `xlsx`, `ods`, `csv`).
    pub format: String,
    /// Human-readable format label.
    pub format_label: String,
    /// Extracted worksheets in workbook order.
    pub sheets: Vec<SheetView>,
    /// Total number of sheets reported by the source workbook.
    pub total_sheets: usize,
    /// Names of all extracted sheets.
    pub sheet_names: Vec<String>,
    /// True if sheet, row, column, or cell safety caps truncated output.
    pub truncated: bool,
}

fn format_float(v: f64) -> String {
    if !v.is_finite() {
        return v.to_string();
    }
    if v == 0.0 {
        return "0".to_string();
    }
    if v.fract() == 0.0 && v.abs() < 1e15 {
        return format!("{v:.0}");
    }
    let s = format!("{v:.10}");
    s.trim_end_matches('0').trim_end_matches('.').to_string()
}

fn format_duration_days(days: f64) -> String {
    let total_secs = (days * 86_400.0).round() as i64;
    let sign = if total_secs < 0 { "-" } else { "" };
    let abs = total_secs.unsigned_abs();
    let hours = abs / 3_600;
    let mins = (abs % 3_600) / 60;
    let secs = abs % 60;
    format!("{sign}{hours}:{mins:02}:{secs:02}")
}

fn format_calamine_cell(data: &Data) -> CellView {
    match data {
        Data::Empty => CellView::empty(),
        Data::String(s) => CellView::text(s.clone()),
        Data::Int(v) => CellView {
            display: v.to_string(),
            kind: CellKind::Number,
            numeric: Some(*v as f64),
            formula: None,
        },
        Data::Float(v) => CellView {
            display: format_float(*v),
            kind: CellKind::Number,
            numeric: if v.is_finite() { Some(*v) } else { None },
            formula: None,
        },
        Data::Bool(b) => CellView {
            display: if *b {
                "TRUE".to_string()
            } else {
                "FALSE".to_string()
            },
            kind: CellKind::Bool,
            numeric: None,
            formula: None,
        },
        Data::DateTime(dt) => {
            let display = if dt.is_duration() {
                format_duration_days(dt.as_f64())
            } else {
                let (y, m, d, hh, mm, ss, _ms) = dt.to_ymd_hms_milli();
                if hh == 0 && mm == 0 && ss == 0 {
                    format!("{y:04}-{m:02}-{d:02}")
                } else {
                    format!("{y:04}-{m:02}-{d:02} {hh:02}:{mm:02}:{ss:02}")
                }
            };
            CellView {
                display,
                kind: CellKind::Date,
                numeric: Some(dt.as_f64()),
                formula: None,
            }
        }
        Data::DateTimeIso(s) | Data::DurationIso(s) => CellView {
            display: s.clone(),
            kind: CellKind::Date,
            numeric: None,
            formula: None,
        },
        Data::Error(e) => CellView {
            display: format!("{e}"),
            kind: CellKind::Error,
            numeric: None,
            formula: None,
        },
    }
}

fn format_formula_str(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    if trimmed.starts_with('=') {
        Some(trimmed.to_string())
    } else {
        Some(format!("={trimmed}"))
    }
}

fn file_extension(filename: &str) -> String {
    filename
        .rsplit('.')
        .next()
        .filter(|_| filename.contains('.'))
        .map(|s| s.trim().to_ascii_lowercase())
        .unwrap_or_default()
}

fn is_ole2_magic(bytes: &[u8]) -> bool {
    bytes.len() >= 8 && bytes[..8] == [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]
}

fn is_zip_magic(bytes: &[u8]) -> bool {
    bytes.len() >= 4
        && bytes[0] == 0x50
        && bytes[1] == 0x4B
        && matches!(bytes[2], 0x03 | 0x05 | 0x07)
}

fn strip_utf8_bom(bytes: &[u8]) -> &[u8] {
    bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(bytes)
}

fn normalize_merged_region(
    dim: Dimensions,
    start_r: u32,
    start_c: u32,
    row_count: usize,
    col_count: usize,
) -> Option<MergedRegion> {
    if row_count == 0 || col_count == 0 {
        return None;
    }
    let sr = (dim.start.0.saturating_sub(start_r)) as usize;
    let sc = (dim.start.1.saturating_sub(start_c)) as usize;
    let er = ((dim.end.0.saturating_sub(start_r)) as usize).min(row_count.saturating_sub(1));
    let ec = ((dim.end.1.saturating_sub(start_c)) as usize).min(col_count.saturating_sub(1));
    if sr > er || sc > ec || (sr == er && sc == ec) {
        return None;
    }
    Some(MergedRegion {
        start_row: sr,
        start_col: sc,
        end_row: er,
        end_col: ec,
    })
}

fn parse_calamine_workbook(bytes: &[u8], ext: &str) -> Result<WorkbookView> {
    let mut wb = open_workbook_auto_from_rs(Cursor::new(bytes))
        .map_err(|e| OgunError::UnsupportedFormat(format!("Failed to read spreadsheet: {e}")))?;

    let (format, format_label) = match &wb {
        Sheets::Xlsx(_) => {
            let f = match ext {
                "xlsm" | "xlam" | "xltx" | "xltm" => ext,
                _ => "xlsx",
            };
            let label = match f {
                "xlsm" => "Excel Macro-Enabled Workbook (.xlsm)",
                "xlam" => "Excel Add-In (.xlam)",
                "xltx" => "Excel Template (.xltx)",
                "xltm" => "Excel Macro Template (.xltm)",
                _ => "Excel Workbook (.xlsx)",
            };
            (f.to_string(), label.to_string())
        }
        Sheets::Xlsb(_) => (
            "xlsb".to_string(),
            "Excel Binary Workbook (.xlsb)".to_string(),
        ),
        Sheets::Xls(_) => {
            let f = if ext == "xla" { "xla" } else { "xls" };
            (f.to_string(), format!("Legacy Excel Workbook (.{f})"))
        }
        Sheets::Ods(_) => (
            "ods".to_string(),
            "OpenDocument Spreadsheet (.ods)".to_string(),
        ),
    };

    let all_names = wb.sheet_names();
    let total_sheets = all_names.len();
    let mut truncated = total_sheets > MAX_SHEETS;
    let mut remaining_cells = MAX_TOTAL_CELLS;
    let mut sheets = Vec::new();
    let mut sheet_names = Vec::new();

    for name in all_names.into_iter().take(MAX_SHEETS) {
        if remaining_cells == 0 {
            truncated = true;
            break;
        }
        let range = wb
            .worksheet_range(&name)
            .map_err(|e| OgunError::Processing(format!("Failed to read sheet '{name}': {e}")))?;
        let formulas = wb.worksheet_formula(&name).ok();
        let (start_r, start_c) = range.start().unwrap_or((0, 0));
        let (f_start_r, f_start_c) = formulas
            .as_ref()
            .and_then(calamine::Range::start)
            .unwrap_or((0, 0));

        let mut sheet_truncated = false;
        let mut rows = Vec::new();
        let mut max_cols = 0usize;

        let raw_row_count = range.height();
        if raw_row_count > MAX_ROWS_PER_SHEET {
            sheet_truncated = true;
            truncated = true;
        }

        for (ri, raw_row) in range.rows().enumerate() {
            if ri >= MAX_ROWS_PER_SHEET || remaining_cells == 0 {
                sheet_truncated = true;
                truncated = true;
                break;
            }
            if raw_row.len() > MAX_COLS_PER_SHEET {
                sheet_truncated = true;
                truncated = true;
            }
            let take_cols = raw_row.len().min(MAX_COLS_PER_SHEET).min(remaining_cells);
            if take_cols < raw_row.len().min(MAX_COLS_PER_SHEET) {
                sheet_truncated = true;
                truncated = true;
            }
            let mut row_cells = Vec::with_capacity(take_cols);
            for (ci, data) in raw_row.iter().take(take_cols).enumerate() {
                let mut cell = format_calamine_cell(data);
                if let Some(ref f_range) = formulas {
                    let abs_r = start_r.saturating_add(ri as u32);
                    let abs_c = start_c.saturating_add(ci as u32);
                    if abs_r >= f_start_r && abs_c >= f_start_c {
                        let fr = (abs_r - f_start_r) as usize;
                        let fc = (abs_c - f_start_c) as usize;
                        if let Some(f_str) = f_range.get((fr, fc)) {
                            cell.formula = format_formula_str(f_str);
                        }
                    }
                }
                row_cells.push(cell);
            }
            max_cols = max_cols.max(row_cells.len());
            remaining_cells = remaining_cells.saturating_sub(row_cells.len());
            rows.push(row_cells);
        }

        let raw_merges: Vec<Dimensions> = match &mut wb {
            Sheets::Xlsx(xlsx) => xlsx
                .worksheet_merge_cells(&name)
                .and_then(std::result::Result::ok)
                .unwrap_or_default(),
            Sheets::Xls(xls) => xls.worksheet_merge_cells(&name).unwrap_or_default(),
            Sheets::Xlsb(_) | Sheets::Ods(_) => Vec::new(),
        };

        let merged_regions = raw_merges
            .into_iter()
            .filter_map(|dim| normalize_merged_region(dim, start_r, start_c, rows.len(), max_cols))
            .collect();

        sheet_names.push(name.clone());
        sheets.push(SheetView {
            name,
            row_count: rows.len(),
            col_count: max_cols,
            rows,
            merged_regions,
            truncated: sheet_truncated,
        });
    }

    Ok(WorkbookView {
        format,
        format_label,
        sheets,
        total_sheets,
        sheet_names,
        truncated,
    })
}

fn local_xml_name(raw: &[u8]) -> &[u8] {
    match raw.iter().rposition(|&b| b == b':') {
        Some(idx) => &raw[idx + 1..],
        None => raw,
    }
}

fn xml_attr_val(e: &quick_xml::events::BytesStart<'_>, target: &[u8]) -> Option<String> {
    for attr in e.attributes().flatten() {
        if local_xml_name(attr.key.as_ref()) == target {
            if let Ok(val) = attr.unescape_value() {
                return Some(val.into_owned());
            }
            return Some(String::from_utf8_lossy(&attr.value).into_owned());
        }
    }
    None
}

fn parse_fods(bytes: &[u8]) -> Result<WorkbookView> {
    let text = std::str::from_utf8(strip_utf8_bom(bytes))
        .map_err(|e| OgunError::InvalidInput(format!("FODS is not valid UTF-8: {e}")))?;
    let mut reader = XmlReader::from_str(text);
    reader.config_mut().trim_text(false);

    let mut sheets = Vec::new();
    let mut sheet_names = Vec::new();
    let mut total_sheets = 0usize;
    let mut truncated = false;
    let mut remaining_cells = MAX_TOTAL_CELLS;

    let mut in_table = false;
    let mut current_name = String::new();
    let mut current_rows: Vec<Vec<CellView>> = Vec::new();
    let mut current_merges: Vec<MergedRegion> = Vec::new();
    let mut current_max_cols = 0usize;
    let mut sheet_truncated = false;

    let mut in_row = false;
    let mut current_row: Vec<CellView> = Vec::new();
    let mut row_repeat = 1usize;

    let mut in_cell = false;
    let mut cell_repeat = 1usize;
    let mut cell_col_span = 1usize;
    let mut cell_row_span = 1usize;
    let mut cell_value_type = String::new();
    let mut cell_raw_value: Option<String> = None;
    let mut cell_formula: Option<String> = None;
    let mut cell_text = String::new();
    let mut in_text_p = false;

    let push_cell = |row: &mut Vec<CellView>,
                     merges: &mut Vec<MergedRegion>,
                     row_idx: usize,
                     repeat: usize,
                     col_span: usize,
                     row_span: usize,
                     val_type: &str,
                     raw_val: Option<&str>,
                     formula: Option<String>,
                     text_buf: &str,
                     rem: &mut usize,
                     s_trunc: &mut bool,
                     g_trunc: &mut bool| {
        let display = if !text_buf.is_empty() {
            text_buf.to_string()
        } else {
            raw_val.unwrap_or("").to_string()
        };
        let mut base = match val_type {
            "float" | "currency" | "percentage" => {
                let num = raw_val
                    .and_then(|s| s.parse::<f64>().ok())
                    .or_else(|| display.trim().parse::<f64>().ok());
                CellView {
                    display,
                    kind: if num.is_some() {
                        CellKind::Number
                    } else {
                        CellKind::Text
                    },
                    numeric: num.filter(|f| f.is_finite()),
                    formula,
                }
            }
            "boolean" => {
                let is_true = matches!(raw_val, Some("true" | "1"))
                    || display.trim().eq_ignore_ascii_case("true");
                CellView {
                    display: if text_buf.is_empty() {
                        if is_true { "TRUE" } else { "FALSE" }.to_string()
                    } else {
                        display
                    },
                    kind: CellKind::Bool,
                    numeric: None,
                    formula,
                }
            }
            "date" | "time" => CellView {
                display,
                kind: CellKind::Date,
                numeric: None,
                formula,
            },
            _ => CellView {
                display,
                kind: if text_buf.is_empty() && raw_val.is_none() {
                    CellKind::Empty
                } else {
                    CellKind::Text
                },
                numeric: None,
                formula,
            },
        };
        if base.display.is_empty() && base.formula.is_none() {
            base.kind = CellKind::Empty;
        }
        let capped_repeat = repeat.min(MAX_ODS_REPEAT);
        if col_span > 1 || row_span > 1 {
            merges.push(MergedRegion {
                start_row: row_idx,
                start_col: row.len(),
                end_row: row_idx.saturating_add(row_span.saturating_sub(1)),
                end_col: row.len().saturating_add(col_span.saturating_sub(1)),
            });
        }
        // Avoid materializing trailing huge blank repeats
        let is_blank = base.kind == CellKind::Empty && base.formula.is_none();
        let actual_repeat = if is_blank && capped_repeat > 64 {
            64
        } else {
            capped_repeat
        };
        for _ in 0..actual_repeat {
            if row.len() >= MAX_COLS_PER_SHEET || *rem == 0 {
                *s_trunc = true;
                *g_trunc = true;
                break;
            }
            row.push(base.clone());
            *rem = rem.saturating_sub(1);
        }
    };

    loop {
        match reader.read_event() {
            Ok(Event::Start(ref e)) => {
                let q = e.name();
                let tag = local_xml_name(q.as_ref());
                match tag {
                    b"table" if !in_table => {
                        total_sheets += 1;
                        if sheets.len() >= MAX_SHEETS {
                            truncated = true;
                            continue;
                        }
                        in_table = true;
                        current_name = xml_attr_val(e, b"name")
                            .unwrap_or_else(|| format!("Sheet{total_sheets}"));
                        current_rows.clear();
                        current_merges.clear();
                        current_max_cols = 0;
                        sheet_truncated = false;
                    }
                    b"table-row" if in_table => {
                        in_row = true;
                        current_row.clear();
                        row_repeat = xml_attr_val(e, b"number-rows-repeated")
                            .and_then(|s| s.parse::<usize>().ok())
                            .unwrap_or(1)
                            .clamp(1, MAX_ODS_REPEAT);
                    }
                    b"table-cell" | b"covered-table-cell" if in_row => {
                        in_cell = true;
                        cell_repeat = xml_attr_val(e, b"number-columns-repeated")
                            .and_then(|s| s.parse::<usize>().ok())
                            .unwrap_or(1)
                            .clamp(1, MAX_ODS_REPEAT);
                        cell_col_span = xml_attr_val(e, b"number-columns-spanned")
                            .and_then(|s| s.parse::<usize>().ok())
                            .unwrap_or(1)
                            .max(1);
                        cell_row_span = xml_attr_val(e, b"number-rows-spanned")
                            .and_then(|s| s.parse::<usize>().ok())
                            .unwrap_or(1)
                            .max(1);
                        cell_value_type = xml_attr_val(e, b"value-type").unwrap_or_default();
                        cell_raw_value = xml_attr_val(e, b"value")
                            .or_else(|| xml_attr_val(e, b"boolean-value"))
                            .or_else(|| xml_attr_val(e, b"date-value"))
                            .or_else(|| xml_attr_val(e, b"time-value"));
                        cell_formula = xml_attr_val(e, b"formula").and_then(|f| {
                            let stripped = f.strip_prefix("of:=").unwrap_or(&f);
                            format_formula_str(stripped)
                        });
                        cell_text.clear();
                    }
                    b"p" if in_cell => {
                        in_text_p = true;
                        if !cell_text.is_empty() {
                            cell_text.push('\n');
                        }
                    }
                    _ => {}
                }
            }
            Ok(Event::Empty(ref e)) => {
                let q = e.name();
                let tag = local_xml_name(q.as_ref());
                if (tag == b"table-cell" || tag == b"covered-table-cell") && in_row {
                    let rep = xml_attr_val(e, b"number-columns-repeated")
                        .and_then(|s| s.parse::<usize>().ok())
                        .unwrap_or(1)
                        .clamp(1, MAX_ODS_REPEAT);
                    let vt = xml_attr_val(e, b"value-type").unwrap_or_default();
                    let rv = xml_attr_val(e, b"value")
                        .or_else(|| xml_attr_val(e, b"boolean-value"))
                        .or_else(|| xml_attr_val(e, b"date-value"));
                    let fm = xml_attr_val(e, b"formula").and_then(|f| {
                        let stripped = f.strip_prefix("of:=").unwrap_or(&f);
                        format_formula_str(stripped)
                    });
                    push_cell(
                        &mut current_row,
                        &mut current_merges,
                        current_rows.len(),
                        rep,
                        1,
                        1,
                        &vt,
                        rv.as_deref(),
                        fm,
                        "",
                        &mut remaining_cells,
                        &mut sheet_truncated,
                        &mut truncated,
                    );
                }
            }
            Ok(Event::Text(t)) if in_text_p => {
                if let Ok(unesc) = t.unescape() {
                    cell_text.push_str(&unesc);
                }
            }
            Ok(Event::End(ref e)) => {
                let q = e.name();
                let tag = local_xml_name(q.as_ref());
                match tag {
                    b"p" => in_text_p = false,
                    b"table-cell" | b"covered-table-cell" if in_cell => {
                        push_cell(
                            &mut current_row,
                            &mut current_merges,
                            current_rows.len(),
                            cell_repeat,
                            cell_col_span,
                            cell_row_span,
                            &cell_value_type,
                            cell_raw_value.as_deref(),
                            cell_formula.take(),
                            &cell_text,
                            &mut remaining_cells,
                            &mut sheet_truncated,
                            &mut truncated,
                        );
                        in_cell = false;
                        in_text_p = false;
                    }
                    b"table-row" if in_row => {
                        while current_row
                            .last()
                            .is_some_and(|c| c.kind == CellKind::Empty && c.formula.is_none())
                        {
                            current_row.pop();
                        }
                        let is_empty_row = current_row.is_empty();
                        let copies = if is_empty_row && row_repeat > 16 {
                            0
                        } else {
                            row_repeat
                        };
                        for _ in 0..copies {
                            if current_rows.len() >= MAX_ROWS_PER_SHEET {
                                sheet_truncated = true;
                                truncated = true;
                                break;
                            }
                            current_max_cols = current_max_cols.max(current_row.len());
                            current_rows.push(current_row.clone());
                        }
                        in_row = false;
                    }
                    b"table" if in_table => {
                        while current_rows.last().is_some_and(Vec::is_empty) {
                            current_rows.pop();
                        }
                        let rc = current_rows.len();
                        let cc = current_max_cols;
                        let valid_merges = current_merges
                            .drain(..)
                            .filter_map(|m| {
                                if rc == 0 || cc == 0 {
                                    return None;
                                }
                                let er = m.end_row.min(rc.saturating_sub(1));
                                let ec = m.end_col.min(cc.saturating_sub(1));
                                if m.start_row > er || m.start_col > ec {
                                    None
                                } else {
                                    Some(MergedRegion {
                                        start_row: m.start_row,
                                        start_col: m.start_col,
                                        end_row: er,
                                        end_col: ec,
                                    })
                                }
                            })
                            .collect();
                        sheet_names.push(current_name.clone());
                        sheets.push(SheetView {
                            name: std::mem::take(&mut current_name),
                            row_count: rc,
                            col_count: cc,
                            rows: std::mem::take(&mut current_rows),
                            merged_regions: valid_merges,
                            truncated: sheet_truncated,
                        });
                        in_table = false;
                    }
                    _ => {}
                }
            }
            Ok(Event::Eof) => break,
            Err(e) => return Err(OgunError::InvalidInput(format!("Invalid FODS XML: {e}"))),
            _ => {}
        }
    }

    if sheets.is_empty() {
        return Err(OgunError::InvalidInput(
            "No worksheets found in FODS document".to_string(),
        ));
    }

    Ok(WorkbookView {
        format: "fods".to_string(),
        format_label: "Flat OpenDocument Spreadsheet (.fods)".to_string(),
        sheets,
        total_sheets,
        sheet_names,
        truncated,
    })
}

fn detect_delimiter(text: &str) -> u8 {
    let candidates = [b',', b';', b'\t', b'|'];
    let sample_lines: Vec<&str> = text
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .take(8)
        .collect();
    if sample_lines.is_empty() {
        return b',';
    }
    let mut best_delim = b',';
    let mut best_score = 0usize;

    for delim in candidates {
        let ch = delim as char;
        let counts: Vec<usize> = sample_lines
            .iter()
            .map(|line| {
                let mut in_quotes = false;
                let mut n = 0usize;
                for c in line.chars() {
                    if c == '"' {
                        in_quotes = !in_quotes;
                    } else if c == ch && !in_quotes {
                        n += 1;
                    }
                }
                n
            })
            .collect();
        let first = counts[0];
        if first == 0 {
            continue;
        }
        let consistent = counts.iter().filter(|&&c| c == first).count();
        let score = consistent * 100 + first;
        if score > best_score {
            best_score = score;
            best_delim = delim;
        }
    }
    best_delim
}

fn parse_delimited_workbook(bytes: &[u8], ext: &str) -> Result<WorkbookView> {
    let clean = strip_utf8_bom(bytes);
    let text = std::str::from_utf8(clean)
        .map_err(|e| OgunError::InvalidInput(format!("Delimited file is not valid UTF-8: {e}")))?;

    let delimiter = match ext {
        "tsv" => b'\t',
        "ssv" => b';',
        "psv" => b'|',
        _ => detect_delimiter(text),
    };

    let mut rdr = csv::ReaderBuilder::new()
        .delimiter(delimiter)
        .has_headers(false)
        .flexible(true)
        .from_reader(clean);

    let mut rows = Vec::new();
    let mut max_cols = 0usize;
    let mut truncated = false;
    let mut remaining_cells = MAX_TOTAL_CELLS;

    for rec in rdr.records() {
        if rows.len() >= MAX_ROWS_PER_SHEET || remaining_cells == 0 {
            truncated = true;
            break;
        }
        let r = rec.map_err(|e| OgunError::InvalidInput(format!("CSV row error: {e}")))?;
        if r.len() > MAX_COLS_PER_SHEET {
            truncated = true;
        }
        let take_cols = r.len().min(MAX_COLS_PER_SHEET).min(remaining_cells);
        if take_cols < r.len().min(MAX_COLS_PER_SHEET) {
            truncated = true;
        }
        let row_cells: Vec<CellView> = r
            .iter()
            .take(take_cols)
            .map(CellView::from_scalar_str)
            .collect();
        max_cols = max_cols.max(row_cells.len());
        remaining_cells = remaining_cells.saturating_sub(row_cells.len());
        rows.push(row_cells);
    }

    let (format, format_label) = match ext {
        "tsv" => ("tsv", "Tab-Separated Values (.tsv)"),
        "ssv" => ("ssv", "Semicolon-Separated Values (.ssv)"),
        "psv" => ("psv", "Pipe-Separated Values (.psv)"),
        "dsv" => ("dsv", "Delimited Values (.dsv)"),
        _ => ("csv", "Comma-Separated Values (.csv)"),
    };
    let sheet_name = "Sheet1".to_string();
    Ok(WorkbookView {
        format: format.to_string(),
        format_label: format_label.to_string(),
        sheets: vec![SheetView {
            name: sheet_name.clone(),
            row_count: rows.len(),
            col_count: max_cols,
            rows,
            merged_regions: Vec::new(),
            truncated,
        }],
        total_sheets: 1,
        sheet_names: vec![sheet_name],
        truncated,
    })
}

fn json_value_to_cell(val: &Value) -> CellView {
    match val {
        Value::Null => CellView::empty(),
        Value::Bool(b) => CellView {
            display: if *b {
                "TRUE".to_string()
            } else {
                "FALSE".to_string()
            },
            kind: CellKind::Bool,
            numeric: None,
            formula: None,
        },
        Value::Number(n) => CellView {
            display: n.to_string(),
            kind: CellKind::Number,
            numeric: n.as_f64().filter(|f| f.is_finite()),
            formula: None,
        },
        Value::String(s) => CellView::text(s.clone()),
        other => CellView::text(other.to_string()),
    }
}

fn json_value_to_sheet(
    name: String,
    val: &Value,
    remaining_cells: &mut usize,
    global_truncated: &mut bool,
) -> SheetView {
    let mut rows: Vec<Vec<CellView>> = Vec::new();
    let mut max_cols = 0usize;
    let mut sheet_truncated = false;

    match val {
        Value::Array(arr) => {
            if !arr.is_empty() && arr.iter().all(Value::is_array) {
                for item in arr {
                    if rows.len() >= MAX_ROWS_PER_SHEET || *remaining_cells == 0 {
                        sheet_truncated = true;
                        *global_truncated = true;
                        break;
                    }
                    if let Some(inner) = item.as_array() {
                        if inner.len() > MAX_COLS_PER_SHEET {
                            sheet_truncated = true;
                            *global_truncated = true;
                        }
                        let take = inner.len().min(MAX_COLS_PER_SHEET).min(*remaining_cells);
                        let r: Vec<CellView> =
                            inner.iter().take(take).map(json_value_to_cell).collect();
                        max_cols = max_cols.max(r.len());
                        *remaining_cells = remaining_cells.saturating_sub(r.len());
                        rows.push(r);
                    }
                }
            } else if arr.iter().any(Value::is_object) {
                let mut key_set = BTreeSet::new();
                for item in arr {
                    if let Some(obj) = item.as_object() {
                        for k in obj.keys() {
                            key_set.insert(k.clone());
                        }
                    }
                }
                let headers: Vec<String> = key_set.into_iter().take(MAX_COLS_PER_SHEET).collect();
                max_cols = headers.len();
                let header_row: Vec<CellView> = headers
                    .iter()
                    .take(*remaining_cells)
                    .map(|h| CellView::text(h.clone()))
                    .collect();
                *remaining_cells = remaining_cells.saturating_sub(header_row.len());
                rows.push(header_row);

                for item in arr {
                    if rows.len() >= MAX_ROWS_PER_SHEET || *remaining_cells == 0 {
                        sheet_truncated = true;
                        *global_truncated = true;
                        break;
                    }
                    let take = headers.len().min(*remaining_cells);
                    let r: Vec<CellView> = match item {
                        Value::Object(obj) => headers
                            .iter()
                            .take(take)
                            .map(|h| obj.get(h).map_or_else(CellView::empty, json_value_to_cell))
                            .collect(),
                        other => {
                            let mut single = vec![json_value_to_cell(other)];
                            single.resize(take, CellView::empty());
                            single
                        }
                    };
                    *remaining_cells = remaining_cells.saturating_sub(r.len());
                    rows.push(r);
                }
            } else {
                rows.push(vec![CellView::text("value".to_string())]);
                max_cols = 1;
                for item in arr.iter().take(MAX_ROWS_PER_SHEET.saturating_sub(1)) {
                    if *remaining_cells == 0 {
                        sheet_truncated = true;
                        *global_truncated = true;
                        break;
                    }
                    *remaining_cells = remaining_cells.saturating_sub(1);
                    rows.push(vec![json_value_to_cell(item)]);
                }
            }
        }
        Value::Object(obj) => {
            rows.push(vec![
                CellView::text("key".to_string()),
                CellView::text("value".to_string()),
            ]);
            max_cols = 2;
            for (k, v) in obj {
                if rows.len() >= MAX_ROWS_PER_SHEET || *remaining_cells < 2 {
                    sheet_truncated = true;
                    *global_truncated = true;
                    break;
                }
                *remaining_cells = remaining_cells.saturating_sub(2);
                rows.push(vec![CellView::text(k.clone()), json_value_to_cell(v)]);
            }
        }
        scalar => {
            rows.push(vec![CellView::text("value".to_string())]);
            rows.push(vec![json_value_to_cell(scalar)]);
            max_cols = 1;
        }
    }

    SheetView {
        name,
        row_count: rows.len(),
        col_count: max_cols,
        rows,
        merged_regions: Vec::new(),
        truncated: sheet_truncated,
    }
}

fn value_to_workbook(val: &Value, format: &str, format_label: &str) -> WorkbookView {
    let mut sheets = Vec::new();
    let mut sheet_names = Vec::new();
    let mut truncated = false;
    let mut remaining_cells = MAX_TOTAL_CELLS;

    let multi_sheet = val.as_object().filter(|obj| {
        !obj.is_empty()
            && obj.values().all(|v| {
                v.as_array()
                    .is_some_and(|arr| !arr.is_empty() && arr.iter().all(Value::is_object))
            })
    });

    let total_sheets = if let Some(obj) = multi_sheet {
        let count = obj.len();
        if count > MAX_SHEETS {
            truncated = true;
        }
        for (k, v) in obj.iter().take(MAX_SHEETS) {
            if remaining_cells == 0 {
                truncated = true;
                break;
            }
            sheet_names.push(k.clone());
            sheets.push(json_value_to_sheet(
                k.clone(),
                v,
                &mut remaining_cells,
                &mut truncated,
            ));
        }
        count
    } else {
        let name = "Data".to_string();
        sheet_names.push(name.clone());
        sheets.push(json_value_to_sheet(
            name,
            val,
            &mut remaining_cells,
            &mut truncated,
        ));
        1
    };

    WorkbookView {
        format: format.to_string(),
        format_label: format_label.to_string(),
        sheets,
        total_sheets,
        sheet_names,
        truncated,
    }
}

fn parse_ndjson_workbook(bytes: &[u8], ext: &str) -> Result<WorkbookView> {
    let text = std::str::from_utf8(strip_utf8_bom(bytes))
        .map_err(|e| OgunError::InvalidInput(format!("NDJSON is not valid UTF-8: {e}")))?;
    let mut items = Vec::new();
    for (idx, line) in text.lines().enumerate() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let val: Value = serde_json::from_str(trimmed).map_err(|e| {
            OgunError::InvalidInput(format!("Invalid JSON on line {}: {e}", idx + 1))
        })?;
        items.push(val);
        if items.len() >= MAX_ROWS_PER_SHEET {
            break;
        }
    }
    let label = if ext == "jsonl" {
        "JSON Lines (.jsonl)"
    } else {
        "Newline-Delimited JSON (.ndjson)"
    };
    Ok(value_to_workbook(&Value::Array(items), ext, label))
}

fn parse_spreadsheet_ml(text: &str) -> Result<Option<WorkbookView>> {
    if !text.contains("<Worksheet") && !text.contains(":Worksheet") {
        return Ok(None);
    }
    let mut reader = XmlReader::from_str(text);
    reader.config_mut().trim_text(false);

    let mut sheets = Vec::new();
    let mut sheet_names = Vec::new();
    let mut total_sheets = 0usize;
    let mut truncated = false;
    let mut remaining_cells = MAX_TOTAL_CELLS;

    let mut in_sheet = false;
    let mut cur_name = String::new();
    let mut cur_rows: Vec<Vec<CellView>> = Vec::new();
    let mut cur_merges: Vec<MergedRegion> = Vec::new();
    let mut cur_max_cols = 0usize;
    let mut sheet_trunc = false;

    let mut in_row = false;
    let mut cur_row: Vec<CellView> = Vec::new();
    let mut in_cell = false;
    let mut cell_formula: Option<String> = None;
    let mut cell_merge_across = 0usize;
    let mut cell_merge_down = 0usize;
    let mut in_data = false;
    let mut data_type = String::new();
    let mut data_buf = String::new();

    loop {
        match reader.read_event() {
            Ok(Event::Start(ref e)) => {
                let q = e.name();
                let tag = local_xml_name(q.as_ref());
                match tag {
                    b"Worksheet" => {
                        total_sheets += 1;
                        if sheets.len() >= MAX_SHEETS {
                            truncated = true;
                            continue;
                        }
                        in_sheet = true;
                        cur_name = xml_attr_val(e, b"Name")
                            .unwrap_or_else(|| format!("Sheet{total_sheets}"));
                        cur_rows.clear();
                        cur_merges.clear();
                        cur_max_cols = 0;
                        sheet_trunc = false;
                    }
                    b"Row" if in_sheet => {
                        in_row = true;
                        cur_row.clear();
                        if let Some(idx) =
                            xml_attr_val(e, b"Index").and_then(|s| s.parse::<usize>().ok())
                        {
                            let target_row = idx.saturating_sub(1);
                            while cur_rows.len() < target_row && cur_rows.len() < MAX_ROWS_PER_SHEET
                            {
                                cur_rows.push(Vec::new());
                            }
                        }
                    }
                    b"Cell" if in_row => {
                        in_cell = true;
                        if let Some(idx) =
                            xml_attr_val(e, b"Index").and_then(|s| s.parse::<usize>().ok())
                        {
                            let target_col = idx.saturating_sub(1);
                            while cur_row.len() < target_col && cur_row.len() < MAX_COLS_PER_SHEET {
                                cur_row.push(CellView::empty());
                            }
                        }
                        cell_formula =
                            xml_attr_val(e, b"Formula").and_then(|f| format_formula_str(&f));
                        cell_merge_across = xml_attr_val(e, b"MergeAcross")
                            .and_then(|s| s.parse::<usize>().ok())
                            .unwrap_or(0);
                        cell_merge_down = xml_attr_val(e, b"MergeDown")
                            .and_then(|s| s.parse::<usize>().ok())
                            .unwrap_or(0);
                        data_type.clear();
                        data_buf.clear();
                    }
                    b"Data" if in_cell => {
                        in_data = true;
                        data_type = xml_attr_val(e, b"Type").unwrap_or_default();
                        data_buf.clear();
                    }
                    _ => {}
                }
            }
            Ok(Event::Text(t)) if in_data => {
                if let Ok(unesc) = t.unescape() {
                    data_buf.push_str(&unesc);
                }
            }
            Ok(Event::End(ref e)) => {
                let q = e.name();
                let tag = local_xml_name(q.as_ref());
                match tag {
                    b"Data" => in_data = false,
                    b"Cell" if in_cell => {
                        if cur_row.len() >= MAX_COLS_PER_SHEET || remaining_cells == 0 {
                            sheet_trunc = true;
                            truncated = true;
                        } else {
                            let col_idx = cur_row.len();
                            let row_idx = cur_rows.len();
                            if cell_merge_across > 0 || cell_merge_down > 0 {
                                cur_merges.push(MergedRegion {
                                    start_row: row_idx,
                                    start_col: col_idx,
                                    end_row: row_idx.saturating_add(cell_merge_down),
                                    end_col: col_idx.saturating_add(cell_merge_across),
                                });
                            }
                            let mut cell = match data_type.as_str() {
                                "Number" => {
                                    let num = data_buf.trim().parse::<f64>().ok();
                                    CellView {
                                        display: std::mem::take(&mut data_buf),
                                        kind: CellKind::Number,
                                        numeric: num.filter(|f| f.is_finite()),
                                        formula: None,
                                    }
                                }
                                "Boolean" => CellView {
                                    display: if data_buf.trim() == "1"
                                        || data_buf.trim().eq_ignore_ascii_case("true")
                                    {
                                        "TRUE".to_string()
                                    } else {
                                        "FALSE".to_string()
                                    },
                                    kind: CellKind::Bool,
                                    numeric: None,
                                    formula: None,
                                },
                                "DateTime" => CellView {
                                    display: std::mem::take(&mut data_buf),
                                    kind: CellKind::Date,
                                    numeric: None,
                                    formula: None,
                                },
                                "Error" => CellView {
                                    display: std::mem::take(&mut data_buf),
                                    kind: CellKind::Error,
                                    numeric: None,
                                    formula: None,
                                },
                                _ => CellView::text(std::mem::take(&mut data_buf)),
                            };
                            cell.formula = cell_formula.take();
                            cur_row.push(cell);
                            remaining_cells = remaining_cells.saturating_sub(1);
                        }
                        in_cell = false;
                        in_data = false;
                    }
                    b"Row" if in_row => {
                        if cur_rows.len() >= MAX_ROWS_PER_SHEET {
                            sheet_trunc = true;
                            truncated = true;
                        } else {
                            cur_max_cols = cur_max_cols.max(cur_row.len());
                            cur_rows.push(std::mem::take(&mut cur_row));
                        }
                        in_row = false;
                    }
                    b"Worksheet" if in_sheet => {
                        let rc = cur_rows.len();
                        let cc = cur_max_cols;
                        let valid_merges = cur_merges
                            .drain(..)
                            .filter_map(|m| {
                                if rc == 0 || cc == 0 {
                                    return None;
                                }
                                let er = m.end_row.min(rc.saturating_sub(1));
                                let ec = m.end_col.min(cc.saturating_sub(1));
                                if m.start_row > er || m.start_col > ec {
                                    None
                                } else {
                                    Some(MergedRegion {
                                        start_row: m.start_row,
                                        start_col: m.start_col,
                                        end_row: er,
                                        end_col: ec,
                                    })
                                }
                            })
                            .collect();
                        sheet_names.push(cur_name.clone());
                        sheets.push(SheetView {
                            name: std::mem::take(&mut cur_name),
                            row_count: rc,
                            col_count: cc,
                            rows: std::mem::take(&mut cur_rows),
                            merged_regions: valid_merges,
                            truncated: sheet_trunc,
                        });
                        in_sheet = false;
                    }
                    _ => {}
                }
            }
            Ok(Event::Eof) => break,
            Err(e) => {
                return Err(OgunError::InvalidInput(format!(
                    "Invalid XML spreadsheet: {e}"
                )));
            }
            _ => {}
        }
    }

    if sheets.is_empty() {
        return Ok(None);
    }

    Ok(Some(WorkbookView {
        format: "xml".to_string(),
        format_label: "Excel 2003 XML Spreadsheet (.xml)".to_string(),
        sheets,
        total_sheets,
        sheet_names,
        truncated,
    }))
}

fn parse_generic_xml_to_value(text: &str) -> Result<Value> {
    let mut reader = XmlReader::from_str(text);
    reader.config_mut().trim_text(true);
    let mut stack: Vec<(String, serde_json::Map<String, Value>, String)> = Vec::new();
    let mut root: Option<Value> = None;

    loop {
        match reader.read_event() {
            Ok(Event::Start(e)) => {
                if stack.len() >= MAX_XML_DEPTH {
                    return Err(OgunError::InvalidInput(format!(
                        "XML nesting depth exceeded ({MAX_XML_DEPTH})"
                    )));
                }
                let name = String::from_utf8_lossy(e.name().as_ref()).into_owned();
                let mut map = serde_json::Map::new();
                for attr in e.attributes().flatten() {
                    let k = format!("@{}", String::from_utf8_lossy(attr.key.as_ref()));
                    let v = String::from_utf8_lossy(&attr.value).into_owned();
                    map.insert(k, Value::String(v));
                }
                stack.push((name, map, String::new()));
            }
            Ok(Event::Text(t)) => {
                if let Some((_, _, buf)) = stack.last_mut()
                    && let Ok(unesc) = t.unescape()
                {
                    buf.push_str(&unesc);
                }
            }
            Ok(Event::End(_)) => {
                if let Some((name, mut map, txt)) = stack.pop() {
                    let node_val = if map.is_empty() {
                        Value::String(txt)
                    } else {
                        if !txt.is_empty() {
                            map.insert("#text".to_string(), Value::String(txt));
                        }
                        Value::Object(map)
                    };
                    if let Some((_, parent, _)) = stack.last_mut() {
                        match parent.get_mut(&name) {
                            Some(Value::Array(arr)) => arr.push(node_val),
                            Some(prev) => {
                                let old = prev.take();
                                *prev = Value::Array(vec![old, node_val]);
                            }
                            None => {
                                parent.insert(name, node_val);
                            }
                        }
                    } else {
                        root = Some(node_val);
                    }
                }
            }
            Ok(Event::Eof) => break,
            Err(e) => return Err(OgunError::InvalidInput(format!("Invalid XML: {e}"))),
            _ => {}
        }
    }

    root.ok_or_else(|| OgunError::InvalidInput("Empty XML document".to_string()))
}

/// Inspects a spreadsheet or structured table file into a multi-sheet grid model.
pub fn inspect_workbook(bytes: &[u8], filename: &str) -> Result<WorkbookView> {
    if bytes.is_empty() {
        return Err(OgunError::InvalidInput("Input file is empty".to_string()));
    }

    let ext = file_extension(filename);
    match ext.as_str() {
        "xlsx" | "xlsm" | "xlam" | "xltx" | "xltm" | "xlsb" | "xls" | "xla" | "ods" => {
            parse_calamine_workbook(bytes, &ext)
        }
        "fods" => parse_fods(bytes),
        "csv" | "tsv" | "ssv" | "psv" | "dsv" => parse_delimited_workbook(bytes, &ext),
        "json" => {
            let val: Value = serde_json::from_slice(strip_utf8_bom(bytes))
                .map_err(|e| OgunError::InvalidInput(format!("Invalid JSON: {e}")))?;
            Ok(value_to_workbook(&val, "json", "JSON Table (.json)"))
        }
        "ndjson" | "jsonl" => parse_ndjson_workbook(bytes, &ext),
        "yaml" | "yml" => {
            let val: Value = serde_yaml_ng::from_slice(strip_utf8_bom(bytes))
                .map_err(|e| OgunError::InvalidInput(format!("Invalid YAML: {e}")))?;
            Ok(value_to_workbook(&val, "yaml", "YAML Table (.yaml)"))
        }
        "toml" => {
            let text = std::str::from_utf8(strip_utf8_bom(bytes))
                .map_err(|e| OgunError::InvalidInput(format!("Invalid UTF-8: {e}")))?;
            let val: Value = toml::from_str(text)
                .map_err(|e| OgunError::InvalidInput(format!("Invalid TOML: {e}")))?;
            Ok(value_to_workbook(&val, "toml", "TOML Table (.toml)"))
        }
        "xml" => {
            let text = std::str::from_utf8(strip_utf8_bom(bytes))
                .map_err(|e| OgunError::InvalidInput(format!("Invalid UTF-8: {e}")))?;
            if let Some(wb) = parse_spreadsheet_ml(text)? {
                return Ok(wb);
            }
            let val = parse_generic_xml_to_value(text)?;
            Ok(value_to_workbook(&val, "xml", "XML Table (.xml)"))
        }
        _ => {
            if is_zip_magic(bytes) || is_ole2_magic(bytes) {
                parse_calamine_workbook(bytes, &ext)
            } else {
                parse_delimited_workbook(bytes, "csv")
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rust_xlsxwriter::{ExcelDateTime as XlsxDate, Workbook};

    #[test]
    fn parses_multisheet_xlsx_with_formulas_dates_and_types() {
        let mut wb = Workbook::new();
        let s1 = wb.add_worksheet();
        s1.set_name("Summary").unwrap();
        s1.write_string(0, 0, "Item").unwrap();
        s1.write_string(0, 1, "Value").unwrap();
        s1.write_string(0, 2, "Active").unwrap();
        s1.write_string(0, 3, "Date").unwrap();
        s1.write_string(1, 0, "Alpha").unwrap();
        s1.write_number(1, 1, 10.5).unwrap();
        s1.write_boolean(1, 2, true).unwrap();
        let date_fmt = rust_xlsxwriter::Format::new().set_num_format("yyyy-mm-dd");
        s1.write_datetime_with_format(1, 3, XlsxDate::from_ymd(2026, 3, 15).unwrap(), &date_fmt)
            .unwrap();
        s1.write_formula(2, 1, "=SUM(B2:B2)").unwrap();
        s1.merge_range(3, 0, 3, 1, "Merged Footer", &rust_xlsxwriter::Format::new())
            .unwrap();

        let s2 = wb.add_worksheet();
        s2.set_name("Details").unwrap();
        s2.write_string(0, 0, "Note").unwrap();
        s2.write_string(1, 0, "Second sheet").unwrap();

        let bytes = wb.save_to_buffer().unwrap();
        let parsed = inspect_workbook(&bytes, "report.xlsx").unwrap();
        assert_eq!(parsed.format, "xlsx");
        assert_eq!(parsed.total_sheets, 2);
        assert_eq!(parsed.sheet_names, vec!["Summary", "Details"]);
        assert!(!parsed.truncated);

        let sum_sheet = &parsed.sheets[0];
        assert_eq!(sum_sheet.rows[1][0].display, "Alpha");
        assert_eq!(sum_sheet.rows[1][1].kind, CellKind::Number);
        assert_eq!(sum_sheet.rows[1][1].numeric, Some(10.5));
        assert_eq!(sum_sheet.rows[1][2].display, "TRUE");
        assert_eq!(sum_sheet.rows[1][3].kind, CellKind::Date);
        assert!(sum_sheet.rows[1][3].display.starts_with("2026-03-15"));
        assert_eq!(sum_sheet.rows[2][1].formula.as_deref(), Some("=SUM(B2:B2)"));
        assert!(!sum_sheet.merged_regions.is_empty());
        assert_eq!(parsed.sheets[1].rows[1][0].display, "Second sheet");
    }

    #[test]
    fn parses_csv_bom_semicolon_and_tsv() {
        let bom_csv = "\u{feff}name;score;passed\nAda;98.5;true\nAlan;91;false\n";
        let wb = inspect_workbook(bom_csv.as_bytes(), "scores.csv").unwrap();
        assert_eq!(wb.format, "csv");
        assert_eq!(wb.sheets[0].rows[0][0].display, "name");
        assert_eq!(wb.sheets[0].rows[1][1].numeric, Some(98.5));
        assert_eq!(wb.sheets[0].rows[1][2].kind, CellKind::Bool);
        assert_eq!(wb.sheets[0].rows[2][2].display, "FALSE");

        let tsv = b"a\tb\n1\t2\n";
        let wb_tsv = inspect_workbook(tsv, "grid.tsv").unwrap();
        assert_eq!(wb_tsv.format, "tsv");
        assert_eq!(wb_tsv.sheets[0].rows[1][1].numeric, Some(2.0));
    }

    #[test]
    fn parses_json_multisheet_ndjson_yaml_and_toml() {
        let multi_json = br#"{
            "users": [{"id": 1, "name": "Ada"}],
            "orders": [{"id": 10, "total": 42.5}]
        }"#;
        let wb = inspect_workbook(multi_json, "export.json").unwrap();
        assert_eq!(wb.total_sheets, 2);
        assert!(wb.sheet_names.contains(&"users".to_string()));
        assert!(wb.sheet_names.contains(&"orders".to_string()));

        let single_json = br#"[{"x": 1}, {"x": 2}]"#;
        let wb_single = inspect_workbook(single_json, "arr.json").unwrap();
        assert_eq!(wb_single.total_sheets, 1);
        assert_eq!(wb_single.sheets[0].rows.len(), 3);

        let ndjson = b"{\"a\":1}\n{\"a\":2}\n";
        let wb_nd = inspect_workbook(ndjson, "rows.ndjson").unwrap();
        assert_eq!(wb_nd.sheets[0].rows.len(), 3);

        let yaml = b"- name: Ada\n  score: 99\n";
        let wb_yaml = inspect_workbook(yaml, "data.yaml").unwrap();
        assert_eq!(wb_yaml.sheets[0].rows.len(), 2);

        let toml = b"name = \"Ogun\"\ncount = 3\n";
        let wb_toml = inspect_workbook(toml, "config.toml").unwrap();
        assert_eq!(wb_toml.sheets[0].rows.len(), 3);
    }

    #[test]
    fn parses_fods_and_excel_2003_spreadsheet_ml() {
        let fods = br#"<?xml version="1.0" encoding="UTF-8"?>
        <office:document xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
                         xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"
                         xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0">
          <office:body><office:spreadsheet>
            <table:table table:name="Budget">
              <table:table-row>
                <table:table-cell office:value-type="string" table:number-columns-spanned="2"><text:p>Header</text:p></table:table-cell>
              </table:table-row>
              <table:table-row>
                <table:table-cell office:value-type="float" office:value="42.5" table:formula="of:=SUM(1;41.5)"><text:p>42.5</text:p></table:table-cell>
                <table:table-cell office:value-type="boolean" office:boolean-value="true"><text:p>TRUE</text:p></table:table-cell>
              </table:table-row>
            </table:table>
          </office:spreadsheet></office:body>
        </office:document>"#;
        let wb = inspect_workbook(fods, "budget.fods").unwrap();
        assert_eq!(wb.format, "fods");
        assert_eq!(wb.sheets[0].name, "Budget");
        assert_eq!(wb.sheets[0].rows[1][0].numeric, Some(42.5));
        assert_eq!(
            wb.sheets[0].rows[1][0].formula.as_deref(),
            Some("=SUM(1;41.5)")
        );
        assert_eq!(wb.sheets[0].merged_regions.len(), 1);

        let xml_ml = br#"<?xml version="1.0"?>
        <Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet">
          <Worksheet Name="Sales">
            <Table>
              <Row><Cell><Data Type="String">Region</Data></Cell><Cell><Data Type="Number">125</Data></Cell></Row>
            </Table>
          </Worksheet>
        </Workbook>"#;
        let wb_xml = inspect_workbook(xml_ml, "sales.xml").unwrap();
        assert_eq!(wb_xml.sheets[0].name, "Sales");
        assert_eq!(wb_xml.sheets[0].rows[0][1].numeric, Some(125.0));
    }

    #[test]
    fn enforces_row_cap_and_rejects_empty_input() {
        assert!(matches!(
            inspect_workbook(b"", "empty.csv").unwrap_err(),
            OgunError::InvalidInput(_)
        ));
        let mut csv = String::from("n\n");
        for i in 0..(MAX_ROWS_PER_SHEET + 5) {
            csv.push_str(&format!("{i}\n"));
        }
        let wb = inspect_workbook(csv.as_bytes(), "big.csv").unwrap();
        assert!(wb.truncated);
        assert_eq!(wb.sheets[0].rows.len(), MAX_ROWS_PER_SHEET);
    }
}
