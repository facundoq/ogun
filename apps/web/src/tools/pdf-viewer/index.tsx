import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  FolderOpen,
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
  type TouchEvent,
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
  computeFitPageScale,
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
const DEFAULT_CONTAINER_HEIGHT = 640;
const SWIPE_THRESHOLD_PX = 50;

type ViewMode = 'single' | 'continuous';
type FitMode = 'page' | 'width' | 'custom';

interface PdfPageViewProps {
  doc: PdfViewerDocument;
  pageNumber: number;
  scale: number;
  rotation: number;
  shouldRender: boolean;
  estimatedWidth: number;
  estimatedHeight: number;
  searchQuery: string;
  showCaption?: boolean;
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
  showCaption = true,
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
      className="m-auto flex flex-col items-center gap-1.5"
    >
      <div
        className="relative overflow-hidden rounded-lg border border-border-default bg-white shadow-sm"
        style={{
          width: `${Math.max(1, Math.round(width))}px`,
          minHeight: `${Math.max(1, Math.round(height))}px`,
        }}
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
      {showCaption && (
        <span className="font-mono text-[11px] tabular-nums text-text-muted">
          Page {pageNumber}
        </span>
      )}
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
  const [containerSize, setContainerSize] = useState({
    width: DEFAULT_CONTAINER_WIDTH,
    height: DEFAULT_CONTAINER_HEIGHT,
  });

  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [fitMode, setFitMode] = useState<FitMode>('page');
  const [manualScale, setManualScale] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [viewMode, setViewMode] = useState<ViewMode>('single');

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchMatches, setSearchMatches] = useState<PdfSearchMatch[]>([]);
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);

  const [outlineOpen, setOutlineOpen] = useState(false);
  const [dragging, setDragging] = useState(false);

  const [visiblePages, setVisiblePages] = useState<number[]>([1]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const pageRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const ratiosRef = useRef<Map<number, number>>(new Map());
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const loadNewFile = useCallback((nextFile: LoadedFile | null) => {
    setFile(nextFile);
    setDoc(null);
    setError(null);
    setPasswordPrompt(null);
    setPasswordInput('');
    setSubmittedPassword(undefined);
    setCurrentPage(1);
    setPageInput('1');
    setFitMode('page');
    setRotation(0);
    setSearchOpen(false);
    setSearchQuery('');
    setSearchMatches([]);
    setActiveMatchIdx(0);
    setOutline([]);
    setOutlineOpen(false);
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

  // Measure reading stage width & height for Fit Page / Fit Width scale
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const update = () => {
      const nextW = el.clientWidth > 0 ? el.clientWidth : DEFAULT_CONTAINER_WIDTH;
      const nextH = el.clientHeight > 0 ? el.clientHeight : DEFAULT_CONTAINER_HEIGHT;
      setContainerSize((prev) =>
        prev.width === nextW && prev.height === nextH ? prev : { width: nextW, height: nextH },
      );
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
  const activeScale = useMemo(() => {
    if (fitMode === 'page') {
      return computeFitPageScale(
        effectiveBaseWidth,
        effectiveBaseHeight,
        containerSize.width,
        containerSize.height,
        24,
        24,
      );
    }
    if (fitMode === 'width') {
      return computeFitWidthScale(effectiveBaseWidth, containerSize.width, 32);
    }
    return clampZoom(manualScale);
  }, [fitMode, effectiveBaseWidth, effectiveBaseHeight, containerSize, manualScale]);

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
      { root: stageRef.current, rootMargin: '400px 0px', threshold: [0, 0.25, 0.5, 0.75, 1] },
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
    setFitMode('custom');
    setManualScale((prev) => clampZoom((fitMode !== 'custom' ? activeScale : prev) + ZOOM_STEP));
  }, [fitMode, activeScale]);

  const handleZoomOut = useCallback(() => {
    setFitMode('custom');
    setManualScale((prev) => clampZoom((fitMode !== 'custom' ? activeScale : prev) - ZOOM_STEP));
  }, [fitMode, activeScale]);

  const handleFitPage = useCallback(() => {
    setFitMode('page');
  }, []);

  const handleFitWidth = useCallback(() => {
    setFitMode('width');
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
        handleFitPage();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [doc, currentPage, goToPage, handleZoomIn, handleZoomOut, handleFitPage, openFindBar]);

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    if (viewMode !== 'single' || fitMode !== 'page' || !doc || e.touches.length !== 1) {
      touchStartRef.current = null;
      return;
    }
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || viewMode !== 'single' || fitMode !== 'page' || !doc) return;
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) >= SWIPE_THRESHOLD_PX && Math.abs(dx) > Math.abs(dy)) {
      goToPage(currentPage + (dx < 0 ? 1 : -1));
    }
  };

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
  const zoomLabel =
    fitMode === 'page' ? 'Fit' : fitMode === 'width' ? 'Fit W' : `${Math.round(activeScale * 100)}%`;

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
      className={`flex flex-1 min-h-0 flex-col overflow-hidden ${
        dragging ? 'ring-2 ring-inset ring-accent' : ''
      }`}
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

      {/* 1. Top reading toolbar */}
      {doc && (
        <div
          data-testid="pdf-viewer-toolbar"
          className="shrink-0 border-y border-border-default bg-surface-card px-3 py-2 sm:px-4"
        >
          <div className="mx-auto flex max-w-6xl flex-col gap-2">
            {/* Reading controls row */}
            <div className="flex flex-wrap items-center justify-between gap-2">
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
                  {zoomLabel}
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
                  aria-pressed={fitMode === 'page'}
                  onClick={handleFitPage}
                  className={`inline-flex min-h-9 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    fitMode === 'page'
                      ? 'border-accent/50 bg-accent-soft text-accent'
                      : 'border-border-default bg-surface-subtle text-text-primary hover:border-border-strong'
                  }`}
                >
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Fit Page</span>
                </button>
                <button
                  type="button"
                  aria-pressed={fitMode === 'width'}
                  onClick={handleFitWidth}
                  className={`inline-flex min-h-9 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    fitMode === 'width'
                      ? 'border-accent/50 bg-accent-soft text-accent'
                      : 'border-border-default bg-surface-subtle text-text-primary hover:border-border-strong'
                  }`}
                >
                  <span className="hidden sm:inline">Fit Width</span>
                  <span className="sm:hidden">Width</span>
                </button>
              </div>

              {/* View mode, rotate, find, outline */}
              <div className="flex flex-wrap items-center gap-1.5">
                <div
                  role="group"
                  aria-label="Page layout"
                  className="inline-flex items-center rounded-lg border border-border-default bg-surface-subtle p-0.5"
                >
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
              </div>
            </div>

            {/* Inline Find bar */}
            {searchOpen && (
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
            {outlineOpen && outline.length > 0 && (
              <nav
                aria-label="PDF outline"
                className="max-h-48 overflow-y-auto rounded-xl border border-border-default bg-surface-canvas p-2.5"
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
          </div>
        </div>
      )}

      {/* 2. Middle Document Reading Stage (internal pan/scroll only when zoomed or continuous) */}
      <div
        ref={stageRef}
        data-testid="pdf-viewer-stage"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="flex-1 min-h-0 overflow-auto bg-surface-subtle/70 px-3 py-3 sm:px-4"
      >
        <div
          className={
            viewMode === 'single'
              ? 'flex min-h-full min-w-full flex-col gap-3'
              : 'mx-auto max-w-6xl space-y-6'
          }
        >
          <ErrorBanner error={error} onDismiss={() => setError(null)} />

          {loading && !passwordPrompt && (
            <div className="m-auto flex min-h-48 items-center justify-center rounded-2xl border border-border-default bg-surface-card p-6">
              <OgunLoader size="md" label="Opening PDF locally..." />
            </div>
          )}

          {passwordPrompt && (
            <form
              aria-label="Unlock password-protected PDF"
              onSubmit={handlePasswordSubmit}
              className="m-auto w-full max-w-md space-y-3 rounded-2xl border border-border-default bg-surface-card p-5 shadow-xs"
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
            viewMode === 'single' ? (
              <PdfPageView
                doc={doc}
                pageNumber={currentPage}
                scale={activeScale}
                rotation={rotation}
                shouldRender
                estimatedWidth={estimatedPageW}
                estimatedHeight={estimatedPageH}
                searchQuery={searchQuery}
                showCaption={false}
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
                    showCaption
                    registerRef={registerPageRef}
                  />
                );
              })
            )
          )}
        </div>
      </div>

      {/* 3. Bottom Document Details & Actions Bar */}
      <section
        data-testid="pdf-viewer-details"
        aria-label="PDF details and actions"
        className="shrink-0 border-t border-border-default bg-surface-card px-3 py-2.5 sm:px-4"
      >
        <div className="mx-auto max-w-6xl space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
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
              menuPlacement="top"
              binary={{
                bytes: file.bytes,
                filename: file.name,
                mimeType: 'application/pdf',
              }}
            />
          </div>

          {doc && (
            <dl
              aria-label="PDF metadata"
              className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border-default/60 pt-1.5 text-[11px] text-text-muted"
            >
              {doc.metadata.title && (
                <div className="inline-flex items-baseline gap-1 min-w-0">
                  <dt className="shrink-0">Title:</dt>
                  <dd className="max-w-48 truncate font-medium text-text-primary">
                    {doc.metadata.title}
                  </dd>
                </div>
              )}
              {doc.metadata.author && (
                <div className="inline-flex items-baseline gap-1 min-w-0">
                  <dt className="shrink-0">Author:</dt>
                  <dd className="max-w-40 truncate font-medium text-text-primary">
                    {doc.metadata.author}
                  </dd>
                </div>
              )}
              {doc.metadata.subject && (
                <div className="inline-flex items-baseline gap-1 min-w-0">
                  <dt className="shrink-0">Subject:</dt>
                  <dd className="max-w-44 truncate font-medium text-text-primary">
                    {doc.metadata.subject}
                  </dd>
                </div>
              )}
              {doc.metadata.creator && (
                <div className="inline-flex items-baseline gap-1 min-w-0">
                  <dt className="shrink-0">Creator:</dt>
                  <dd className="max-w-36 truncate font-medium text-text-primary">
                    {doc.metadata.creator}
                  </dd>
                </div>
              )}
              {doc.metadata.producer && (
                <div className="inline-flex items-baseline gap-1 min-w-0">
                  <dt className="shrink-0">Producer:</dt>
                  <dd className="max-w-36 truncate font-medium text-text-primary">
                    {doc.metadata.producer}
                  </dd>
                </div>
              )}
              <div className="inline-flex items-baseline gap-1">
                <dt>Pages:</dt>
                <dd className="font-mono font-medium tabular-nums text-text-primary">
                  {doc.numPages}
                </dd>
              </div>
              <div className="inline-flex items-baseline gap-1">
                <dt>Size:</dt>
                <dd className="font-mono font-medium tabular-nums text-text-primary">
                  {formatBytes(file.size)}
                </dd>
              </div>
            </dl>
          )}
        </div>
      </section>
    </div>
  );

  return (
    <ToolShell
      tool={TOOL}
      layout="studio"
      fixedViewport={Boolean(file)}
      inputPanel={body}
      outputPanel={null}
    />
  );
}
