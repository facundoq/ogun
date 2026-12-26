import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  FolderOpen,
  Info,
  List,
  Lock,
  Maximize2,
  RotateCw,
  Search,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  ActionBar,
  ErrorBanner,
  FileDropzone,
  OgunLoader,
  OptionGroup,
  ToolShell,
  type LoadedFile,
} from '../../components/ui';
import { formatBytes, readRawFilesToLoaded, useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';
import './pdfViewer.css';
import {
  ZOOM_STEP,
  clampZoom,
  computeFitWidthScale,
  highlightSearchMatchesInTextLayer,
  isPasswordRequiredError,
  openPdfDocument,
  searchPageTexts,
  type PdfOutlineItem,
  type PdfSearchMatch,
  type PdfViewerDocument,
} from './pdfViewerEngine';

const TOOL = getToolById('pdf-viewer');
const DEFAULT_CONTAINER_WIDTH = 820;

type ViewMode = 'continuous' | 'single';

interface PdfPageViewProps {
  doc: PdfViewerDocument;
  pageNumber: number;
  scale: number;
  rotation: number;
  shouldRender: boolean;
  estimatedWidth: number;
  estimatedHeight: number;
  searchQuery: string;
  registerRef: (page: number, el: HTMLDivElement | null) => void;
}

function PdfPageView({
  doc,
  pageNumber,
  scale,
  rotation,
  shouldRender,
  estimatedWidth,
  estimatedHeight,
  searchQuery,
  registerRef,
}: PdfPageViewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);
  const [renderedSize, setRenderedSize] = useState<{ width: number; height: number } | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const textLayerContainer = textLayerRef.current;
    if (!shouldRender || !canvas) {
      if (textLayerContainer) textLayerContainer.replaceChildren();
      return;
    }

    let cancelled = false;
    setPageError(null);
    const handle = doc.renderPageToCanvas({
      pageNumber,
      canvas,
      textLayerContainer,
      scale,
      rotation,
    });

    void handle.promise
      .then((size) => {
        if (cancelled) return;
        if (size.width > 0 && size.height > 0) {
          setRenderedSize(size);
        }
        highlightSearchMatchesInTextLayer(textLayerContainer, searchQuery);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (
          typeof err === 'object' &&
          err !== null &&
          (err as { name?: unknown }).name === 'RenderingCancelledException'
        ) {
          return;
        }
        setPageError(err instanceof Error ? err.message : 'Failed to render this page.');
      });

    return () => {
      cancelled = true;
      handle.cancel();
    };
  }, [doc, pageNumber, scale, rotation, shouldRender]);

  useEffect(() => {
    if (shouldRender) {
      highlightSearchMatchesInTextLayer(textLayerRef.current, searchQuery);
    }
  }, [searchQuery, shouldRender]);

  const width = renderedSize?.width ?? estimatedWidth;
  const height = renderedSize?.height ?? estimatedHeight;

  return (
    <div
      ref={(el) => registerRef(pageNumber, el)}
      data-page={pageNumber}
      data-testid={`pdf-viewer-page-${pageNumber}`}
      className="mx-auto flex flex-col items-center gap-1.5"
    >
      <div
        className="relative overflow-hidden rounded-lg border border-border-default bg-white shadow-sm"
        style={{ width: `${Math.max(1, Math.round(width))}px`, minHeight: `${Math.max(1, Math.round(height))}px` }}
      >
        <canvas
          ref={canvasRef}
          aria-label={`PDF page ${pageNumber}`}
          className="block bg-white"
        />
        <div ref={textLayerRef} className="ogun-pdf-text-layer" />
        {pageError && (
          <div className="absolute inset-0 flex items-center justify-center bg-surface-card/90 p-4 text-center text-xs text-status-danger">
            {pageError}
          </div>
        )}
      </div>
      <span className="font-mono text-[11px] tabular-nums text-text-muted">Page {pageNumber}</span>
    </div>
  );
}

