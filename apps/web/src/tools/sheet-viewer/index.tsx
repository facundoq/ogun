import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FolderOpen,
  Info,
  Maximize,
  Minimize,
  Search,
  SlidersHorizontal,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActionBar,
  ErrorBanner,
  FileDropzone,
  OgunLoader,
  OptionGroup,
  ToolShell,
  useTheme,
  type LoadedFile,
} from '../../components/ui';
import { engines } from '../../engines';
import type { WorkbookCellView, WorkbookView } from '../../engines/types';
import { copyText, formatBytes, readRawFilesToLoaded, saveFile, useToolHandoff } from '../../platform';
import { useIsToolActive } from '../../platform/toolChain';
import { getToolById } from '../../registry/tools';
import { useWorkflowStepOutput } from '../../workflows';
import {
  colIndexToLetters,
  computeColumnStats,
  filterAndSortRows,
  parseSpreadsheetFile,
  serializeRowsToCsv,
  type SortDirection,
} from './sheetViewerEngine';

const TOOL = getToolById('sheet-viewer');
const ROWS_PER_PAGE = 200;

type DensityMode = 'compact' | 'normal' | 'comfortable';

const ACCEPT_SHEETS =
  '.xlsx,.xls,.xlsb,.xlsm,.xlam,.xltx,.xltm,.xla,.ods,.fods,.csv,.tsv,.ssv,.psv,.dsv,.json,.ndjson,.jsonl,.yaml,.yml,.toml,.xml,.dif,.slk,.sylk,.html,.htm,text/csv,text/tab-separated-values,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,application/vnd.oasis.opendocument.spreadsheet';

const DENSITY_PAD: Record<DensityMode, string> = {
  compact: 'px-2 py-0.5 text-xs',
  normal: 'px-2.5 py-1.5 text-xs sm:text-[13px]',
  comfortable: 'px-3.5 py-2.5 text-sm',
};

function fmtStatNum(val: number): string {
  if (Number.isInteger(val)) return val.toLocaleString();
  return val.toLocaleString(undefined, { maximumFractionDigits: 4 });
}

