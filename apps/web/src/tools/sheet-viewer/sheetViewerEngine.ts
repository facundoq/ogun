import type { LoadedFile } from '../../components/ui/FileDropzone';
import { engines } from '../../engines';
import { i18n } from '../../i18n';
import type {
  WorkbookCellView,
  WorkbookMergedRegion,
  WorkbookSheetView,
  WorkbookView,
} from '../../engines/types';

export type SortDirection = 'none' | 'asc' | 'desc';

export interface ColumnStats {
  count: number;
  nonEmpty: number;
  numericCount: number;
  sum: number | null;
  avg: number | null;
  min: number | null;
  max: number | null;
}

export interface SheetFilterOptions {
  useFirstRowAsHeader: boolean;
  sortCol: number | null;
  sortDir: SortDirection;
  searchQuery: string;
  filterMode: 'highlight' | 'filter';
}

export interface ProcessedSheetRows {
  headers: WorkbookCellView[] | null;
  rows: { sourceRowIndex: number; cells: WorkbookCellView[] }[];
  matchCount: number;
  isOriginalOrder: boolean;
}

const MAX_TS_ROWS = 50_000;
const MAX_TS_COLS = 500;

function getExt(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx + 1).trim().toLowerCase() : '';
}

function decodeUtf8(bytes: Uint8Array): string {
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes).replace(/^\uFEFF/, '');
}

/**
 * Converts a 0-based column index into spreadsheet column letters (`0 -> A`, `25 -> Z`, `26 -> AA`).
 */
export function colIndexToLetters(idx: number): string {
  let n = idx;
  let out = '';
  while (n >= 0) {
    out = String.fromCharCode((n % 26) + 65) + out;
    n = Math.floor(n / 26) - 1;
  }
  return out;
}

function scalarCell(raw: string): WorkbookCellView {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { display: '', kind: 'empty' };
  }
  if (/^true$/i.test(trimmed)) {
    return { display: 'TRUE', kind: 'bool' };
  }
  if (/^false$/i.test(trimmed)) {
    return { display: 'FALSE', kind: 'bool' };
  }
  if (/^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(trimmed)) {
    const num = Number(trimmed);
    if (Number.isFinite(num)) {
      return { display: trimmed, kind: 'number', numeric: num };
    }
  }
  return { display: raw, kind: 'text' };
}

