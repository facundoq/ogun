import { ArrowLeftRight, ChevronLeft, ChevronRight, Download, Share2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActionBar,
  ErrorBanner,
  FileDropzone,
  OgunLoader,
  OpenWithToolMenu,
  OptionGroup,
  ProgressOverlay,
  ResultStatBar,
  SegmentedControl,
  SliderField,
  ToggleField,
  ToolShell,
  type LoadedFile,
} from '../../components/ui';
import { engines, type DiffResult, type ToolProgress } from '../../engines';
import { saveFile, shareFile, useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';
import { useWorkflowStepOutput } from '../../workflows';
import {
  buildHighlightedDiffFilename,
  buildHighlightedDiffPdf,
  computePageVisualDiff,
  detectViewportIsWide,
  drawDiffBufferToCanvas,
  loadPdfDocument,
  normalizePageBuffers,
  type LoadedPdfHandle,
  type PageChangeStatus,
  type PageVisualDiff,
} from './pdfDiffEngine';

const TOOL = getToolById('pdf-diff');
const WIDE_BREAKPOINT_PX = 1024;
const RENDER_WIDTH_PX = 900;
const SCAN_WIDTH_PX = 320;

type DesktopViewMode = 'side-by-side' | 'overlay';

interface ActivePageRender {
  page: number;
  visualDiff: PageVisualDiff;
  prevRaw: Uint8ClampedArray;
  refRaw: Uint8ClampedArray;
  prevText: string;
  refText: string;
  textDiff: DiffResult | null;
}

interface PageStatusSummary {
  status: PageChangeStatus;
  changePercent: number;
}

function useIsWideViewport(minWidth = WIDE_BREAKPOINT_PX): boolean {
  const [isWide, setIsWide] = useState<boolean>(() => detectViewportIsWide(minWidth));

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (typeof window.matchMedia === 'function') {
      const mql = window.matchMedia(`(min-width: ${minWidth}px)`);
      const handleChange = () => setIsWide(mql.matches);
      setIsWide(mql.matches);
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', handleChange);
        return () => mql.removeEventListener('change', handleChange);
      }
      mql.addListener(handleChange);
      return () => mql.removeListener(handleChange);
    }
    const onResize = () => setIsWide(window.innerWidth >= minWidth);
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [minWidth]);

  return isWide;
}

function statusBadgeLabel(status: PageChangeStatus): string {
  switch (status) {
    case 'added':
      return 'Added';
    case 'removed':
      return 'Removed';
    case 'changed':
      return 'Changed';
    default:
      return 'Identical';
  }
}

function statusBadgeTone(status: PageChangeStatus): 'success' | 'danger' | 'warning' | 'default' {
  switch (status) {
    case 'added':
      return 'success';
    case 'removed':
      return 'danger';
    case 'changed':
      return 'warning';
    default:
      return 'default';
  }
}