export default function SheetViewerTool() {
  const { fullscreen, toggleFullscreen } = useTheme();
  const isToolActive = useIsToolActive();
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [workbook, setWorkbook] = useState<WorkbookView | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [dragging, setDragging] = useState(false);

  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [useFirstRowAsHeader, setUseFirstRowAsHeader] = useState(true);
  const [showGridlines, setShowGridlines] = useState(true);
  const [wrapText, setWrapText] = useState(false);
  const [showFormulasInline, setShowFormulasInline] = useState(false);
  const [density, setDensity] = useState<DensityMode>('normal');
  const [zoomPct, setZoomPct] = useState(100);

  const [sortCol, setSortCol] = useState<number | null>(null);
  const [sortDir, setSortDir] = useState<SortDirection>('none');
  const [selectedCell, setSelectedCell] = useState<{ row: number; col: number } | null>(null);
  const [selectedCol, setSelectedCol] = useState<number | null>(null);
  const [rowPage, setRowPage] = useState(0);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'highlight' | 'filter'>('highlight');
  const [configOpen, setConfigOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [copiedCell, setCopiedCell] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const loadNewFile = useCallback((nextFile: LoadedFile | null) => {
    setFile(nextFile);
    setWorkbook(null);
    setError(null);
    setActiveSheetIdx(0);
    setSortCol(null);
    setSortDir('none');
    setSelectedCell(null);
    setSelectedCol(null);
    setRowPage(0);
    setSearchOpen(false);
    setSearchQuery('');
    setConfigOpen(false);
    setInfoOpen(false);
  }, []);

  useToolHandoff('sheet-viewer', {
    onFiles: (files) => {
      if (files[0]) loadNewFile(files[0]);
    },
    onText: (text, formatHint) => {
      const ext =
        formatHint === 'tsv'
          ? 'tsv'
          : formatHint === 'json'
            ? 'json'
            : formatHint === 'yaml'
              ? 'yaml'
              : formatHint === 'xml'
                ? 'xml'
                : 'csv';
      const bytes = new TextEncoder().encode(text);
      loadNewFile({
        name: `pasted-data.${ext}`,
        size: bytes.byteLength,
        type: ext === 'json' ? 'application/json' : ext === 'tsv' ? 'text/tab-separated-values' : 'text/csv',
        bytes,
      });
    },
  });

  useWorkflowStepOutput('sheet-viewer', () =>
    file ? { kind: 'file', dataType: 'data', file } : null,
  );

  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    void parseSpreadsheetFile(file)
      .then((wb) => {
        if (!cancelled) {
          setWorkbook(wb);
          setActiveSheetIdx(0);
          setRowPage(0);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
          setWorkbook(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [file]);

  // Ctrl/Cmd+F shortcut
  useEffect(() => {
    if (!workbook || !isToolActive) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setConfigOpen(false);
        setInfoOpen(false);
        setSearchOpen(true);
        setTimeout(() => searchInputRef.current?.focus(), 0);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [workbook, isToolActive]);

  const activeSheet = workbook?.sheets[activeSheetIdx] ?? workbook?.sheets[0] ?? null;

  const processed = useMemo(() => {
    if (!activeSheet) {
      return { headers: null, rows: [], matchCount: 0, isOriginalOrder: true };
    }
    return filterAndSortRows(activeSheet, {
      useFirstRowAsHeader,
      sortCol,
      sortDir,
      searchQuery,
      filterMode,
    });
  }, [activeSheet, useFirstRowAsHeader, sortCol, sortDir, searchQuery, filterMode]);

  const totalPages = Math.max(1, Math.ceil(processed.rows.length / ROWS_PER_PAGE));
  const safePage = Math.min(rowPage, totalPages - 1);
  const visibleRows = useMemo(
    () => processed.rows.slice(safePage * ROWS_PER_PAGE, (safePage + 1) * ROWS_PER_PAGE),
    [processed.rows, safePage],
  );

  // Build merge lookup when sheet is in its original unsorted/unfiltered order
  const mergeLookup = useMemo(() => {
    const spans = new Map<string, { rowSpan: number; colSpan: number }>();
    const covered = new Set<string>();
    if (!activeSheet || !processed.isOriginalOrder) return { spans, covered };
    for (const m of activeSheet.mergedRegions) {
      if (useFirstRowAsHeader && m.startRow === 0) continue;
      spans.set(`${m.startRow}:${m.startCol}`, {
        rowSpan: m.endRow - m.startRow + 1,
        colSpan: m.endCol - m.startCol + 1,
      });
      for (let r = m.startRow; r <= m.endRow; r++) {
        for (let c = m.startCol; c <= m.endCol; c++) {
          if (r === m.startRow && c === m.startCol) continue;
          covered.add(`${r}:${c}`);
        }
      }
    }
    return { spans, covered };
  }, [activeSheet, processed.isOriginalOrder, useFirstRowAsHeader]);

  const colCount = activeSheet?.colCount ?? 0;

  const activeCellInfo = useMemo<{ ref: string; cell: WorkbookCellView } | null>(() => {
    if (!activeSheet || !selectedCell) return null;
    const cell = activeSheet.rows[selectedCell.row]?.[selectedCell.col];
    if (!cell) return null;
    return {
      ref: `${colIndexToLetters(selectedCell.col)}${selectedCell.row + 1}`,
      cell,
    };
  }, [activeSheet, selectedCell]);

  const statsColIdx = selectedCol ?? selectedCell?.col ?? null;
  const colStats = useMemo(() => {
    if (statsColIdx === null) return null;
    return computeColumnStats(processed.rows, statsColIdx);
  }, [processed.rows, statsColIdx]);

  const cycleSort = (colIdx: number) => {
    setSelectedCol(colIdx);
    setRowPage(0);
    if (sortCol !== colIdx) {
      setSortCol(colIdx);
      setSortDir('asc');
    } else if (sortDir === 'asc') {
      setSortDir('desc');
    } else {
      setSortCol(null);
      setSortDir('none');
    }
  };

  const handleOpenRawFiles = async (raw: FileList | File[]) => {
    const loaded = await readRawFilesToLoaded(raw);
    if (loaded[0]) loadNewFile(loaded[0]);
  };

  const handleExportCsv = async () => {
    if (!activeSheet || !file) return;
    const rowsToExport = processed.headers
      ? [processed.headers, ...processed.rows.map((r) => r.cells)]
      : processed.rows.map((r) => r.cells);
    const csv = serializeRowsToCsv(rowsToExport, activeSheet.colCount);
    const stem = file.name.replace(/\.[^./\\]+$/, '') || 'sheet';
    const sheetSuffix =
      workbook && workbook.sheets.length > 1 ? `_${activeSheet.name.replace(/[^\w-]+/g, '_')}` : '';
    await saveFile(new TextEncoder().encode(csv), `${stem}${sheetSuffix}.csv`, 'text/csv;charset=utf-8');
  };

  const handleExportXlsx = async () => {
    if (!activeSheet || !file) return;
    try {
      const rowsToExport = processed.headers
        ? [processed.headers, ...processed.rows.map((r) => r.cells)]
        : processed.rows.map((r) => r.cells);
      const csv = serializeRowsToCsv(rowsToExport, activeSheet.colCount);
      const out = await engines.doc.convertStructuredData(
        new TextEncoder().encode(csv),
        'csv',
        'xlsx',
      );
      const stem = file.name.replace(/\.[^./\\]+$/, '') || 'sheet';
      await saveFile(out.bytes, `${stem}.xlsx`, out.mimeType);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCopyCell = async () => {
    if (!activeCellInfo) return;
    await copyText(activeCellInfo.cell.formula || activeCellInfo.cell.display);
    setCopiedCell(true);
    setTimeout(() => setCopiedCell(false), 1500);
  };

  const needle = searchQuery.trim().toLowerCase();

  const body = !file ? (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
      <OptionGroup
        title="Open a Spreadsheet or Table"
        description="Inspect multi-sheet XLSX, XLSM, XLSB, XLS, ODS, FODS, CSV, TSV, SSV, JSON, NDJSON, YAML, TOML, XML, DIF, SYLK, and HTML tables 100% locally."
      >
        <FileDropzone
          accept={ACCEPT_SHEETS}
          label="Drop a spreadsheet or table file or browse"
          file={null}
          onFile={(f) => loadNewFile(f)}
          onClear={() => loadNewFile(null)}
        />
        <p className="pt-1 text-xs text-text-muted">
          Supports multi-sheet tabs, formulas, merged cells, column sorting, search &amp; filter, summary stats, and CSV/XLSX export.
        </p>
      </OptionGroup>
    </div>
  ) : (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setDragging(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          void handleOpenRawFiles(e.dataTransfer.files);
        }
      }}
      className={`flex flex-1 min-h-0 flex-col overflow-hidden ${
        dragging ? 'ring-2 ring-inset ring-accent' : ''
      }`}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPT_SHEETS}
        aria-label="Open another spreadsheet file"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleOpenRawFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />

      {/* 1. Single-line Top Toolbar */}
      <div
        data-testid="sheet-viewer-top-toolbar"
        className="shrink-0 border-b border-border-default bg-surface-card px-2 py-1 sm:px-3"
      >
        <div className="mx-auto flex max-w-full flex-nowrap items-center justify-between gap-2 overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="inline-flex min-w-0 items-center gap-2">
            <span className="truncate text-xs font-medium text-text-primary sm:text-sm">
              {file.name}
            </span>
            {workbook && (
              <span className="hidden shrink-0 rounded-md bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] text-text-muted md:inline">
                {workbook.formatLabel}
              </span>
            )}
            {activeSheet && (
              <span className="shrink-0 rounded-md bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-text-muted">
                {activeSheet.rowCount.toLocaleString()} × {activeSheet.colCount}
              </span>
            )}
          </div>

          <div className="inline-flex shrink-0 items-center gap-1.5">
            {activeSheet && (
              <button
                type="button"
                onClick={() => void handleExportCsv()}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-border-default bg-surface-subtle px-2 text-xs font-medium text-text-primary hover:border-border-strong"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">CSV</span>
              </button>
            )}
            <button
              type="button"
              aria-label={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              aria-pressed={fullscreen}
              onClick={toggleFullscreen}
              className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border px-2 text-xs font-medium ${
                fullscreen
                  ? 'border-accent/50 bg-accent-soft text-accent'
                  : 'border-border-default bg-surface-subtle text-text-primary hover:border-border-strong'
              }`}
            >
              {fullscreen ? (
                <Minimize className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Maximize className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">{fullscreen ? 'Exit' : 'Fullscreen'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. Formula Bar */}
      {activeSheet && (
        <div
          data-testid="sheet-viewer-formula-bar"
          className="flex shrink-0 items-center gap-2 border-b border-border-default bg-surface-canvas px-2 py-1 text-xs sm:px-3"
        >
          <span className="min-w-12 shrink-0 rounded border border-border-default bg-surface-card px-1.5 py-0.5 text-center font-mono text-[11px] font-semibold tabular-nums text-text-primary">
            {activeCellInfo ? activeCellInfo.ref : '—'}
          </span>
          <span className="shrink-0 font-serif italic text-text-muted" aria-hidden="true">
            fx
          </span>
          <div className="min-w-0 flex-1 truncate font-mono text-[11px] text-text-primary">
            {activeCellInfo ? (
              activeCellInfo.cell.formula ? (
                <span>
                  <span className="text-accent">{activeCellInfo.cell.formula}</span>
                  {activeCellInfo.cell.display && (
                    <span className="ml-2 text-text-muted">→ {activeCellInfo.cell.display}</span>
                  )}
                </span>
              ) : (
                activeCellInfo.cell.display || <span className="text-text-muted">(empty)</span>
              )
            ) : (
              <span className="text-text-muted">Select a cell to inspect its value or formula</span>
            )}
          </div>
          {activeCellInfo && (
            <>
              <span className="hidden shrink-0 rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-[10px] uppercase text-text-muted sm:inline">
                {activeCellInfo.cell.kind}
              </span>
              <button
                type="button"
                aria-label="Copy cell value"
                onClick={() => void handleCopyCell()}
                className="inline-flex h-6 shrink-0 items-center gap-1 rounded border border-border-default bg-surface-card px-1.5 text-[11px] text-text-primary hover:border-accent"
              >
                <Copy className="h-3 w-3" aria-hidden="true" />
                <span>{copiedCell ? 'Copied' : 'Copy'}</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* 3. Main Grid Stage */}
      <div className="flex-1 min-h-0 overflow-auto bg-surface-subtle/50">
        <ErrorBanner error={error} onDismiss={() => setError(null)} />

        {loading && (
          <div className="flex h-full min-h-48 items-center justify-center p-6">
            <OgunLoader size="md" label="Parsing spreadsheet locally..." />
          </div>
        )}

        {workbook?.truncated && (
          <div className="border-b border-status-warning/40 bg-status-warning/10 px-3 py-1.5 text-xs text-text-primary">
            Large workbook truncated to safe display limits ({activeSheet?.rowCount.toLocaleString()} rows shown).
          </div>
        )}

        {activeSheet && !loading && (
          <div style={{ fontSize: `${zoomPct}%` }} className="min-w-full">
            <table
              data-testid="sheet-viewer-grid"
              className="w-max min-w-full border-separate border-spacing-0 bg-surface-card text-left"
            >
              <thead className="sticky top-0 z-10 bg-surface-subtle">
                <tr>
                  <th className="sticky left-0 z-20 w-12 border-b border-r border-border-default bg-surface-subtle px-2 py-1 text-center font-mono text-[10px] font-semibold text-text-muted">
                    #
                  </th>
                  {Array.from({ length: colCount }, (_, cIdx) => {
                    const headerText = processed.headers?.[cIdx]?.display;
                    const isSorted = sortCol === cIdx && sortDir !== 'none';
                    const isSelectedCol = statsColIdx === cIdx;
                    return (
                      <th
                        key={cIdx}
                        scope="col"
                        className={`border-b border-r border-border-default p-0 font-medium ${
                          isSelectedCol ? 'bg-accent-soft/60 text-accent' : 'text-text-primary'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => cycleSort(cIdx)}
                          aria-label={`Sort column ${colIndexToLetters(cIdx)}${headerText ? ` ${headerText}` : ''}`}
                          className="flex w-full min-w-20 items-center justify-between gap-1.5 px-2 py-1 text-left text-xs hover:bg-surface-card/70"
                        >
                          <span className="flex min-w-0 flex-col">
                            <span className="font-mono text-[10px] font-normal text-text-muted">
                              {colIndexToLetters(cIdx)}
                            </span>
                            {headerText && (
                              <span className="truncate font-semibold text-text-primary">
                                {headerText}
                              </span>
                            )}
                          </span>
                          {isSorted ? (
                            sortDir === 'asc' ? (
                              <ArrowUp className="h-3 w-3 shrink-0 text-accent" aria-hidden="true" />
                            ) : (
                              <ArrowDown className="h-3 w-3 shrink-0 text-accent" aria-hidden="true" />
                            )
                          ) : (
                            <ArrowUpDown className="h-3 w-3 shrink-0 opacity-30" aria-hidden="true" />
                          )}
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {visibleRows.map(({ sourceRowIndex, cells }) => (
                  <tr key={sourceRowIndex}>
                    <th
                      scope="row"
                      className="sticky left-0 z-10 border-b border-r border-border-default bg-surface-subtle px-2 py-1 text-right font-mono text-[10px] font-normal tabular-nums text-text-muted"
                    >
                      {sourceRowIndex + 1}
                    </th>
                    {Array.from({ length: colCount }, (_, cIdx) => {
                      if (mergeLookup.covered.has(`${sourceRowIndex}:${cIdx}`)) return null;
                      const span = mergeLookup.spans.get(`${sourceRowIndex}:${cIdx}`);
                      const cell = cells[cIdx] ?? { display: '', kind: 'empty' as const };
                      const isSelected =
                        selectedCell?.row === sourceRowIndex && selectedCell?.col === cIdx;
                      const rawDisplay =
                        showFormulasInline && cell.formula ? cell.formula : cell.display;
                      const isMatch =
                        Boolean(needle) &&
                        (cell.display.toLowerCase().includes(needle) ||
                          (cell.formula?.toLowerCase().includes(needle) ?? false));

                      return (
                        <td
                          key={cIdx}
                          rowSpan={span?.rowSpan}
                          colSpan={span?.colSpan}
                          onClick={() => {
                            setSelectedCell({ row: sourceRowIndex, col: cIdx });
                            setSelectedCol(cIdx);
                          }}
                          className={`relative max-w-80 cursor-cell align-top ${DENSITY_PAD[density]} ${
                            showGridlines ? 'border-b border-r border-border-default/70' : ''
                          } ${
                            cell.kind === 'number'
                              ? 'text-right font-mono tabular-nums text-text-primary'
                              : cell.kind === 'error'
                                ? 'bg-status-danger/10 font-mono text-status-danger'
                                : cell.kind === 'bool'
                                  ? 'text-center font-mono text-[11px] font-semibold text-accent'
                                  : cell.kind === 'date'
                                    ? 'font-mono tabular-nums text-text-primary'
                                    : 'text-text-primary'
                          } ${
                            wrapText ? 'whitespace-pre-wrap break-words' : 'whitespace-nowrap truncate'
                          } ${
                            isMatch ? 'bg-yellow-300/35 dark:bg-yellow-500/25' : ''
                          } ${
                            isSelected ? 'ring-2 ring-inset ring-accent' : ''
                          }`}
                        >
                          {cell.formula && (
                            <span
                              title={`Formula: ${cell.formula}`}
                              className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-accent"
                              aria-hidden="true"
                            />
                          )}
                          {rawDisplay}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>

            {totalPages > 1 && (
              <div className="sticky left-0 flex items-center justify-center gap-2 border-t border-border-default bg-surface-card p-2 text-xs">
                <button
                  type="button"
                  disabled={safePage <= 0}
                  onClick={() => setRowPage((p) => Math.max(0, p - 1))}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-border-default bg-surface-subtle px-2.5 disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Prev
                </button>
                <span className="font-mono tabular-nums text-text-muted">
                  Rows {safePage * ROWS_PER_PAGE + 1}–
                  {Math.min(processed.rows.length, (safePage + 1) * ROWS_PER_PAGE)} of{' '}
                  {processed.rows.length.toLocaleString()}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages - 1}
                  onClick={() => setRowPage((p) => Math.min(totalPages - 1, p + 1))}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-border-default bg-surface-subtle px-2.5 disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 4. Multi-sheet Tab Strip */}
      {workbook && workbook.sheets.length > 0 && (
        <div
          role="tablist"
          aria-label="Workbook sheets"
          className="flex shrink-0 items-center gap-1 overflow-x-auto border-t border-border-default bg-surface-canvas px-2 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {workbook.sheets.map((sheet, idx) => {
            const active = idx === activeSheetIdx;
            return (
              <button
                key={`${sheet.name}-${idx}`}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setActiveSheetIdx(idx);
                  setSortCol(null);
                  setSortDir('none');
                  setSelectedCell(null);
                  setSelectedCol(null);
                  setRowPage(0);
                  setSearchQuery('');
                  setFilterMode('highlight');
                }}
                className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors ${
                  active
                    ? 'border-accent/50 bg-surface-card text-accent shadow-xs'
                    : 'border-transparent text-text-muted hover:bg-surface-subtle hover:text-text-primary'
                }`}
              >
                <span className="max-w-44 truncate">{sheet.name}</span>
                <span className="font-mono text-[10px] opacity-70 tabular-nums">
                  {sheet.rowCount}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* 5. Single-line Bottom Toolbar */}
      <div
        data-testid="sheet-viewer-bottom-toolbar"
        className="relative z-20 shrink-0 border-t border-border-default bg-surface-card px-2 pb-[calc(env(safe-area-inset-bottom)+0.25rem)] pt-1 sm:px-3"
      >
        <div className="mx-auto flex max-w-full flex-col gap-1">
          {activeSheet && searchOpen && (
            <div className="flex flex-wrap items-center gap-1.5 border-b border-border-default/70 pb-1">
              <div className="relative min-w-44 flex-1">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted"
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  type="search"
                  aria-label="Search or filter sheet"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setRowPage(0);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setSearchQuery('');
                      setSearchOpen(false);
                    }
                  }}
                  placeholder="Find or filter cells..."
                  className="h-8 w-full rounded-lg border border-border-default bg-surface-subtle pl-8 pr-3 text-xs text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
                />
              </div>
              <div role="group" aria-label="Search mode" className="inline-flex rounded-lg border border-border-default bg-surface-subtle p-0.5">
                {(['highlight', 'filter'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={filterMode === m}
                    onClick={() => {
                      setFilterMode(m);
                      setRowPage(0);
                    }}
                    className={`h-7 rounded-md px-2 text-xs font-medium capitalize ${
                      filterMode === m ? 'bg-surface-card text-accent shadow-xs' : 'text-text-muted'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
              {searchQuery.trim() && (
                <span className="shrink-0 font-mono text-xs tabular-nums text-text-muted">
                  {processed.matchCount} hits
                </span>
              )}
              <button
                type="button"
                aria-label="Close search"
                onClick={() => {
                  setSearchQuery('');
                  setSearchOpen(false);
                }}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-default bg-surface-subtle text-text-muted"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {configOpen && (
            <section
              data-testid="sheet-viewer-config-panel"
              aria-label="Spreadsheet viewer configuration"
              className="space-y-2 border-b border-border-default/70 pb-2 pt-1"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <div role="group" aria-label="Row density" className="inline-flex rounded-lg border border-border-default bg-surface-subtle p-0.5">
                    {(['compact', 'normal', 'comfortable'] as const).map((d) => (
                      <button
                        key={d}
                        type="button"
                        aria-pressed={density === d}
                        onClick={() => setDensity(d)}
                        className={`h-7 rounded-md px-2 text-xs font-medium capitalize ${
                          density === d ? 'bg-surface-card text-accent shadow-xs' : 'text-text-muted'
                        }`}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    aria-pressed={useFirstRowAsHeader}
                    onClick={() => setUseFirstRowAsHeader((v) => !v)}
                    className={`inline-flex h-8 items-center rounded-lg border px-2 text-xs font-medium ${
                      useFirstRowAsHeader ? 'border-accent/50 bg-accent-soft text-accent' : 'border-border-default bg-surface-subtle text-text-primary'
                    }`}
                  >
                    1st Row Header
                  </button>
                  <button
                    type="button"
                    aria-pressed={showGridlines}
                    onClick={() => setShowGridlines((v) => !v)}
                    className={`inline-flex h-8 items-center rounded-lg border px-2 text-xs font-medium ${
                      showGridlines ? 'border-accent/50 bg-accent-soft text-accent' : 'border-border-default bg-surface-subtle text-text-primary'
                    }`}
                  >
                    Gridlines
                  </button>
                  <button
                    type="button"
                    aria-pressed={wrapText}
                    onClick={() => setWrapText((v) => !v)}
                    className={`inline-flex h-8 items-center rounded-lg border px-2 text-xs font-medium ${
                      wrapText ? 'border-accent/50 bg-accent-soft text-accent' : 'border-border-default bg-surface-subtle text-text-primary'
                    }`}
                  >
                    Wrap Text
                  </button>
                  <button
                    type="button"
                    aria-pressed={showFormulasInline}
                    onClick={() => setShowFormulasInline((v) => !v)}
                    className={`inline-flex h-8 items-center rounded-lg border px-2 text-xs font-medium ${
                      showFormulasInline ? 'border-accent/50 bg-accent-soft text-accent' : 'border-border-default bg-surface-subtle text-text-primary'
                    }`}
                  >
                    Formulas
                  </button>
                </div>

                <button
                  type="button"
                  data-testid="sheet-viewer-info-toggle"
                  aria-expanded={infoOpen}
                  onClick={() => setInfoOpen((v) => !v)}
                  className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-xs font-medium ${
                    infoOpen ? 'border-accent/50 bg-accent-soft text-accent' : 'border-border-default bg-surface-subtle text-text-primary'
                  }`}
                >
                  <Info className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Info</span>
                </button>
              </div>

              {infoOpen && (
                <section
                  data-testid="sheet-viewer-info-panel"
                  aria-label="Spreadsheet details and actions"
                  className="space-y-2.5 border-t border-border-default/70 pt-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border-default bg-surface-subtle px-2.5 text-xs font-medium text-text-primary"
                      >
                        <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Open Spreadsheet</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleExportCsv()}
                        className="inline-flex min-h-9 items-center rounded-lg border border-border-default bg-surface-subtle px-2.5 text-xs font-medium text-text-primary"
                      >
                        Export CSV
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleExportXlsx()}
                        className="inline-flex min-h-9 items-center rounded-lg border border-border-default bg-surface-subtle px-2.5 text-xs font-medium text-text-primary"
                      >
                        Export XLSX
                      </button>
                    </div>
                    <ActionBar
                      sourceToolId="sheet-viewer"
                      outputDataType="data"
                      menuPlacement="top"
                      registerWorkflowOutput={false}
                      binary={{
                        bytes: file.bytes,
                        filename: file.name,
                        mimeType: file.type || 'application/octet-stream',
                      }}
                    />
                  </div>
                  {workbook && (
                    <dl className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border-default/60 pt-1.5 text-[11px] text-text-muted">
                      <div>
                        <dt className="inline">Format: </dt>
                        <dd className="inline font-medium text-text-primary">{workbook.formatLabel}</dd>
                      </div>
                      <div>
                        <dt className="inline">Sheets: </dt>
                        <dd className="inline font-mono tabular-nums text-text-primary">{workbook.totalSheets}</dd>
                      </div>
                      <div>
                        <dt className="inline">Size: </dt>
                        <dd className="inline font-mono tabular-nums text-text-primary">{formatBytes(file.size)}</dd>
                      </div>
                      {activeSheet && activeSheet.mergedRegions.length > 0 && (
                        <div>
                          <dt className="inline">Merged regions: </dt>
                          <dd className="inline font-mono tabular-nums text-text-primary">
                            {activeSheet.mergedRegions.length}
                          </dd>
                        </div>
                      )}
                    </dl>
                  )}
                </section>
              )}
            </section>
          )}

          <div className="flex flex-nowrap items-center justify-between gap-1.5 overflow-x-auto whitespace-nowrap sm:grid sm:grid-cols-[1fr_auto_1fr]">
            <div className="inline-flex shrink-0 items-center gap-1 sm:justify-self-start">
              <button
                type="button"
                aria-label="Zoom out"
                disabled={zoomPct <= 70}
                onClick={() => setZoomPct((z) => Math.max(70, z - 10))}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-default bg-surface-subtle text-text-primary disabled:opacity-40"
              >
                <ZoomOut className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Reset zoom"
                onClick={() => setZoomPct(100)}
                className="min-w-11 rounded-lg px-1 py-1 text-center font-mono text-[11px] font-medium tabular-nums text-text-primary"
              >
                {zoomPct}%
              </button>
              <button
                type="button"
                aria-label="Zoom in"
                disabled={zoomPct >= 180}
                onClick={() => setZoomPct((z) => Math.min(180, z + 10))}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-default bg-surface-subtle text-text-primary disabled:opacity-40"
              >
                <ZoomIn className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div
              data-testid="sheet-viewer-stats"
              className="shrink-0 font-mono text-[11px] tabular-nums text-text-muted sm:justify-self-center"
            >
              {colStats && colStats.numericCount > 0 && colStats.sum !== null && colStats.avg !== null
                ? `Col ${colIndexToLetters(statsColIdx ?? 0)} · Sum ${fmtStatNum(colStats.sum)} · Avg ${fmtStatNum(colStats.avg)} · Min ${fmtStatNum(colStats.min ?? 0)} · Max ${fmtStatNum(colStats.max ?? 0)}`
                : activeSheet
                  ? `${processed.rows.length.toLocaleString()} rows × ${activeSheet.colCount} cols`
                  : ''}
            </div>

            <div className="inline-flex shrink-0 items-center gap-1 sm:justify-self-end">
              {activeSheet && (
                <button
                  type="button"
                  aria-label="Find"
                  aria-expanded={searchOpen}
                  onClick={() => {
                    const next = !searchOpen;
                    setSearchOpen(next);
                    if (next) {
                      setConfigOpen(false);
                      setTimeout(() => searchInputRef.current?.focus(), 0);
                    }
                  }}
                  className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-xs font-medium ${
                    searchOpen ? 'border-accent/50 bg-accent-soft text-accent' : 'border-border-default bg-surface-subtle text-text-primary'
                  }`}
                >
                  <Search className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden xl:inline">Find</span>
                </button>
              )}
              <button
                type="button"
                data-testid="sheet-viewer-config-toggle"
                aria-label="Config"
                aria-expanded={configOpen}
                onClick={() => {
                  const next = !configOpen;
                  setConfigOpen(next);
                  if (next) setSearchOpen(false);
                  else setInfoOpen(false);
                }}
                className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-xs font-medium ${
                  configOpen ? 'border-accent/50 bg-accent-soft text-accent' : 'border-border-default bg-surface-subtle text-text-primary'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Config</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <ToolShell
      tool={TOOL}
      layout="studio"
      fixedViewport={Boolean(file)}
      hideFloatingFullscreenExit={Boolean(workbook)}
      inputPanel={body}
      outputPanel={null}
    />
  );
}