function parseHtmlTables(bytes: Uint8Array): WorkbookView {
  const html = decodeUtf8(bytes);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const tables = Array.from(doc.querySelectorAll('table'));
  if (tables.length === 0) {
    throw new Error(i18n.t('sheetViewer.errors.noHtmlTables', { ns: 'tools-docs' }));
  }

  const sheets: WorkbookSheetView[] = [];
  const sheetNames: string[] = [];
  let truncated = false;

  tables.forEach((table, tIdx) => {
    const caption = table.querySelector('caption')?.textContent?.trim();
    const name = caption || i18n.t('sheetViewer.tableFallback', { ns: 'tools-docs', number: tIdx + 1 });
    const rows: WorkbookCellView[][] = [];
    const mergedRegions: WorkbookMergedRegion[] = [];
    const occupied = new Set<string>();
    let maxCols = 0;
    let sheetTrunc = false;

    const trList = Array.from(table.querySelectorAll('tr'));
    for (let r = 0; r < trList.length; r++) {
      if (r >= MAX_TS_ROWS) {
        sheetTrunc = true;
        truncated = true;
        break;
      }
      const row: WorkbookCellView[] = rows[r] ?? [];
      rows[r] = row;
      let colCursor = 0;

      const cells = Array.from(trList[r].querySelectorAll(':scope > th, :scope > td'));
      for (const cellEl of cells) {
        while (occupied.has(`${r}:${colCursor}`)) {
          colCursor += 1;
        }
        if (colCursor >= MAX_TS_COLS) {
          sheetTrunc = true;
          truncated = true;
          break;
        }
        const colSpan = Math.max(1, Number(cellEl.getAttribute('colspan') ?? '1') || 1);
        const rowSpan = Math.max(1, Number(cellEl.getAttribute('rowspan') ?? '1') || 1);
        const text = (cellEl.textContent ?? '').replace(/\s+/g, ' ').trim();
        const parsedCell = scalarCell(text);

        while (row.length < colCursor) {
          row.push({ display: '', kind: 'empty' });
        }
        row[colCursor] = parsedCell;

        if (colSpan > 1 || rowSpan > 1) {
          mergedRegions.push({
            startRow: r,
            startCol: colCursor,
            endRow: Math.min(MAX_TS_ROWS - 1, r + rowSpan - 1),
            endCol: Math.min(MAX_TS_COLS - 1, colCursor + colSpan - 1),
          });
          for (let dr = 0; dr < rowSpan; dr++) {
            for (let dc = 0; dc < colSpan; dc++) {
              if (dr === 0 && dc === 0) continue;
              occupied.add(`${r + dr}:${colCursor + dc}`);
              if (r + dr < MAX_TS_ROWS && colCursor + dc < MAX_TS_COLS) {
                if (!rows[r + dr]) rows[r + dr] = [];
                while (rows[r + dr].length <= colCursor + dc) {
                  rows[r + dr].push({ display: '', kind: 'empty' });
                }
              }
            }
          }
        }

        colCursor += colSpan;
        maxCols = Math.max(maxCols, row.length, colCursor);
      }
    }

    // Fill missing cells in ragged rows
    for (const r of rows) {
      while (r.length < maxCols) r.push({ display: '', kind: 'empty' });
    }

    sheetNames.push(name);
    sheets.push({
      name,
      rowCount: rows.length,
      colCount: maxCols,
      rows,
      mergedRegions,
      truncated: sheetTrunc,
    });
  });

  return {
    format: 'html',
    formatLabel: i18n.t('sheetViewer.formats.html', { ns: 'tools-docs' }),
    sheets,
    totalSheets: sheets.length,
    sheetNames,
    truncated,
  };
}

/**
 * Parses Data Interchange Format (`.dif`) spreadsheet files.
 */
export function parseDifText(raw: string): WorkbookView {
  const lines = raw.split(/\r?\n/);
  const dataIdx = lines.findIndex((l) => l.trim().toUpperCase() === 'DATA');
  let i = dataIdx >= 0 ? dataIdx + 2 : 0;
  // Skip header tuple after DATA if present
  if (dataIdx >= 0 && i < lines.length && lines[i].trim() === '""') {
    i += 1;
  }

  const rows: WorkbookCellView[][] = [];
  let currentRow: WorkbookCellView[] | null = null;
  let maxCols = 0;
  let truncated = false;

  while (i < lines.length) {
    const headerLine = lines[i].trim();
    const valLine = i + 1 < lines.length ? lines[i + 1] : '';
    const match = headerLine.match(/^(-?\d+)\s*,\s*(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)$/);
    if (!match) {
      i += 1;
      continue;
    }
    const typeCode = Number(match[1]);
    const numValStr = match[2];
    const strVal = valLine.trim();

    if (typeCode === -1) {
      if (strVal.toUpperCase() === 'BOT') {
        if (currentRow) {
          maxCols = Math.max(maxCols, currentRow.length);
          rows.push(currentRow);
        }
        if (rows.length >= MAX_TS_ROWS) {
          truncated = true;
          break;
        }
        currentRow = [];
      } else if (strVal.toUpperCase() === 'EOD') {
        if (currentRow) {
          maxCols = Math.max(maxCols, currentRow.length);
          rows.push(currentRow);
          currentRow = null;
        }
        break;
      }
      i += 2;
      continue;
    }

    if (!currentRow) currentRow = [];
    if (currentRow.length >= MAX_TS_COLS) {
      truncated = true;
      i += 2;
      continue;
    }

    if (typeCode === 0) {
      const upper = strVal.toUpperCase();
      if (upper === 'TRUE' || upper === 'FALSE') {
        currentRow.push({ display: upper, kind: 'bool' });
      } else if (upper === 'NA' || upper === 'ERROR') {
        currentRow.push({ display: upper, kind: 'error' });
      } else {
        const num = Number(numValStr);
        currentRow.push({
          display: numValStr,
          kind: 'number',
          numeric: Number.isFinite(num) ? num : undefined,
        });
      }
    } else if (typeCode === 1) {
      const unquoted =
        strVal.startsWith('"') && strVal.endsWith('"')
          ? strVal.slice(1, -1).replace(/""/g, '"')
          : strVal;
      currentRow.push({ display: unquoted, kind: unquoted ? 'text' : 'empty' });
    }
    i += 2;
  }

  if (currentRow) {
    maxCols = Math.max(maxCols, currentRow.length);
    rows.push(currentRow);
  }

  return {
    format: 'dif',
    formatLabel: i18n.t('sheetViewer.formats.dif', { ns: 'tools-docs' }),
    sheets: [
      {
        name: 'Sheet1',
        rowCount: rows.length,
        colCount: maxCols,
        rows,
        mergedRegions: [],
        truncated,
      },
    ],
    totalSheets: 1,
    sheetNames: ['Sheet1'],
    truncated,
  };
}