export default function PdfDiffTool() {
  const isWide = useIsWideViewport(WIDE_BREAKPOINT_PX);

  const [prevFile, setPrevFile] = useState<LoadedFile | null>(null);
  const [refFile, setRefFile] = useState<LoadedFile | null>(null);
  const [prevNumPages, setPrevNumPages] = useState(0);
  const [refNumPages, setRefNumPages] = useState(0);
  const [docEpoch, setDocEpoch] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [tolerance, setTolerance] = useState(24);
  const [showHighlights, setShowHighlights] = useState(true);
  const [desktopViewMode, setDesktopViewMode] = useState<DesktopViewMode>('side-by-side');

  const [loadingDocs, setLoadingDocs] = useState(false);
  const [renderingPage, setRenderingPage] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportProgress, setExportProgress] = useState<ToolProgress | null>(null);
  const [exportedPdf, setExportedPdf] = useState<{ bytes: Uint8Array; filename: string } | null>(
    null,
  );
  const [activeRender, setActiveRender] = useState<ActivePageRender | null>(null);
  const [pageStatuses, setPageStatuses] = useState<Record<number, PageStatusSummary>>({});
  const [error, setError] = useState<unknown>(null);

  const prevHandleRef = useRef<LoadedPdfHandle | null>(null);
  const refHandleRef = useRef<LoadedPdfHandle | null>(null);
  const renderIdRef = useRef(0);
  const scanIdRef = useRef(0);
  const prevCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const refCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const unifiedCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const totalPages = Math.max(prevNumPages, refNumPages);
  const bothLoaded = Boolean(prevFile && refFile);
  const showingSideBySide = isWide && desktopViewMode === 'side-by-side';

  useToolHandoff('pdf-diff', {
    onFiles: (files) => {
      if (files.length >= 2) {
        setPrevFile(files[0]);
        setRefFile(files[1]);
      } else if (files[0]) {
        if (!prevFile) {
          setPrevFile(files[0]);
        } else {
          setRefFile(files[0]);
        }
      }
    },
  });

  useWorkflowStepOutput('pdf-diff', async () => {
    if (!activeRender?.textDiff) return null;
    const summary = activeRender.textDiff.unified || `Page ${activeRender.page}: ${statusBadgeLabel(activeRender.visualDiff.status)} (${activeRender.visualDiff.changePercent}% changed)`;
    return {
      kind: 'text',
      dataType: 'text',
      text: summary,
      filename: `pdf-diff-page-${activeRender.page}.diff`,
      mimeType: 'text/plain',
    };
  });

  // Load Previous PDF document handle
  useEffect(() => {
    let cancelled = false;
    const oldHandle = prevHandleRef.current;
    prevHandleRef.current = null;
    if (oldHandle) void oldHandle.destroy();

    if (!prevFile) {
      setPrevNumPages(0);
      setActiveRender(null);
      setPageStatuses({});
      return;
    }

    setLoadingDocs(true);
    setError(null);
    void loadPdfDocument(prevFile.bytes)
      .then((handle) => {
        if (cancelled) {
          void handle.destroy();
          return;
        }
        prevHandleRef.current = handle;
        setPrevNumPages(handle.numPages);
        setDocEpoch((e) => e + 1);
      })
      .catch((err) => {
        if (!cancelled) {
          setPrevNumPages(0);
          setError(err);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingDocs(false);
      });

    return () => {
      cancelled = true;
    };
  }, [prevFile]);

  // Load Reference PDF document handle
  useEffect(() => {
    let cancelled = false;
    const oldHandle = refHandleRef.current;
    refHandleRef.current = null;
    if (oldHandle) void oldHandle.destroy();

    if (!refFile) {
      setRefNumPages(0);
      setActiveRender(null);
      setPageStatuses({});
      return;
    }

    setLoadingDocs(true);
    setError(null);
    void loadPdfDocument(refFile.bytes)
      .then((handle) => {
        if (cancelled) {
          void handle.destroy();
          return;
        }
        refHandleRef.current = handle;
        setRefNumPages(handle.numPages);
        setDocEpoch((e) => e + 1);
      })
      .catch((err) => {
        if (!cancelled) {
          setRefNumPages(0);
          setError(err);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingDocs(false);
      });

    return () => {
      cancelled = true;
    };
  }, [refFile]);

  // Destroy any remaining handles on unmount
  useEffect(() => {
    return () => {
      const p = prevHandleRef.current;
      const r = refHandleRef.current;
      prevHandleRef.current = null;
      refHandleRef.current = null;
      if (p) void p.destroy();
      if (r) void r.destroy();
    };
  }, []);

  // Clamp currentPage when totalPages changes
  useEffect(() => {
    if (totalPages === 0) {
      setCurrentPage(1);
    } else if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [totalPages, currentPage]);

  // Render & diff the active page at full viewing resolution
  useEffect(() => {
    const prevHandle = prevHandleRef.current;
    const refHandle = refHandleRef.current;
    if (!bothLoaded || !prevHandle || !refHandle || totalPages === 0) {
      return;
    }

    const id = ++renderIdRef.current;
    setRenderingPage(true);
    setError(null);

    const run = async () => {
      try {
        const hasPrevPage = currentPage <= prevHandle.numPages;
        const hasRefPage = currentPage <= refHandle.numPages;

        const [prevRes, refRes] = await Promise.all([
          hasPrevPage ? prevHandle.renderPage(currentPage, RENDER_WIDTH_PX) : Promise.resolve(null),
          hasRefPage ? refHandle.renderPage(currentPage, RENDER_WIDTH_PX) : Promise.resolve(null),
        ]);
        if (renderIdRef.current !== id) return;

        const normalized = normalizePageBuffers(prevRes?.buffer ?? null, refRes?.buffer ?? null);
        const visualDiff = computePageVisualDiff(
          prevRes?.buffer ?? null,
          refRes?.buffer ?? null,
          tolerance,
          { prevTokens: prevRes?.tokens, refTokens: refRes?.tokens },
        );

        const prevText = prevRes?.text ?? '';
        const refText = refRes?.text ?? '';
        let textDiff: DiffResult | null = null;
        if (prevText || refText) {
          textDiff = await engines.text.diffTexts(prevText, refText, false);
          if (renderIdRef.current !== id) return;
        }

        setActiveRender({
          page: currentPage,
          visualDiff,
          prevRaw: normalized.prevData,
          refRaw: normalized.refData,
          prevText,
          refText,
          textDiff,
        });
        setPageStatuses((prev) => ({
          ...prev,
          [currentPage]: { status: visualDiff.status, changePercent: visualDiff.changePercent },
        }));
      } catch (err) {
        if (renderIdRef.current === id) {
          setError(err);
        }
      } finally {
        if (renderIdRef.current === id) {
          setRenderingPage(false);
        }
      }
    };

    void run();
  }, [bothLoaded, docEpoch, currentPage, tolerance, totalPages]);

  // Background progressive scan of all pages for the page strip & Prev/Next Change nav
  useEffect(() => {
    const prevHandle = prevHandleRef.current;
    const refHandle = refHandleRef.current;
    if (!bothLoaded || !prevHandle || !refHandle || totalPages <= 1) {
      return;
    }

    const id = ++scanIdRef.current;
    const runScan = async () => {
      for (let page = 1; page <= totalPages; page++) {
        if (scanIdRef.current !== id) return;
        try {
          const [prevRes, refRes] = await Promise.all([
            page <= prevHandle.numPages ? prevHandle.renderPage(page, SCAN_WIDTH_PX) : Promise.resolve(null),
            page <= refHandle.numPages ? refHandle.renderPage(page, SCAN_WIDTH_PX) : Promise.resolve(null),
          ]);
          if (scanIdRef.current !== id) return;
          const diff = computePageVisualDiff(
            prevRes?.buffer ?? null,
            refRes?.buffer ?? null,
            tolerance,
            { prevTokens: prevRes?.tokens, refTokens: refRes?.tokens },
          );
          setPageStatuses((prev) => ({
            ...prev,
            [page]: { status: diff.status, changePercent: diff.changePercent },
          }));
        } catch {
          // Ignore background scan errors; active page render surfaces real failures
        }
      }
    };

    void runScan();
    return () => {
      scanIdRef.current++;
    };
  }, [bothLoaded, docEpoch, totalPages, tolerance]);

  // Paint rendered diff buffers onto visible canvas(es)
  useEffect(() => {
    if (!activeRender) return;
    const { visualDiff, prevRaw, refRaw } = activeRender;
    if (showingSideBySide) {
      if (prevCanvasRef.current && activeRender.page <= prevNumPages) {
        drawDiffBufferToCanvas(
          prevCanvasRef.current,
          visualDiff.previousHighlighted,
          visualDiff.width,
          visualDiff.height,
          visualDiff.previousRegions,
          'previous',
          showHighlights,
          prevRaw,
        );
      }
      if (refCanvasRef.current && activeRender.page <= refNumPages) {
        drawDiffBufferToCanvas(
          refCanvasRef.current,
          visualDiff.referenceHighlighted,
          visualDiff.width,
          visualDiff.height,
          visualDiff.regions,
          'reference',
          showHighlights,
          refRaw,
        );
      }
    } else if (unifiedCanvasRef.current) {
      drawDiffBufferToCanvas(
        unifiedCanvasRef.current,
        visualDiff.unifiedOverlay,
        visualDiff.width,
        visualDiff.height,
        visualDiff.regions,
        'unified',
        showHighlights,
        refRaw,
      );
    }
  }, [activeRender, showingSideBySide, showHighlights, prevNumPages, refNumPages]);

  const changedPageNumbers = useMemo(
    () =>
      Object.entries(pageStatuses)
        .filter(([, s]) => s.status !== 'identical')
        .map(([p]) => Number(p))
        .sort((a, b) => a - b),
    [pageStatuses],
  );

  // Invalidate cached highlighted PDF whenever inputs or sensitivity change
  useEffect(() => {
    setExportedPdf(null);
  }, [prevFile, refFile, tolerance]);

  const handleSwap = useCallback(() => {
    setPrevFile(refFile);
    setRefFile(prevFile);
    setPageStatuses({});
  }, [prevFile, refFile]);

  const handleDownloadHighlightedPdf = useCallback(async () => {
    const prevHandle = prevHandleRef.current;
    const refHandle = refHandleRef.current;
    if (!prevHandle || !refHandle || refNumPages <= 0) return;

    if (exportedPdf) {
      await saveFile(exportedPdf.bytes, exportedPdf.filename, 'application/pdf');
      return;
    }

    setExportingPdf(true);
    setError(null);
    setExportProgress({
      current: 0,
      total: refNumPages,
      stage: 'Preparing highlighted PDF...',
    });
    try {
      const bytes = await buildHighlightedDiffPdf({
        prevHandle,
        refHandle,
        tolerance,
        onProgress: setExportProgress,
        encodeImagesToPdf: async (imgs) => {
          const out = await engines.pdf.imagesToPdf(imgs, true);
          return out.bytes;
        },
      });
      const filename = buildHighlightedDiffFilename(refFile?.name);
      setExportedPdf({ bytes, filename });
      await saveFile(bytes, filename, 'application/pdf');
    } catch (err) {
      setError(err);
    } finally {
      setExportingPdf(false);
      setExportProgress(null);
    }
  }, [exportedPdf, refFile?.name, refNumPages, tolerance]);

  const jumpToPrevChange = () => {
    const earlier = [...changedPageNumbers].reverse().find((p) => p < currentPage);
    if (earlier !== undefined) setCurrentPage(earlier);
  };

  const jumpToNextChange = () => {
    const later = changedPageNumbers.find((p) => p > currentPage);
    if (later !== undefined) setCurrentPage(later);
  };

  const hasPrevChange = changedPageNumbers.some((p) => p < currentPage);
  const hasNextChange = changedPageNumbers.some((p) => p > currentPage);
  const prevMissingThisPage = currentPage > prevNumPages;
  const refMissingThisPage = currentPage > refNumPages;

  const inputPanel = (
    <OptionGroup
      title="Compare Two PDF Documents"
      description={
        isWide
          ? 'Load a Previous PDF and a Reference PDF to compare pages side-by-side (or overlaid) with pixel and text highlights.'
          : 'Load a Previous PDF and a Reference PDF. On narrow screens, the Reference PDF is shown with all changes from the Previous PDF overlaid.'
      }
    >
      <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <FileDropzone
          accept="application/pdf,.pdf"
          label="Previous PDF (Before)"
          file={prevFile}
          onFile={(f) => {
            setPrevFile(f);
            setPageStatuses({});
            setError(null);
          }}
          onClear={() => {
            setPrevFile(null);
            setPageStatuses({});
            setError(null);
          }}
        />

        <div className="flex items-center justify-center md:pt-7">
          <button
            type="button"
            onClick={handleSwap}
            disabled={!prevFile && !refFile}
            aria-label="Swap Previous and Reference PDFs"
            title="Swap Previous and Reference PDFs"
            className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-border-default bg-surface-card px-3 text-xs font-medium text-text-primary transition-colors hover:border-border-strong hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <FileDropzone
          accept="application/pdf,.pdf"
          label="Reference PDF (After / Current)"
          file={refFile}
          onFile={(f) => {
            setRefFile(f);
            setPageStatuses({});
            setError(null);
          }}
          onClear={() => {
            setRefFile(null);
            setPageStatuses({});
            setError(null);
          }}
        />
      </div>

      {bothLoaded && totalPages > 0 && (
        <div className="mt-2 space-y-4 border-t border-border-default pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-label="Previous page"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-border-default bg-surface-card text-text-primary hover:border-border-strong disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="min-w-24 text-center font-mono text-xs font-medium tabular-nums text-text-primary">
                Page {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                aria-label="Next page"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-border-default bg-surface-card text-text-primary hover:border-border-strong disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>

              {totalPages > 1 && (
                <div className="ml-1 inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!hasPrevChange}
                    onClick={jumpToPrevChange}
                    className="min-h-9 rounded-lg border border-border-default bg-surface-subtle px-2.5 text-xs font-medium text-text-primary hover:border-border-strong disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    Prev Change
                  </button>
                  <button
                    type="button"
                    disabled={!hasNextChange}
                    onClick={jumpToNextChange}
                    className="min-h-9 rounded-lg border border-border-default bg-surface-subtle px-2.5 text-xs font-medium text-text-primary hover:border-border-strong disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    Next Change
                  </button>
                </div>
              )}
            </div>

            {isWide && (
              <SegmentedControl
                label="View Mode"
                options={[
                  { value: 'side-by-side', label: 'Side-by-Side' },
                  { value: 'overlay', label: 'Reference + Changes' },
                ]}
                value={desktopViewMode}
                onChange={setDesktopViewMode}
              />
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <ToggleField
              label="Highlight visual changes"
              checked={showHighlights}
              onChange={setShowHighlights}
            />
            <SliderField
              label="Diff Sensitivity (tolerance)"
              value={tolerance}
              min={5}
              max={80}
              defaultValue={24}
              onChange={setTolerance}
            />
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-xs border border-green-600/80 bg-green-500/30" aria-hidden="true" />
              Added in Reference
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-xs border border-amber-600/80 bg-amber-500/30" aria-hidden="true" />
              Modified
            </span>
          </div>
        </div>
      )}
    </OptionGroup>
  );

  const outputPanel = (
    <>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      <ProgressOverlay visible={exportingPdf} progress={exportProgress} />
      {bothLoaded && (loadingDocs || (renderingPage && !activeRender)) && (
        <div className="flex min-h-40 items-center justify-center rounded-2xl border border-border-default bg-surface-card p-6">
          <OgunLoader size="md" label={loadingDocs ? 'Loading PDFs locally...' : `Comparing page ${currentPage}...`} />
        </div>
      )}
      {bothLoaded && activeRender && (
        <>
          <ResultStatBar
            items={[
              {
                label: `Page ${activeRender.page}`,
                value: `${statusBadgeLabel(activeRender.visualDiff.status)}${
                  activeRender.visualDiff.status === 'changed'
                    ? ` (${activeRender.visualDiff.changePercent}%)`
                    : ''
                }`,
                tone: statusBadgeTone(activeRender.visualDiff.status),
              },
              {
                label: 'Changed Pages',
                value: `${changedPageNumbers.length} / ${totalPages}`,
              },
              ...(activeRender.textDiff
                ? [
                    {
                      label: 'Text Added',
                      value: `+${activeRender.textDiff.insertions}`,
                      tone: 'success' as const,
                    },
                    {
                      label: 'Text Removed',
                      value: `-${activeRender.textDiff.deletions}`,
                      tone: 'danger' as const,
                    },
                  ]
                : []),
            ]}
          />

          {refNumPages > 0 && (
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={exportingPdf}
                onClick={() => void handleDownloadHighlightedPdf()}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-accent-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-canvas"
              >
                {exportingPdf ? <OgunLoader size="xs" /> : <Download className="h-4 w-4" />}
                <span>{exportingPdf ? 'Building PDF...' : 'Download Highlighted PDF'}</span>
              </button>
              {exportedPdf && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      void shareFile(exportedPdf.bytes, exportedPdf.filename, 'application/pdf')
                    }
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border-default bg-surface-card px-4 py-2.5 text-sm font-medium text-text-primary hover:border-border-strong hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-canvas"
                  >
                    <Share2 className="h-4 w-4" />
                    Share
                  </button>
                  <OpenWithToolMenu
                    sourceToolId="pdf-diff"
                    binary={{
                      bytes: exportedPdf.bytes,
                      filename: exportedPdf.filename,
                      mimeType: 'application/pdf',
                    }}
                    dataType="pdf"
                  />
                </>
              )}
            </div>
          )}

          {totalPages > 1 && (
            <div
              role="navigation"
              aria-label="Pages"
              className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-border-default bg-surface-card p-3"
            >
              {Array.from({ length: totalPages }, (_, idx) => {
                const pageNum = idx + 1;
                const info = pageStatuses[pageNum];
                const isActive = pageNum === currentPage;
                const statusStyle = !info
                  ? 'border-border-default bg-surface-subtle text-text-muted'
                  : info.status === 'added'
                    ? 'border-green-600/50 bg-green-500/15 text-green-700 dark:text-green-400'
                    : info.status === 'removed'
                      ? 'border-red-600/50 bg-red-500/15 text-red-700 dark:text-red-400'
                      : info.status === 'changed'
                        ? 'border-amber-600/50 bg-amber-500/15 text-amber-700 dark:text-amber-400'
                        : 'border-border-default bg-surface-subtle text-text-secondary';
                return (
                  <button
                    key={pageNum}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => setCurrentPage(pageNum)}
                    className={`min-h-8 min-w-10 rounded-lg border px-2 font-mono text-xs tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${statusStyle} ${
                      isActive ? 'ring-2 ring-accent font-semibold' : ''
                    }`}
                  >
                    P{pageNum}
                  </button>
                );
              })}
            </div>
          )}

          {showingSideBySide ? (
            <div className="grid grid-cols-2 gap-4">
              <section
                data-testid="pdf-diff-pane-previous"
                className="flex flex-col overflow-hidden rounded-2xl border border-border-default bg-surface-card"
              >
                <div className="flex items-center justify-between gap-2 border-b border-border-default px-3.5 py-2.5">
                  <div className="min-w-0">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                      Previous PDF (Before)
                    </h2>
                    <p className="truncate text-xs text-text-secondary">{prevFile?.name}</p>
                  </div>
                  <span className="shrink-0 rounded-md bg-surface-subtle px-2 py-0.5 font-mono text-[11px] tabular-nums text-text-muted">
                    Page {currentPage}
                  </span>
                </div>
                <div className="flex min-h-64 items-center justify-center bg-surface-subtle p-3">
                  {prevMissingThisPage ? (
                    <div className="rounded-xl border border-green-600/40 bg-green-500/10 px-4 py-6 text-center text-xs font-medium text-green-700 dark:text-green-400">
                      Page not in Previous PDF (Added in Reference)
                    </div>
                  ) : (
                    <canvas
                      ref={prevCanvasRef}
                      aria-label={`Previous PDF page ${currentPage} with modified areas highlighted`}
                      className="block h-auto w-full rounded-lg border border-border-default bg-white shadow-sm"
                    />
                  )}
                </div>
              </section>

              <section
                data-testid="pdf-diff-pane-reference"
                className="flex flex-col overflow-hidden rounded-2xl border border-border-default bg-surface-card"
              >
                <div className="flex items-center justify-between gap-2 border-b border-border-default px-3.5 py-2.5">
                  <div className="min-w-0">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                      Reference PDF (After)
                    </h2>
                    <p className="truncate text-xs text-text-secondary">{refFile?.name}</p>
                  </div>
                  <span className="shrink-0 rounded-md bg-surface-subtle px-2 py-0.5 font-mono text-[11px] tabular-nums text-text-muted">
                    Page {currentPage}
                  </span>
                </div>
                <div className="flex min-h-64 items-center justify-center bg-surface-subtle p-3">
                  {refMissingThisPage ? (
                    <div className="rounded-xl border border-red-600/40 bg-red-500/10 px-4 py-6 text-center text-xs font-medium text-red-700 dark:text-red-400">
                      Page removed in Reference PDF
                    </div>
                  ) : (
                    <canvas
                      ref={refCanvasRef}
                      aria-label={`Reference PDF page ${currentPage} with added and modified areas highlighted`}
                      className="block h-auto w-full rounded-lg border border-border-default bg-white shadow-sm"
                    />
                  )}
                </div>
              </section>
            </div>
          ) : (
            <section
              data-testid="pdf-diff-pane-unified"
              className="flex flex-col overflow-hidden rounded-2xl border border-border-default bg-surface-card"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-default px-3.5 py-2.5">
                <div className="min-w-0">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                    Reference PDF + Changes
                  </h2>
                  <p className="truncate text-xs text-text-secondary">
                    {refFile?.name} — changes from {prevFile?.name}
                  </p>
                </div>
                <span className="shrink-0 rounded-md bg-surface-subtle px-2 py-0.5 font-mono text-[11px] tabular-nums text-text-muted">
                  Page {currentPage}
                </span>
              </div>
              {refMissingThisPage && (
                <div className="border-b border-red-600/30 bg-red-500/10 px-3.5 py-2 text-xs font-medium text-red-700 dark:text-red-400">
                  This page exists in the Previous PDF but was removed in the Reference PDF.
                </div>
              )}
              <div className="flex min-h-64 items-center justify-center bg-surface-subtle p-3">
                <canvas
                  ref={unifiedCanvasRef}
                  aria-label={`Reference PDF page ${currentPage} with changes from Previous PDF overlaid`}
                  className="block h-auto w-full rounded-lg border border-border-default bg-white shadow-sm"
                />
              </div>
            </section>
          )}

          <section className="overflow-hidden rounded-2xl border border-border-default bg-surface-card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-default px-4 py-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                Page {activeRender.page} Text Diff
              </h2>
              {activeRender.textDiff && activeRender.textDiff.unified && (
                <ActionBar copyValue={activeRender.textDiff.unified} />
              )}
            </div>
            {!activeRender.prevText && !activeRender.refText ? (
              <p className="px-4 py-4 text-xs text-text-muted">
                No selectable text detected on this page (it may be scanned or image-only). Visual diff highlights above still reflect pixel changes.
              </p>
            ) : activeRender.textDiff &&
              activeRender.textDiff.insertions === 0 &&
              activeRender.textDiff.deletions === 0 ? (
              <p className="px-4 py-4 text-xs text-text-muted">
                Extracted text on page {activeRender.page} is identical between both PDFs.
              </p>
            ) : (
              <div className="max-h-96 overflow-auto font-mono text-xs tabular-nums">
                {activeRender.textDiff?.lines.map((line, i) => (
                  <div
                    key={i}
                    className={`flex gap-3 border-b border-border-default/40 px-3 py-1 ${
                      line.tag === 'insert'
                        ? 'bg-status-success/10 text-status-success'
                        : line.tag === 'delete'
                          ? 'bg-status-danger/10 text-status-danger'
                          : 'text-text-primary'
                    }`}
                  >
                    <span className="w-8 shrink-0 text-right text-text-muted">
                      {line.leftLine ?? ''}
                    </span>
                    <span className="w-8 shrink-0 text-right text-text-muted">
                      {line.rightLine ?? ''}
                    </span>
                    <span className="w-3 shrink-0 font-bold">
                      {line.tag === 'insert' ? '+' : line.tag === 'delete' ? '-' : ' '}
                    </span>
                    <span className="whitespace-pre-wrap break-all">{line.text}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </>
  );

  return (
    <ToolShell
      tool={TOOL}
      layout="stacked"
      inputPanel={inputPanel}
      outputPanel={outputPanel}
    />
  );
}