function OutlineList({
  items,
  depth = 0,
  onSelectPage,
}: {
  items: PdfOutlineItem[];
  depth?: number;
  onSelectPage: (page: number) => void;
}) {
  return (
    <ul className={depth > 0 ? 'ml-3 border-l border-border-default pl-2.5' : 'space-y-0.5'}>
      {items.map((item, idx) => (
        <li key={`${item.title}-${depth}-${idx}`}>
          <button
            type="button"
            disabled={item.page === null}
            onClick={() => {
              if (item.page !== null) onSelectPage(item.page);
            }}
            className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-text-primary transition-colors hover:bg-surface-subtle disabled:cursor-default disabled:text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <span className="truncate">{item.title}</span>
            {item.page !== null && (
              <span className="shrink-0 font-mono text-[11px] tabular-nums text-text-muted">
                {item.page}
              </span>
            )}
          </button>
          {item.items.length > 0 && (
            <OutlineList items={item.items} depth={depth + 1} onSelectPage={onSelectPage} />
          )}
        </li>
      ))}
    </ul>
  );
}

export default function PdfViewerTool() {
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [doc, setDoc] = useState<PdfViewerDocument | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const [passwordPrompt, setPasswordPrompt] = useState<'needed' | 'incorrect' | null>(null);
  const [passwordInput, setPasswordInput] = useState('');
  const [submittedPassword, setSubmittedPassword] = useState<string | undefined>(undefined);

  const [basePageSize, setBasePageSize] = useState<{ width: number; height: number }>({
    width: 612,
    height: 792,
  });
  const [outline, setOutline] = useState<PdfOutlineItem[]>([]);
  const [containerWidth, setContainerWidth] = useState(DEFAULT_CONTAINER_WIDTH);

  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [fitWidth, setFitWidth] = useState(true);
  const [manualScale, setManualScale] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [viewMode, setViewMode] = useState<ViewMode>('continuous');

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchMatches, setSearchMatches] = useState<PdfSearchMatch[]>([]);
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);

  const [outlineOpen, setOutlineOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [dragging, setDragging] = useState(false);

  const [visiblePages, setVisiblePages] = useState<number[]>([1]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const pageRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const ratiosRef = useRef<Map<number, number>>(new Map());

  const loadNewFile = useCallback((nextFile: LoadedFile | null) => {
    setFile(nextFile);
    setDoc(null);
    setError(null);
    setPasswordPrompt(null);
    setPasswordInput('');
    setSubmittedPassword(undefined);
    setCurrentPage(1);
    setPageInput('1');
    setRotation(0);
    setSearchOpen(false);
    setSearchQuery('');
    setSearchMatches([]);
    setActiveMatchIdx(0);
    setOutline([]);
    setOutlineOpen(false);
    setInfoOpen(false);
    setVisiblePages([1]);
    pageRefs.current.clear();
    ratiosRef.current.clear();
  }, []);

  useToolHandoff('pdf-viewer', {
    onFiles: (files) => {
      if (files[0]) loadNewFile(files[0]);
    },
  });

  // Load PDF document and clean up on file/password change or unmount
  useEffect(() => {
    if (!file) {
      setDoc(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    let opened: PdfViewerDocument | null = null;
    setLoading(true);
    setError(null);

    void openPdfDocument(file.bytes, submittedPassword)
      .then(async (pdfDoc) => {
        opened = pdfDoc;
        if (cancelled) {
          await pdfDoc.destroy();
          return;
        }
        setPasswordPrompt(null);
        setDoc(pdfDoc);
        try {
          const [firstSize, loadedOutline] = await Promise.all([
            pdfDoc.getPageSize(1),
            pdfDoc.getOutline(),
          ]);
          if (cancelled) return;
          setBasePageSize(firstSize);
          setOutline(loadedOutline);
        } catch {
          // Keep defaults if page 1 size or outline cannot be read
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setDoc(null);
        const pwState = isPasswordRequiredError(err);
        if (pwState) {
          setPasswordPrompt(pwState);
        } else {
          setError(err);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      if (opened) {
        void opened.destroy();
      }
    };
  }, [file, submittedPassword]);

  // Keep page input synchronized with currentPage
  useEffect(() => {
    setPageInput(String(currentPage));
  }, [currentPage]);

  // Measure reading stage width for Fit Width scale
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const update = () => {
      if (el.clientWidth > 0) {
        setContainerWidth(el.clientWidth);
      }
    };
    update();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [doc, file]);

  const effectiveBaseWidth = rotation % 180 !== 0 ? basePageSize.height : basePageSize.width;
  const effectiveBaseHeight = rotation % 180 !== 0 ? basePageSize.width : basePageSize.height;
  const activeScale = useMemo(
    () =>
      fitWidth
        ? computeFitWidthScale(effectiveBaseWidth, containerWidth, 32)
        : clampZoom(manualScale),
    [fitWidth, effectiveBaseWidth, containerWidth, manualScale],
  );

  const registerPageRef = useCallback((page: number, el: HTMLDivElement | null) => {
    if (el) {
      pageRefs.current.set(page, el);
    } else {
      pageRefs.current.delete(page);
    }
  }, []);

  const goToPage = useCallback(
    (target: number) => {
      if (!doc) return;
      const clamped = Math.max(1, Math.min(doc.numPages, Math.round(target)));
      setCurrentPage(clamped);
      if (viewMode === 'continuous') {
        const el = pageRefs.current.get(clamped);
        if (el && typeof el.scrollIntoView === 'function') {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    },
    [doc, viewMode],
  );

  // Track visible pages in continuous mode via IntersectionObserver
  useEffect(() => {
    if (!doc || viewMode !== 'continuous') return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisiblePages([currentPage]);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const ratios = ratiosRef.current;
        for (const entry of entries) {
          const p = Number(entry.target.getAttribute('data-page'));
          if (!Number.isFinite(p)) continue;
          if (entry.isIntersecting) {
            ratios.set(p, Math.max(entry.intersectionRatio, 0.01));
          } else {
            ratios.delete(p);
          }
        }

        if (ratios.size === 0) return;

        const visible = new Set<number>();
        let bestPage = 1;
        let bestRatio = -1;
        for (const [p, ratio] of ratios.entries()) {
          if (ratio > bestRatio) {
            bestRatio = ratio;
            bestPage = p;
          }
          for (let delta = -1; delta <= 1; delta++) {
            const candidate = p + delta;
            if (candidate >= 1 && candidate <= doc.numPages) {
              visible.add(candidate);
            }
          }
        }
        setVisiblePages(Array.from(visible).sort((a, b) => a - b));
        setCurrentPage(bestPage);
      },
      { rootMargin: '400px 0px', threshold: [0, 0.25, 0.5, 0.75, 1] },
    );

    for (const el of pageRefs.current.values()) {
      observer.observe(el);
    }

    return () => {
      observer.disconnect();
      ratiosRef.current.clear();
    };
  }, [doc, viewMode]);

  // Fallback page sync when IntersectionObserver is unavailable in continuous mode
  useEffect(() => {
    if (!doc || viewMode !== 'continuous' || typeof IntersectionObserver !== 'undefined') return;
    setVisiblePages([currentPage]);
  }, [doc, viewMode, currentPage]);

  // Search across all PDF pages (debounced)
  useEffect(() => {
    if (!doc || !searchQuery.trim()) {
      setSearchMatches([]);
      setActiveMatchIdx(0);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const texts: string[] = [];
          for (let p = 1; p <= doc.numPages; p++) {
            if (cancelled) return;
            texts.push(await doc.getPageText(p));
          }
          if (cancelled) return;
          const found = searchPageTexts(texts, searchQuery);
          setSearchMatches(found);
          setActiveMatchIdx(0);
          if (found[0]) {
            goToPage(found[0].page);
          }
        } catch {
          if (!cancelled) setSearchMatches([]);
        } finally {
          if (!cancelled) setSearching(false);
        }
      })();
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [doc, searchQuery, goToPage]);

  const handleZoomIn = useCallback(() => {
    setFitWidth(false);
    setManualScale((prev) => clampZoom((fitWidth ? activeScale : prev) + ZOOM_STEP));
  }, [fitWidth, activeScale]);

  const handleZoomOut = useCallback(() => {
    setFitWidth(false);
    setManualScale((prev) => clampZoom((fitWidth ? activeScale : prev) - ZOOM_STEP));
  }, [fitWidth, activeScale]);

  const handleFitWidth = useCallback(() => {
    setFitWidth(true);
  }, []);

  const handleRotate = useCallback(() => {
    setRotation((r) => (r + 90) % 360);
  }, []);

  const openFindBar = useCallback(() => {
    setSearchOpen(true);
    setTimeout(() => searchInputRef.current?.focus(), 0);
  }, []);

  const jumpToMatch = useCallback(
    (delta: number) => {
      if (searchMatches.length === 0) return;
      const next = (activeMatchIdx + delta + searchMatches.length) % searchMatches.length;
      setActiveMatchIdx(next);
      goToPage(searchMatches[next].page);
    },
    [searchMatches, activeMatchIdx, goToPage],
  );

  // Keyboard shortcuts when reading PDF
  useEffect(() => {
    if (!doc) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        openFindBar();
        return;
      }

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        goToPage(currentPage - 1);
      } else if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        goToPage(currentPage + 1);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        handleZoomIn();
      } else if (e.key === '-') {
        e.preventDefault();
        handleZoomOut();
      } else if (e.key === '0') {
        e.preventDefault();
        handleFitWidth();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [doc, currentPage, goToPage, handleZoomIn, handleZoomOut, handleFitWidth, openFindBar]);

  const handlePasswordSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!passwordInput) return;
    setSubmittedPassword(passwordInput);
  };

  const handleOpenRawFiles = async (raw: FileList | File[]) => {
    const loaded = await readRawFilesToLoaded(raw);
    if (loaded[0]) {
      loadNewFile(loaded[0]);
    }
  };

  const visibleSet = useMemo(() => new Set(visiblePages), [visiblePages]);
  const estimatedPageW = Math.max(1, Math.round(effectiveBaseWidth * activeScale));
  const estimatedPageH = Math.max(1, Math.round(effectiveBaseHeight * activeScale));

  const body = !file ? (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      <OptionGroup
        title="Open a PDF Document"
        description="Read, zoom, search, and inspect PDFs 100% locally in your browser or device — then save, share, or hand off to any other Ogun PDF tool."
      >
        <FileDropzone
          accept="application/pdf,.pdf"
          label="Drop a PDF file or browse"
          file={null}
          onFile={(f) => loadNewFile(f)}
          onClear={() => loadNewFile(null)}
        />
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
      className={`flex flex-1 flex-col ${dragging ? 'ring-2 ring-inset ring-accent' : ''}`}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        aria-label="Open another PDF file"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleOpenRawFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />

      {/* Sticky Viewer Toolbar */}
      <div className="sticky top-[calc(env(safe-area-inset-top)+4.05rem)] z-20 border-y border-border-default bg-surface-card/95 backdrop-blur-sm px-3 py-2.5 sm:px-4">
        <div className="mx-auto flex max-w-6xl flex-col gap-2.5">
          {/* Primary bar: file info, Open PDF, Save/Share/Open with Tool */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="max-w-[14rem] truncate text-sm font-medium text-text-primary sm:max-w-xs">
                {file.name}
              </span>
              <span className="rounded-md bg-surface-subtle px-2 py-0.5 font-mono text-[11px] tabular-nums text-text-muted">
                {formatBytes(file.size)}
              </span>
              {doc && (
                <span className="rounded-md bg-surface-subtle px-2 py-0.5 font-mono text-[11px] tabular-nums text-text-muted">
                  {doc.numPages} {doc.numPages === 1 ? 'page' : 'pages'}
                </span>
              )}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border-default bg-surface-subtle px-2.5 text-xs font-medium text-text-primary transition-colors hover:border-border-strong hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Open PDF</span>
              </button>
            </div>

            <ActionBar
              sourceToolId="pdf-viewer"
              outputDataType="pdf"
              binary={{
                bytes: file.bytes,
                filename: file.name,
                mimeType: 'application/pdf',
              }}
            />
          </div>

          {/* Reader controls bar */}
          {doc && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-default/70 pt-2">
              {/* Page navigation */}
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Previous page"
                  disabled={currentPage <= 1}
                  onClick={() => goToPage(currentPage - 1)}
                  className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-border-default bg-surface-subtle text-text-primary hover:border-border-strong disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <input
                  type="number"
                  min={1}
                  max={doc.numPages}
                  aria-label="Current page"
                  value={pageInput}
                  onChange={(e) => {
                    const v = e.target.value;
                    setPageInput(v);
                    const n = Number(v);
                    if (Number.isInteger(n) && n >= 1 && n <= doc.numPages) {
                      goToPage(n);
                    }
                  }}
                  onBlur={() => setPageInput(String(currentPage))}
                  className="h-9 w-14 rounded-lg border border-border-default bg-surface-subtle px-2 text-center font-mono text-xs tabular-nums text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
                />
                <span className="font-mono text-xs tabular-nums text-text-muted">
                  / {doc.numPages}
                </span>
                <button
                  type="button"
                  aria-label="Next page"
                  disabled={currentPage >= doc.numPages}
                  onClick={() => goToPage(currentPage + 1)}
                  className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-border-default bg-surface-subtle text-text-primary hover:border-border-strong disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {/* Zoom controls */}
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Zoom out"
                  onClick={handleZoomOut}
                  className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-border-default bg-surface-subtle text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <ZoomOut className="h-4 w-4" aria-hidden="true" />
                </button>
                <span
                  data-testid="pdf-viewer-zoom-readout"
                  className="min-w-12 text-center font-mono text-xs font-medium tabular-nums text-text-primary"
                >
                  {fitWidth ? 'Fit' : `${Math.round(activeScale * 100)}%`}
                </span>
                <button
                  type="button"
                  aria-label="Zoom in"
                  onClick={handleZoomIn}
                  className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-border-default bg-surface-subtle text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <ZoomIn className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-pressed={fitWidth}
                  onClick={handleFitWidth}
                  className={`inline-flex min-h-9 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    fitWidth
                      ? 'border-accent/50 bg-accent-soft text-accent'
                      : 'border-border-default bg-surface-subtle text-text-primary hover:border-border-strong'
                  }`}
                >
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Fit Width</span>
                </button>
              </div>

              {/* View mode, rotate, find, outline, info */}
              <div className="flex flex-wrap items-center gap-1.5">
                <div
                  role="group"
                  aria-label="Page layout"
                  className="inline-flex items-center rounded-lg border border-border-default bg-surface-subtle p-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={viewMode === 'continuous'}
                    onClick={() => setViewMode('continuous')}
                    className={`min-h-8 rounded-md px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      viewMode === 'continuous'
                        ? 'bg-surface-card text-accent shadow-xs'
                        : 'text-text-muted hover:text-text-primary'
                    }`}
                  >
                    Continuous
                  </button>
                  <button
                    type="button"
                    aria-pressed={viewMode === 'single'}
                    onClick={() => setViewMode('single')}
                    className={`min-h-8 rounded-md px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      viewMode === 'single'
                        ? 'bg-surface-card text-accent shadow-xs'
                        : 'text-text-muted hover:text-text-primary'
                    }`}
                  >
                    Single Page
                  </button>
                </div>

                <button
                  type="button"
                  aria-label="Rotate 90° clockwise"
                  title="Rotate view 90° clockwise"
                  onClick={handleRotate}
                  className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-border-default bg-surface-subtle text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <RotateCw className="h-4 w-4" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  aria-expanded={searchOpen}
                  onClick={() => (searchOpen ? setSearchOpen(false) : openFindBar())}
                  className={`inline-flex min-h-9 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    searchOpen
                      ? 'border-accent/50 bg-accent-soft text-accent'
                      : 'border-border-default bg-surface-subtle text-text-primary hover:border-border-strong'
                  }`}
                >
                  <Search className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Find</span>
                </button>

                {outline.length > 0 && (
                  <button
                    type="button"
                    aria-expanded={outlineOpen}
                    onClick={() => setOutlineOpen((v) => !v)}
                    className={`inline-flex min-h-9 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      outlineOpen
                        ? 'border-accent/50 bg-accent-soft text-accent'
                        : 'border-border-default bg-surface-subtle text-text-primary hover:border-border-strong'
                    }`}
                  >
                    <List className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Outline</span>
                  </button>
                )}

                <button
                  type="button"
                  aria-expanded={infoOpen}
                  onClick={() => setInfoOpen((v) => !v)}
                  className={`inline-flex min-h-9 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    infoOpen
                      ? 'border-accent/50 bg-accent-soft text-accent'
                      : 'border-border-default bg-surface-subtle text-text-primary hover:border-border-strong'
                  }`}
                >
                  <Info className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Info</span>
                </button>
              </div>
            </div>
          )}

          {/* Inline Find bar */}
          {doc && searchOpen && (
            <div className="flex flex-wrap items-center gap-2 border-t border-border-default/70 pt-2">
              <div className="relative flex-1 min-w-44">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted"
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  type="search"
                  aria-label="Search inside PDF"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      jumpToMatch(e.shiftKey ? -1 : 1);
                    } else if (e.key === 'Escape') {
                      setSearchOpen(false);
                    }
                  }}
                  placeholder="Find text across all pages..."
                  className="h-9 w-full rounded-lg border border-border-default bg-surface-subtle pl-8 pr-3 text-xs text-text-primary placeholder:text-text-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
                />
              </div>
              <span className="min-w-20 font-mono text-xs tabular-nums text-text-muted">
                {searching
                  ? 'Searching…'
                  : !searchQuery.trim()
                    ? ''
                    : searchMatches.length === 0
                      ? 'No matches'
                      : `${activeMatchIdx + 1} / ${searchMatches.length} pages`}
              </span>
              <button
                type="button"
                aria-label="Previous match"
                disabled={searchMatches.length === 0}
                onClick={() => jumpToMatch(-1)}
                className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-border-default bg-surface-subtle text-text-primary hover:border-border-strong disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Next match"
                disabled={searchMatches.length === 0}
                onClick={() => jumpToMatch(1)}
                className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-border-default bg-surface-subtle text-text-primary hover:border-border-strong disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Close search"
                onClick={() => {
                  setSearchQuery('');
                  setSearchOpen(false);
                }}
                className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-border-default bg-surface-subtle text-text-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Collapsible Outline panel */}
          {doc && outlineOpen && outline.length > 0 && (
            <nav
              aria-label="PDF outline"
              className="max-h-56 overflow-y-auto rounded-xl border border-border-default bg-surface-canvas p-2.5"
            >
              <OutlineList
                items={outline}
                onSelectPage={(page) => {
                  goToPage(page);
                  setOutlineOpen(false);
                }}
              />
            </nav>
          )}

          {/* Collapsible Document Info panel */}
          {doc && infoOpen && (
            <dl
              aria-label="PDF metadata"
              className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-xl border border-border-default bg-surface-canvas px-3.5 py-2.5 text-xs sm:grid-cols-3 lg:grid-cols-5"
            >
              {doc.metadata.title && (
                <div>
                  <dt className="text-text-muted">Title</dt>
                  <dd className="truncate font-medium text-text-primary">{doc.metadata.title}</dd>
                </div>
              )}
              {doc.metadata.author && (
                <div>
                  <dt className="text-text-muted">Author</dt>
                  <dd className="truncate font-medium text-text-primary">{doc.metadata.author}</dd>
                </div>
              )}
              {doc.metadata.subject && (
                <div>
                  <dt className="text-text-muted">Subject</dt>
                  <dd className="truncate font-medium text-text-primary">{doc.metadata.subject}</dd>
                </div>
              )}
              <div>
                <dt className="text-text-muted">Pages</dt>
                <dd className="font-mono font-medium tabular-nums text-text-primary">
                  {doc.numPages}
                </dd>
              </div>
              <div>
                <dt className="text-text-muted">Size</dt>
                <dd className="font-mono font-medium tabular-nums text-text-primary">
                  {formatBytes(file.size)}
                </dd>
              </div>
            </dl>
          )}
        </div>
      </div>

      {/* Document Reading Stage */}
      <div
        ref={stageRef}
        className="flex-1 overflow-auto bg-surface-subtle/70 px-3 py-5 sm:px-4 sm:py-6"
      >
        <div className="mx-auto max-w-6xl space-y-4">
          <ErrorBanner error={error} onDismiss={() => setError(null)} />

          {loading && !passwordPrompt && (
            <div className="flex min-h-56 items-center justify-center rounded-2xl border border-border-default bg-surface-card p-6">
              <OgunLoader size="md" label="Opening PDF locally..." />
            </div>
          )}

          {passwordPrompt && (
            <form
              aria-label="Unlock password-protected PDF"
              onSubmit={handlePasswordSubmit}
              className="mx-auto max-w-md space-y-3 rounded-2xl border border-border-default bg-surface-card p-5 shadow-xs"
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                  <Lock className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-text-primary">
                    Password-Protected PDF
                  </h2>
                  <p className="text-xs text-text-muted">
                    Enter the document password to view it locally.
                  </p>
                </div>
              </div>

              {passwordPrompt === 'incorrect' && (
                <p role="alert" className="text-xs font-medium text-status-danger">
                  Incorrect password. Please try again.
                </p>
              )}

              <div className="flex flex-wrap gap-2">
                <input
                  type="password"
                  aria-label="PDF password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Enter PDF password"
                  className="min-h-10 min-w-0 flex-1 rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
                />
                <button
                  type="submit"
                  disabled={!passwordInput}
                  className="inline-flex min-h-10 items-center justify-center rounded-xl bg-accent px-4 text-xs font-semibold text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  Unlock &amp; View
                </button>
              </div>
              <p className="text-xs text-text-muted">
                Tip: Use <strong className="font-medium text-text-primary">Open with Tool → PDF Unlocker</strong> to permanently remove password protection.
              </p>
            </form>
          )}

          {doc && !loading && !passwordPrompt && (
            <div className="space-y-6">
              {viewMode === 'single' ? (
                <PdfPageView
                  doc={doc}
                  pageNumber={currentPage}
                  scale={activeScale}
                  rotation={rotation}
                  shouldRender
                  estimatedWidth={estimatedPageW}
                  estimatedHeight={estimatedPageH}
                  searchQuery={searchQuery}
                  registerRef={registerPageRef}
                />
              ) : (
                Array.from({ length: doc.numPages }, (_, i) => {
                  const pageNum = i + 1;
                  return (
                    <PdfPageView
                      key={pageNum}
                      doc={doc}
                      pageNumber={pageNum}
                      scale={activeScale}
                      rotation={rotation}
                      shouldRender={visibleSet.has(pageNum)}
                      estimatedWidth={estimatedPageW}
                      estimatedHeight={estimatedPageH}
                      searchQuery={searchQuery}
                      registerRef={registerPageRef}
                    />
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return <ToolShell tool={TOOL} layout="studio" inputPanel={body} outputPanel={null} />;
}