/**
 * Parses Symbolic Link (`.slk`) spreadsheet files.
 */
export function parseSylkText(raw: string): WorkbookView {
  const lines = raw.split(/\r?\n/);
  const rowsMap = new Map<number, Map<number, WorkbookCellView>>();
  let curRow = 0;
  let curCol = 0;
  let maxRow = 0;
  let maxCol = 0;
  let truncated = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('C;')) continue;
    const fields = trimmed.slice(2).split(';');
    let value: WorkbookCellView | null = null;
    let formula: string | undefined;

    for (const f of fields) {
      if (f.startsWith('Y')) {
        const y = Number(f.slice(1));
        if (Number.isInteger(y) && y >= 1) curRow = y - 1;
      } else if (f.startsWith('X')) {
        const x = Number(f.slice(1));
        if (Number.isInteger(x) && x >= 1) curCol = x - 1;
      } else if (f.startsWith('K')) {
        const k = f.slice(1);
        if (k.startsWith('"') && k.endsWith('"')) {
          const text = k.slice(1, -1).replace(/;;/g, ';');
          value = { display: text, kind: text ? 'text' : 'empty' };
        } else {
          value = scalarCell(k);
        }
      } else if (f.startsWith('E')) {
        const expr = f.slice(1);
        if (expr) formula = expr.startsWith('=') ? expr : `=${expr}`;
      }
    }

    if (curRow >= MAX_TS_ROWS || curCol >= MAX_TS_COLS) {
      truncated = true;
      continue;
    }

    if (value || formula) {
      const cell: WorkbookCellView = value ?? { display: '', kind: 'empty' };
      if (formula) cell.formula = formula;
      let rMap = rowsMap.get(curRow);
      if (!rMap) {
        rMap = new Map<number, WorkbookCellView>();
        rowsMap.set(curRow, rMap);
      }
      rMap.set(curCol, cell);
      maxRow = Math.max(maxRow, curRow + 1);
      maxCol = Math.max(maxCol, curCol + 1);
    }
  }

  const rows: WorkbookCellView[][] = [];
  for (let r = 0; r < maxRow; r++) {
    const rMap = rowsMap.get(r);
    const out: WorkbookCellView[] = [];
    for (let c = 0; c < maxCol; c++) {
      out.push(rMap?.get(c) ?? { display: '', kind: 'empty' });
    }
    rows.push(out);
  }

  return {
    format: 'slk',
    formatLabel: i18n.t('sheetViewer.formats.slk', { ns: 'tools-docs' }),
    sheets: [
      {
        name: 'Sheet1',
        rowCount: rows.length,
        colCount: maxCol,
        rows,
        mergedRegions: [],
        truncated,
      },
    ],
    totalSheets: 1,
    sheetNames: ['Sheet1'],
    truncated,
  };
}

/**
 * Parses a spreadsheet or structured table file into a unified multi-sheet `WorkbookView`.
 */
export async function parseSpreadsheetFile(file: LoadedFile): Promise<WorkbookView> {
  const ext = getExt(file.name);
  if (ext === 'html' || ext === 'htm') {
    return parseHtmlTables(file.bytes);
  }
  if (ext === 'dif') {
    return parseDifText(decodeUtf8(file.bytes));
  }
  if (ext === 'slk' || ext === 'sylk') {
    return parseSylkText(decodeUtf8(file.bytes));
  }
  return engines.doc.inspectWorkbook(file.bytes, file.name);
}

/**
 * Filters, sorts, and prepares worksheet rows for rendering while preserving original indices
 * for merged-cell rendering when unsorted and unfiltered.
 */
export function filterAndSortRows(
  sheet: WorkbookSheetView,
  opts: SheetFilterOptions,
): ProcessedSheetRows {
  const hasHeader = opts.useFirstRowAsHeader && sheet.rows.length > 0;
  const headers = hasHeader ? sheet.rows[0] : null;
  const bodyRows = (hasHeader ? sheet.rows.slice(1) : sheet.rows).map((cells, idx) => ({
    sourceRowIndex: hasHeader ? idx + 1 : idx,
    cells,
  }));

  const needle = opts.searchQuery.trim().toLowerCase();
  let matchCount = 0;

  if (needle) {
    for (const row of bodyRows) {
      for (const cell of row.cells) {
        if (
          cell.display.toLowerCase().includes(needle) ||
          (cell.formula && cell.formula.toLowerCase().includes(needle))
        ) {
          matchCount += 1;
        }
      }
    }
  }

  let working = bodyRows;
  const filtered = Boolean(needle && opts.filterMode === 'filter');
  if (filtered) {
    working = bodyRows.filter((row) =>
      row.cells.some(
        (cell) =>
          cell.display.toLowerCase().includes(needle) ||
          (cell.formula && cell.formula.toLowerCase().includes(needle)),
      ),
    );
  }

  const sorted = opts.sortCol !== null && opts.sortDir !== 'none';
  if (sorted && opts.sortCol !== null) {
    const col = opts.sortCol;
    const dir = opts.sortDir === 'asc' ? 1 : -1;
    working = [...working].sort((a, b) => {
      const ca = a.cells[col];
      const cb = b.cells[col];
      const emptyA = !ca || ca.kind === 'empty';
      const emptyB = !cb || cb.kind === 'empty';
      if (emptyA && emptyB) return 0;
      if (emptyA) return 1;
      if (emptyB) return -1;
      if (typeof ca.numeric === 'number' && typeof cb.numeric === 'number') {
        return (ca.numeric - cb.numeric) * dir;
      }
      return ca.display.localeCompare(cb.display, undefined, { numeric: true }) * dir;
    });
  }

  return {
    headers,
    rows: working,
    matchCount,
    isOriginalOrder: !filtered && !sorted,
  };
}

/**
 * Computes summary statistics across a worksheet column's currently visible rows.
 */
export function computeColumnStats(
  rows: { cells: WorkbookCellView[] }[],
  colIdx: number,
): ColumnStats {
  let nonEmpty = 0;
  let numericCount = 0;
  let sum = 0;
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;

  for (const row of rows) {
    const cell = row.cells[colIdx];
    if (!cell || cell.kind === 'empty') continue;
    nonEmpty += 1;
    if (typeof cell.numeric === 'number' && Number.isFinite(cell.numeric)) {
      numericCount += 1;
      sum += cell.numeric;
      if (cell.numeric < min) min = cell.numeric;
      if (cell.numeric > max) max = cell.numeric;
    }
  }

  return {
    count: rows.length,
    nonEmpty,
    numericCount,
    sum: numericCount > 0 ? sum : null,
    avg: numericCount > 0 ? sum / numericCount : null,
    min: numericCount > 0 ? min : null,
    max: numericCount > 0 ? max : null,
  };
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Serializes a list of worksheet rows into RFC 4180 CSV text.
 */
export function serializeRowsToCsv(
  rows: WorkbookCellView[][],
  colCount: number,
): string {
  return rows
    .map((row) => {
      const cols: string[] = [];
      for (let c = 0; c < colCount; c++) {
        cols.push(escapeCsvCell(row[c]?.display ?? ''));
      }
      return cols.join(',');
    })
    .join('\r\n');
}
