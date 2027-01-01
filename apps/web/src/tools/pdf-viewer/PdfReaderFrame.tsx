import {
  ChevronDown,
  ChevronUp,
  Info,
  List,
  Lock,
  Maximize2,
  MoveHorizontal,
  RectangleVertical,
  RotateCw,
  Rows3,
  Search,
  SlidersHorizontal,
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
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type TouchEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { ErrorBanner, OgunLoader } from '../../components/ui';
import { useTheme } from '../../components/ui/ThemeContext';
import { useIsToolActive } from '../../platform/toolChain';
import './pdfViewer.css';
import {
  ZOOM_MAX,
  ZOOM_MIN,
  clampZoom,
  computeFitPageScale,
  computeFitWidthScale,
  highlightSearchMatchesInTextLayer,
  isPasswordRequiredError,
  openPdfDocument,
  searchPageTexts,
  stepZoomIn,
  stepZoomOut,
  type PdfOutlineItem,
  type PdfSearchMatch,
  type PdfViewerDocument,
} from './pdfViewerEngine';

const DEFAULT_CONTAINER_WIDTH = 820;
const DEFAULT_CONTAINER_HEIGHT = 640;
const SWIPE_THRESHOLD_PX = 50;
const DRAG_ACTIVATION_PX = 6;
const PAN_OFFSET_MAX_PX = 84;
const WHEEL_FLIP_THRESHOLD = 35;
const WHEEL_FLIP_COOLDOWN_MS = 350;

function canFlipDirection(
  el: HTMLDivElement,
  dx: number,
  dy: number,
  startScrollLeft: number,
  startScrollTop: number,
): boolean {
  const maxScrollLeft = Math.max(0, el.scrollWidth - el.clientWidth);
  const maxScrollTop = Math.max(0, el.scrollHeight - el.clientHeight);
  if (Math.abs(dx) >= Math.abs(dy)) {
    if (dx < 0) return maxScrollLeft <= 2 || startScrollLeft >= maxScrollLeft - 4;
    if (dx > 0) return maxScrollLeft <= 2 || startScrollLeft <= 4;
    return false;
  }
  void startScrollTop;
  return maxScrollTop <= 2;
}

function clampPanOffset(value: number): number {
  return Math.max(-PAN_OFFSET_MAX_PX, Math.min(PAN_OFFSET_MAX_PX, value));
}

export type PdfViewMode = 'single' | 'continuous';
export type PdfFitMode = 'page' | 'width';
type InternalFitMode = PdfFitMode | 'custom';

export interface PdfReaderFrameProps {
  bytes: Uint8Array;
  title?: string;
  embedded?: boolean;
  defaultViewMode?: PdfViewMode;
  defaultFitMode?: PdfFitMode;
  heightClassName?: string;
  globalKeyboardShortcuts?: boolean;
  configActions?: ReactNode;
  infoPanel?: ReactNode;
  infoOpen?: boolean;
  onInfoOpenChange?: (open: boolean) => void;
  chromeHidden?: boolean;
  onChromeHiddenChange?: (hidden: boolean) => void;
  layoutTrigger?: unknown;
  testId?: string;
  testIdPrefix?: string;
  onDocumentChange?: (doc: PdfViewerDocument | null) => void;
}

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
  testIdPrefix: string;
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
  testIdPrefix,
  registerRef,
}: PdfPageViewProps) {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);
  const renderKey = `${scale}:${rotation}`;
  const [renderedSize, setRenderedSize] = useState<{
    key: string;
    width: number;
    height: number;
  } | null>(null);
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
          setRenderedSize({ key: renderKey, width: size.width, height: size.height });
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
  }, [doc, pageNumber, scale, rotation, shouldRender, renderKey]);

  useEffect(() => {
    if (shouldRender) {
      highlightSearchMatchesInTextLayer(textLayerRef.current, searchQuery);
    }
  }, [searchQuery, shouldRender]);

  const activeRendered =
    shouldRender && renderedSize && renderedSize.key === renderKey ? renderedSize : null;
  const width = activeRendered?.width ?? estimatedWidth;
  const height = activeRendered?.height ?? estimatedHeight;

  return (
    <div
      ref={(el) => registerRef(pageNumber, el)}
      data-page={pageNumber}
      data-testid={`${testIdPrefix}-page-${pageNumber}`}
      className="mx-auto flex w-fit flex-col items-center gap-1.5"
    >
      <div
        className="relative overflow-hidden rounded-lg border border-border-default bg-white shadow-sm"
        style={{
          width: `${Math.max(1, Math.round(width))}px`,
          height: `${Math.max(1, Math.round(height))}px`,
        }}
      >
        <canvas
          ref={canvasRef}
          aria-label={t('pdfViewer.pageAria', { page: pageNumber })}
          className="block h-full w-full bg-white"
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
          {t('pdfViewer.pageLabel', { page: pageNumber })}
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

export function PdfReaderFrame({
  bytes,
  title,
  embedded = false,
  defaultViewMode = 'single',
  defaultFitMode = 'page',
  heightClassName = 'h-[68dvh] min-h-[420px] max-h-[800px]',
  globalKeyboardShortcuts,
  configActions,
  infoPanel,
  infoOpen,
  onInfoOpenChange,
  chromeHidden,
  onChromeHiddenChange,
  layoutTrigger,
  testId,
  testIdPrefix = 'pdf-viewer',
  onDocumentChange,
}: PdfReaderFrameProps) {
  const { t } = useTranslation();
  const { fullscreen } = useTheme();
  const isToolActive = useIsToolActive();
  const useGlobalShortcuts = globalKeyboardShortcuts ?? !embedded;

  const [doc, setDoc] = useState<PdfViewerDocument | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const [passwordPrompt, setPasswordPrompt] = useState<'needed' | 'incorrect' | null>(null);
  const [passwordInput, setPasswordInput] = useState('');
  const [passwordState, setPasswordState] = useState<{
    bytes: Uint8Array;
    password: string;
  } | null>(null);
  const activePassword = passwordState?.bytes === bytes ? passwordState.password : undefined;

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
  const [fitMode, setFitMode] = useState<InternalFitMode>(defaultFitMode);
  const [manualScale, setManualScale] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [viewMode, setViewMode] = useState<PdfViewMode>(defaultViewMode);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchMatches, setSearchMatches] = useState<PdfSearchMatch[]>([]);
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);

  const [outlineOpen, setOutlineOpen] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  const [internalInfoOpen, setInternalInfoOpen] = useState(false);
  const [internalChromeHidden, setInternalChromeHidden] = useState(false);
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const resolvedInfoOpen = infoOpen ?? internalInfoOpen;
  const setInfoOpenState = useCallback(
    (next: boolean) => {
      if (onInfoOpenChange) {
        onInfoOpenChange(next);
      } else {
        setInternalInfoOpen(next);
      }
    },
    [onInfoOpenChange],
  );
  const resolvedChromeHidden = chromeHidden ?? internalChromeHidden;
  const setChromeHiddenState = useCallback(
    (next: boolean) => {
      if (onChromeHiddenChange) {
        onChromeHiddenChange(next);
      } else {
        setInternalChromeHidden(next);
      }
    },
    [onChromeHiddenChange],
  );
  const [visiblePages, setVisiblePages] = useState<number[]>([1, 2]);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const pageRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const ratiosRef = useRef<Map<number, number>>(new Map());
  const touchStartRef = useRef<{
    x: number;
    y: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);
  const mouseDragRef = useRef<{
    x: number;
    y: number;
    scrollLeft: number;
    scrollTop: number;
    dragged: boolean;
  } | null>(null);
  const tapOriginRef = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const suppressClickUntilRef = useRef(0);
  const lastWheelFlipRef = useRef(0);
  const onDocumentChangeRef = useRef(onDocumentChange);
  onDocumentChangeRef.current = onDocumentChange;

  // Reset reader UI state when switching to a different PDF buffer
  useEffect(() => {
    setPasswordPrompt(null);
    setPasswordInput('');
    setCurrentPage(1);
    setPageInput('1');
    setFitMode(defaultFitMode);
    setViewMode(defaultViewMode);
    setRotation(0);
    setSearchOpen(false);
    setSearchQuery('');
    setSearchMatches([]);
    setActiveMatchIdx(0);
    setOutline([]);
    setOutlineOpen(false);
    setConfigOpen(false);
    setInternalInfoOpen(false);
    setInternalChromeHidden(false);
    tapOriginRef.current = null;
    suppressClickUntilRef.current = 0;
    setPanOffset({ x: 0, y: 0 });
    setIsPanning(false);
    setVisiblePages([1, 2]);
    pageRefs.current.clear();
    ratiosRef.current.clear();
  }, [bytes, defaultFitMode, defaultViewMode]);

  // Open PDF document and clean up on buffer/password change or unmount
  useEffect(() => {
    let cancelled = false;
    let opened: PdfViewerDocument | null = null;
    setLoading(true);
    setError(null);
    setDoc(null);
    onDocumentChangeRef.current?.(null);

    void openPdfDocument(bytes, activePassword)
      .then(async (pdfDoc) => {
        opened = pdfDoc;
        if (cancelled) {
          await pdfDoc.destroy();
          return;
        }
        setPasswordPrompt(null);
        setDoc(pdfDoc);
        setVisiblePages(pdfDoc.numPages > 1 ? [1, 2] : [1]);
        onDocumentChangeRef.current?.(pdfDoc);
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
        onDocumentChangeRef.current?.(null);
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
  }, [bytes, activePassword]);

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
  }, [doc, bytes]);

  // Re-measure stage immediately when collapsible panels toggle
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const raf = requestAnimationFrame(() => {
      const nextW = el.clientWidth > 0 ? el.clientWidth : DEFAULT_CONTAINER_WIDTH;
      const nextH = el.clientHeight > 0 ? el.clientHeight : DEFAULT_CONTAINER_HEIGHT;
      setContainerSize((prev) =>
        prev.width === nextW && prev.height === nextH ? prev : { width: nextW, height: nextH },
      );
    });
    return () => cancelAnimationFrame(raf);
  }, [
    layoutTrigger,
    searchOpen,
    outlineOpen,
    configOpen,
    resolvedInfoOpen,
    resolvedChromeHidden,
    doc,
    bytes,
  ]);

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
      return computeFitWidthScale(effectiveBaseWidth, containerSize.width, 24);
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
    if (!doc || loading || passwordPrompt || viewMode !== 'continuous') return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisiblePages((prev) => {
        const next = new Set<number>(prev);
        next.add(currentPage);
        if (currentPage > 1) next.add(currentPage - 1);
        if (currentPage < doc.numPages) next.add(currentPage + 1);
        return Array.from(next).sort((a, b) => a - b);
      });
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
  }, [doc, loading, passwordPrompt, viewMode]);

  // Fallback page sync when IntersectionObserver is unavailable in continuous mode
  useEffect(() => {
    if (
      !doc ||
      loading ||
      passwordPrompt ||
      viewMode !== 'continuous' ||
      typeof IntersectionObserver !== 'undefined'
    ) {
      return;
    }
    const next = new Set<number>([currentPage]);
    if (currentPage > 1) next.add(currentPage - 1);
    if (currentPage < doc.numPages) next.add(currentPage + 1);
    setVisiblePages(Array.from(next).sort((a, b) => a - b));
  }, [doc, loading, passwordPrompt, viewMode, currentPage]);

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
    setManualScale((prev) => stepZoomIn(fitMode !== 'custom' ? activeScale : prev));
  }, [fitMode, activeScale]);

  const handleZoomOut = useCallback(() => {
    setFitMode('custom');
    setManualScale((prev) => stepZoomOut(fitMode !== 'custom' ? activeScale : prev));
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
    setConfigOpen(false);
    setInfoOpenState(false);
    setSearchOpen(true);
    setTimeout(() => searchInputRef.current?.focus(), 0);
  }, [setInfoOpenState]);

  const jumpToMatch = useCallback(
    (delta: number) => {
      if (searchMatches.length === 0) return;
      const next = (activeMatchIdx + delta + searchMatches.length) % searchMatches.length;
      setActiveMatchIdx(next);
      goToPage(searchMatches[next].page);
    },
    [searchMatches, activeMatchIdx, goToPage],
  );

  const handleShortcutKeyDown = useCallback(
    (e: KeyboardEvent | ReactKeyboardEvent<HTMLDivElement>) => {
      if (!doc) return;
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
      } else if (e.key === 'Escape' && resolvedChromeHidden) {
        e.preventDefault();
        setChromeHiddenState(false);
      }
    },
    [
      doc,
      currentPage,
      goToPage,
      handleZoomIn,
      handleZoomOut,
      handleFitPage,
      openFindBar,
      resolvedChromeHidden,
      setChromeHiddenState,
    ],
  );

  useEffect(() => {
    if (!doc || !useGlobalShortcuts || !isToolActive) return;
    const listener = (e: KeyboardEvent) => handleShortcutKeyDown(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [doc, useGlobalShortcuts, isToolActive, handleShortcutKeyDown]);

  const computeDampedPan = useCallback(
    (dx: number, dy: number) => {
      if (!doc) return { x: 0, y: 0 };
      if (Math.abs(dx) >= Math.abs(dy)) {
        const atEdge = (dx > 0 && currentPage <= 1) || (dx < 0 && currentPage >= doc.numPages);
        const factor = atEdge ? 0.15 : 0.35;
        return { x: clampPanOffset(dx * factor), y: 0 };
      }
      const atEdge = (dy > 0 && currentPage <= 1) || (dy < 0 && currentPage >= doc.numPages);
      const factor = atEdge ? 0.15 : 0.35;
      return { x: 0, y: clampPanOffset(dy * factor) };
    },
    [doc, currentPage],
  );

  const resetPan = useCallback(() => {
    setPanOffset({ x: 0, y: 0 });
    setIsPanning(false);
  }, []);

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    const el = stageRef.current;
    if (e.touches.length > 1) {
      tapOriginRef.current = null;
      suppressClickUntilRef.current = Date.now() + 500;
      touchStartRef.current = null;
      return;
    }
    const touch = e.touches[0];
    if (touch) {
      tapOriginRef.current = { x: touch.clientX, y: touch.clientY, moved: false };
    }
    if (viewMode !== 'single' || !doc || passwordPrompt || !el || e.touches.length !== 1) {
      touchStartRef.current = null;
      return;
    }
    const t = e.touches[0];
    touchStartRef.current = {
      x: t.clientX,
      y: t.clientY,
      scrollLeft: el.scrollLeft,
      scrollTop: el.scrollTop,
    };
  };

  const handleTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    const tap = tapOriginRef.current;
    const t0 = e.touches[0];
    if (tap && t0 && Math.hypot(t0.clientX - tap.x, t0.clientY - tap.y) > DRAG_ACTIVATION_PX) {
      tap.moved = true;
      suppressClickUntilRef.current = Date.now() + 500;
    }
    const start = touchStartRef.current;
    const el = stageRef.current;
    if (!start || !el || viewMode !== 'single' || !doc || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (canFlipDirection(el, dx, dy, start.scrollLeft, start.scrollTop)) {
      setIsPanning(true);
      setPanOffset(computeDampedPan(dx, dy));
    } else if (panOffset.x !== 0 || panOffset.y !== 0) {
      resetPan();
    }
  };

  const handleTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    const tap = tapOriginRef.current;
    tapOriginRef.current = null;
    const endTouch = e.changedTouches[0];
    if (
      tap &&
      (tap.moved ||
        (endTouch &&
          Math.hypot(endTouch.clientX - tap.x, endTouch.clientY - tap.y) > DRAG_ACTIVATION_PX))
    ) {
      suppressClickUntilRef.current = Date.now() + 500;
    }
    const start = touchStartRef.current;
    const el = stageRef.current;
    touchStartRef.current = null;
    resetPan();
    if (!start || !el || viewMode !== 'single' || !doc) return;
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (!canFlipDirection(el, dx, dy, start.scrollLeft, start.scrollTop)) return;
    if (Math.abs(dx) >= SWIPE_THRESHOLD_PX && Math.abs(dx) >= Math.abs(dy)) {
      goToPage(currentPage + (dx < 0 ? 1 : -1));
    } else if (Math.abs(dy) >= SWIPE_THRESHOLD_PX && Math.abs(dy) > Math.abs(dx)) {
      goToPage(currentPage + (dy < 0 ? 1 : -1));
    }
  };

  const handleTouchCancel = () => {
    tapOriginRef.current = null;
    touchStartRef.current = null;
    resetPan();
  };

  const handleMouseDown = (e: ReactMouseEvent<HTMLDivElement>) => {
    const el = stageRef.current;
    const target = e.target as HTMLElement | null;
    if (e.button === 0 && !target?.closest('input, textarea, select, button, a, form')) {
      tapOriginRef.current = { x: e.clientX, y: e.clientY, moved: false };
    } else {
      tapOriginRef.current = null;
    }
    if (e.button !== 0 || viewMode !== 'single' || !doc || passwordPrompt || !el) {
      mouseDragRef.current = null;
      return;
    }
    if (target?.closest('input, textarea, select, button, a, form')) {
      mouseDragRef.current = null;
      return;
    }
    mouseDragRef.current = {
      x: e.clientX,
      y: e.clientY,
      scrollLeft: el.scrollLeft,
      scrollTop: el.scrollTop,
      dragged: false,
    };
  };

  const handleMouseMove = (e: ReactMouseEvent<HTMLDivElement>) => {
    const tap = tapOriginRef.current;
    if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > DRAG_ACTIVATION_PX) {
      tap.moved = true;
      suppressClickUntilRef.current = Date.now() + 500;
    }
    const drag = mouseDragRef.current;
    const el = stageRef.current;
    if (!drag || !el || viewMode !== 'single' || !doc) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.dragged && Math.hypot(dx, dy) <= DRAG_ACTIVATION_PX) return;
    drag.dragged = true;
    suppressClickUntilRef.current = Date.now() + 500;
    e.preventDefault();
    setIsPanning(true);

    if (canFlipDirection(el, dx, dy, drag.scrollLeft, drag.scrollTop)) {
      setPanOffset(computeDampedPan(dx, dy));
    } else {
      setPanOffset({ x: 0, y: 0 });
      el.scrollLeft = drag.scrollLeft - dx;
      el.scrollTop = drag.scrollTop - dy;
    }
  };

  const finishMouseDrag = (e: ReactMouseEvent<HTMLDivElement>) => {
    const tap = tapOriginRef.current;
    tapOriginRef.current = null;
    if (
      tap &&
      (tap.moved || Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > DRAG_ACTIVATION_PX)
    ) {
      suppressClickUntilRef.current = Date.now() + 500;
    }
    const drag = mouseDragRef.current;
    const el = stageRef.current;
    mouseDragRef.current = null;
    resetPan();
    if (!drag || !drag.dragged || !el || viewMode !== 'single' || !doc) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!canFlipDirection(el, dx, dy, drag.scrollLeft, drag.scrollTop)) return;
    if (Math.abs(dx) >= SWIPE_THRESHOLD_PX && Math.abs(dx) >= Math.abs(dy)) {
      goToPage(currentPage + (dx < 0 ? 1 : -1));
    } else if (Math.abs(dy) >= SWIPE_THRESHOLD_PX && Math.abs(dy) > Math.abs(dx)) {
      goToPage(currentPage + (dy < 0 ? 1 : -1));
    }
  };

  const handleStageClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (!doc || loading || passwordPrompt) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('input, textarea, select, button, a, form')) return;
    if (Date.now() < suppressClickUntilRef.current) {
      suppressClickUntilRef.current = 0;
      return;
    }
    const selection = typeof window !== 'undefined' ? window.getSelection() : null;
    if (selection && selection.toString().trim().length > 0) return;
    setChromeHiddenState(!resolvedChromeHidden);
  };

  const handleWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    const el = stageRef.current;
    if (
      viewMode !== 'single' ||
      !doc ||
      passwordPrompt ||
      !el ||
      e.ctrlKey ||
      e.metaKey
    ) {
      return;
    }
    const now = Date.now();
    if (now - lastWheelFlipRef.current < WHEEL_FLIP_COOLDOWN_MS) return;

    const absX = Math.abs(e.deltaX);
    const absY = Math.abs(e.deltaY);
    const maxScrollLeft = Math.max(0, el.scrollWidth - el.clientWidth);
    const maxScrollTop = Math.max(0, el.scrollHeight - el.clientHeight);

    if (absX >= absY) {
      if (absX >= WHEEL_FLIP_THRESHOLD && maxScrollLeft <= 2) {
        lastWheelFlipRef.current = now;
        goToPage(currentPage + (e.deltaX > 0 ? 1 : -1));
      }
    } else if (absY >= WHEEL_FLIP_THRESHOLD && maxScrollTop <= 2) {
      lastWheelFlipRef.current = now;
      goToPage(currentPage + (e.deltaY > 0 ? 1 : -1));
    }
  };

  const handlePasswordSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!passwordInput) return;
    setPasswordState({ bytes, password: passwordInput });
  };

  const visibleSet = useMemo(() => new Set(visiblePages), [visiblePages]);
  const estimatedPageW = Math.max(1, Math.round(effectiveBaseWidth * activeScale));
  const estimatedPageH = Math.max(1, Math.round(effectiveBaseHeight * activeScale));
  const zoomLabel =
    fitMode === 'page'
      ? t('pdfViewer.fit')
      : fitMode === 'width'
        ? t('pdfViewer.fitWidthShort')
        : `${Math.round(activeScale * 100)}%`;

  return (
    <div
      data-testid={testId ?? (embedded ? `${testIdPrefix}-frame` : undefined)}
      data-chrome-hidden={resolvedChromeHidden ? 'true' : undefined}
      role={embedded ? 'region' : undefined}
      aria-label={
        embedded ? (title ? `PDF viewer: ${title}` : 'Embedded PDF viewer') : undefined
      }
      tabIndex={embedded ? 0 : undefined}
      onKeyDown={!useGlobalShortcuts ? handleShortcutKeyDown : undefined}
      className={
        embedded
          ? `flex ${heightClassName} flex-col overflow-hidden rounded-xl border border-border-strong bg-surface-subtle/70 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent`
          : 'flex flex-1 min-h-0 flex-col overflow-hidden bg-surface-subtle/70'
      }
    >
      {/* 1. Top reading toolbar */}
      {doc && outline.length > 0 && !resolvedChromeHidden && (
        <div
          data-testid={`${testIdPrefix}-toolbar`}
          className={`relative z-20 shrink-0 border-b border-border-default bg-surface-card px-2 pb-1 sm:px-3 ${
            fullscreen && !embedded ? 'pt-[calc(env(safe-area-inset-top)+0.25rem)]' : 'pt-1'
          }`}
        >
          <div className="mx-auto flex max-w-6xl flex-col gap-1">
            {/* Single-line reading controls row */}
            <div
              data-testid={`${testIdPrefix}-toolbar-row`}
              className="flex flex-nowrap items-center justify-end gap-1.5 overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {/* Outline */}
              <div className="inline-flex shrink-0 flex-nowrap items-center gap-1">
                {outline.length > 0 && (
                  <button
                    type="button"
                    aria-label={t('pdfViewer.outline')}
                    title={t('pdfViewer.outlineTitle')}
                    aria-expanded={outlineOpen}
                    onClick={() => setOutlineOpen((v) => !v)}
                    className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      outlineOpen
                        ? 'border-accent/50 bg-accent-soft text-accent'
                        : 'border-border-default bg-surface-subtle text-text-primary hover:border-border-strong'
                    }`}
                  >
                    <List className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">{t('pdfViewer.outline')}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Collapsible Outline panel */}
            {outlineOpen && outline.length > 0 && (
              <nav
                aria-label={t('pdfViewer.outlineAria')}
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

      {/* 2. Middle Document Reading Stage (pan/drag/wheel to change page in Single Page mode) */}
      <div
        ref={stageRef}
        data-testid={`${testIdPrefix}-stage`}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={finishMouseDrag}
        onMouseLeave={finishMouseDrag}
        onClick={handleStageClick}
        onWheel={handleWheel}
        className={`flex-1 min-h-0 overflow-auto ${
          embedded ? 'overscroll-contain ' : ''
        }${
          viewMode === 'single' && doc && !passwordPrompt
            ? isPanning
              ? 'cursor-grabbing select-none '
              : 'cursor-grab select-none '
            : ''
        }p-1.5 sm:p-2${
          !embedded && (resolvedChromeHidden || (fullscreen && outline.length === 0))
            ? ' pt-[calc(env(safe-area-inset-top)+0.375rem)]'
            : ''
        }${
          !embedded && resolvedChromeHidden
            ? ' pb-[calc(env(safe-area-inset-bottom)+0.375rem)]'
            : ''
        }`}
      >
        <div
          className={
            viewMode === 'single'
              ? `flex min-h-full w-fit min-w-full flex-col justify-center gap-3${
                  isPanning ? '' : ' transition-transform duration-150'
                }`
              : 'flex w-fit min-w-full flex-col gap-4'
          }
          style={
            viewMode === 'single' && (panOffset.x !== 0 || panOffset.y !== 0)
              ? { transform: `translate3d(${panOffset.x}px, ${panOffset.y}px, 0)` }
              : undefined
          }
        >
          <ErrorBanner error={error} onDismiss={() => setError(null)} />

          {loading && !passwordPrompt && (
            <div className="m-auto flex min-h-48 items-center justify-center rounded-2xl border border-border-default bg-surface-card p-6">
              <OgunLoader size="md" label={t('pdfViewer.opening')} />
            </div>
          )}

          {passwordPrompt && (
            <form
              aria-label={t('pdfViewer.passwordFormAria')}
              onSubmit={handlePasswordSubmit}
              className="m-auto w-full max-w-md space-y-3 rounded-2xl border border-border-default bg-surface-card p-5 shadow-xs"
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                  <Lock className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-text-primary">
                    {t('pdfViewer.passwordTitle')}
                  </h2>
                  <p className="text-xs text-text-muted">
                    {t('pdfViewer.passwordDescription')}
                  </p>
                </div>
              </div>

              {passwordPrompt === 'incorrect' && (
                <p role="alert" className="text-xs font-medium text-status-danger">
                  {t('pdfViewer.passwordIncorrect')}
                </p>
              )}

              <div className="flex flex-wrap gap-2">
                <input
                  type="password"
                  aria-label={t('pdfViewer.passwordAria')}
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder={t('pdfViewer.passwordPlaceholder')}
                  className="min-h-10 min-w-0 flex-1 rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
                />
                <button
                  type="submit"
                  disabled={!passwordInput}
                  className="inline-flex min-h-10 items-center justify-center rounded-xl bg-accent px-4 text-xs font-semibold text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {t('pdfViewer.unlockAndView')}
                </button>
              </div>
              <p className="text-xs text-text-muted">
                <Trans
                  i18nKey="pdfViewer.passwordTip"
                  components={{
                    strong: <strong className="font-medium text-text-primary" />,
                  }}
                />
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
                testIdPrefix={testIdPrefix}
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
                    testIdPrefix={testIdPrefix}
                    registerRef={registerPageRef}
                  />
                );
              })
            )
          )}
        </div>
      </div>

      {/* 3. Bottom zoom, centered page counter, search, and config panel */}
      {(doc || configActions || infoPanel) && !resolvedChromeHidden && (
        <div
          data-testid={`${testIdPrefix}-bottom-toolbar`}
          className={`relative z-20 shrink-0 bg-transparent px-2 pt-1 sm:px-3 ${
            !embedded ? 'pb-[calc(env(safe-area-inset-bottom)+0.25rem)]' : 'pb-1'
          }`}
        >
          <div className="mx-auto flex max-w-6xl flex-col gap-1">
            {/* Inline Find bar */}
            {doc && searchOpen && (
              <div className="flex flex-nowrap items-center gap-1.5 rounded-xl border border-border-default bg-surface-card p-1.5 shadow-sm">
                <div className="relative min-w-0 flex-1">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted"
                    aria-hidden="true"
                  />
                  <input
                    ref={searchInputRef}
                    type="search"
                    aria-label={t('pdfViewer.searchAria')}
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
                    placeholder={t('pdfViewer.searchPlaceholder')}
                    className="h-8 w-full rounded-lg border border-border-default bg-surface-subtle ps-8 pe-3 text-xs text-text-primary placeholder:text-text-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
                  />
                </div>
                <span className="shrink-0 font-mono text-xs tabular-nums text-text-muted">
                  {searching
                    ? t('pdfViewer.searching')
                    : !searchQuery.trim()
                      ? ''
                      : searchMatches.length === 0
                        ? t('pdfViewer.noMatches')
                        : t('pdfViewer.matchPages', {
                            current: activeMatchIdx + 1,
                            total: searchMatches.length,
                          })}
                </span>
                <button
                  type="button"
                  aria-label={t('pdfViewer.prevMatch')}
                  disabled={searchMatches.length === 0}
                  onClick={() => jumpToMatch(-1)}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-default bg-surface-subtle text-text-primary hover:border-border-strong disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <ChevronUp className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={t('pdfViewer.nextMatch')}
                  disabled={searchMatches.length === 0}
                  onClick={() => jumpToMatch(1)}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-default bg-surface-subtle text-text-primary hover:border-border-strong disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <ChevronDown className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={t('pdfViewer.closeSearch')}
                  onClick={() => {
                    setSearchQuery('');
                    setSearchOpen(false);
                  }}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-default bg-surface-subtle text-text-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}

            {/* Collapsible Config pane (layout mode, rotate, and Info) */}
            {configOpen && (
              <section
                id={`${testIdPrefix}-config-panel`}
                data-testid={`${testIdPrefix}-config-panel`}
                aria-label={t('pdfViewer.configAria')}
                className="space-y-2 rounded-xl border border-border-default bg-surface-card p-2 shadow-sm"
              >
                <div
                  data-testid={`${testIdPrefix}-config-columns`}
                  className={
                    configActions
                      ? 'grid grid-cols-2 items-start divide-x divide-border-default/60 rtl:divide-x-reverse'
                      : 'flex flex-col items-start gap-1.5'
                  }
                >
                  {/* Left column: layout mode, rotate, and info */}
                  <div
                    data-testid={`${testIdPrefix}-config-left`}
                    className={`flex min-w-0 flex-col items-start gap-1.5 ${
                      configActions ? 'pe-2.5 sm:pe-3' : ''
                    }`}
                  >
                    {doc && (
                      <>
                        <div
                          role="group"
                          aria-label={t('pdfViewer.pageLayoutAria')}
                          className="inline-flex max-w-full flex-col items-stretch rounded-lg border border-border-default bg-surface-subtle p-0.5 sm:flex-row sm:items-center"
                        >
                          <button
                            type="button"
                            aria-label={t('pdfViewer.singlePage')}
                            title={t('pdfViewer.singlePage')}
                            aria-pressed={viewMode === 'single'}
                            onClick={() => setViewMode('single')}
                            className={`inline-flex h-7 shrink-0 items-center justify-start gap-1.5 rounded-md px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                              viewMode === 'single'
                                ? 'bg-surface-card text-accent shadow-xs'
                                : 'text-text-muted hover:text-text-primary'
                            }`}
                          >
                            <RectangleVertical className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>{t('pdfViewer.singlePage')}</span>
                          </button>
                          <button
                            type="button"
                            aria-label={t('pdfViewer.continuous')}
                            title={t('pdfViewer.continuous')}
                            aria-pressed={viewMode === 'continuous'}
                            onClick={() => setViewMode('continuous')}
                            className={`inline-flex h-7 shrink-0 items-center justify-start gap-1.5 rounded-md px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                              viewMode === 'continuous'
                                ? 'bg-surface-card text-accent shadow-xs'
                                : 'text-text-muted hover:text-text-primary'
                            }`}
                          >
                            <Rows3 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>{t('pdfViewer.continuous')}</span>
                          </button>
                        </div>

                        <button
                          type="button"
                          aria-label={t('pdfViewer.rotateAria')}
                          title={t('pdfViewer.rotateTitle')}
                          onClick={handleRotate}
                          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border-default bg-surface-subtle px-2.5 text-xs font-medium text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          <RotateCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{t('pdfViewer.rotate')}</span>
                        </button>
                      </>
                    )}

                    {infoPanel && (
                      <button
                        type="button"
                        data-testid={`${testIdPrefix}-info-toggle`}
                        aria-expanded={resolvedInfoOpen}
                        aria-controls={`${testIdPrefix}-info-panel`}
                        title={
                          resolvedInfoOpen
                            ? t('pdfViewer.hideInfoTitle')
                            : t('pdfViewer.showInfoTitle')
                        }
                        onClick={() => setInfoOpenState(!resolvedInfoOpen)}
                        className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                          resolvedInfoOpen
                            ? 'border-accent/50 bg-accent-soft text-accent'
                            : 'border-border-default bg-surface-subtle text-text-primary hover:border-border-strong'
                        }`}
                      >
                        <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{t('pdfViewer.info')}</span>
                      </button>
                    )}
                  </div>

                  {/* Right column: file actions (save, share, open with, open pdf) */}
                  {configActions && (
                    <div
                      data-testid={`${testIdPrefix}-config-actions`}
                      className="flex min-w-0 flex-col items-end gap-1.5 ps-2.5 sm:ps-3"
                    >
                      {configActions}
                    </div>
                  )}
                </div>

                {infoPanel && resolvedInfoOpen && (
                  <section
                    id={`${testIdPrefix}-info-panel`}
                    data-testid={`${testIdPrefix}-info-panel`}
                    aria-label={t('pdfViewer.detailsAria')}
                    className="border-t border-border-default/70 pt-2"
                  >
                    {infoPanel}
                  </section>
                )}
              </section>
            )}

            {/* Single-line bottom row: zoom (left), page counter (center), search & config (right) */}
            <div
              data-testid={`${testIdPrefix}-bottom-toolbar-row`}
              className="flex flex-nowrap items-center justify-between gap-1.5 overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:grid sm:grid-cols-[1fr_auto_1fr] sm:items-center"
            >
              {/* Left: Zoom controls */}
              {doc ? (
                <div className="inline-flex shrink-0 flex-nowrap items-center gap-1 sm:justify-self-start">
                  <button
                    type="button"
                    aria-label={t('pdfViewer.zoomOut')}
                    title={t('pdfViewer.zoomOut')}
                    disabled={activeScale <= ZOOM_MIN}
                    onClick={handleZoomOut}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-default bg-surface-subtle text-text-primary hover:border-border-strong disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <ZoomOut className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <span
                    data-testid={`${testIdPrefix}-zoom-readout`}
                    title={`${Math.round(activeScale * 100)}%`}
                    className="min-w-10 shrink-0 text-center font-mono text-[11px] font-medium tabular-nums text-text-primary"
                  >
                    {zoomLabel}
                  </span>
                  <button
                    type="button"
                    aria-label={t('pdfViewer.zoomIn')}
                    title={t('pdfViewer.zoomIn')}
                    disabled={activeScale >= ZOOM_MAX}
                    onClick={handleZoomIn}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-default bg-surface-subtle text-text-primary hover:border-border-strong disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <ZoomIn className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={t('pdfViewer.fitPage')}
                    title={t('pdfViewer.fitPage')}
                    aria-pressed={fitMode === 'page'}
                    onClick={handleFitPage}
                    className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      fitMode === 'page'
                        ? 'border-accent/50 bg-accent-soft text-accent'
                        : 'border-border-default bg-surface-subtle text-text-primary hover:border-border-strong'
                    }`}
                  >
                    <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden xl:inline">{t('pdfViewer.fitPage')}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={t('pdfViewer.fitWidth')}
                    title={t('pdfViewer.fitWidth')}
                    aria-pressed={fitMode === 'width'}
                    onClick={handleFitWidth}
                    className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      fitMode === 'width'
                        ? 'border-accent/50 bg-accent-soft text-accent'
                        : 'border-border-default bg-surface-subtle text-text-primary hover:border-border-strong'
                    }`}
                  >
                    <MoveHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden xl:inline">{t('pdfViewer.fitWidth')}</span>
                  </button>
                </div>
              ) : (
                <div />
              )}

              {/* Center: Page counter */}
              {doc ? (
                <div
                  dir="ltr"
                  data-testid={`${testIdPrefix}-page-counter`}
                  className="inline-flex shrink-0 flex-nowrap items-center gap-1 sm:justify-self-center"
                >
                  <input
                    type="number"
                    min={1}
                    max={doc.numPages}
                    aria-label={t('pdfViewer.currentPageAria')}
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
                    className="h-8 w-11 shrink-0 rounded-lg border border-border-default bg-surface-subtle px-1 text-center font-mono text-xs tabular-nums text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
                  />
                  <span className="shrink-0 font-mono text-xs tabular-nums text-text-muted">
                    / {doc.numPages}
                  </span>
                </div>
              ) : (
                <div />
              )}

              {/* Right: Find & Config */}
              <div className="inline-flex shrink-0 flex-nowrap items-center gap-1 sm:justify-self-end">
                {doc && (
                  <button
                    type="button"
                    aria-label={t('pdfViewer.find')}
                    title={t('pdfViewer.findTitle')}
                    aria-expanded={searchOpen}
                    onClick={() => (searchOpen ? setSearchOpen(false) : openFindBar())}
                    className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      searchOpen
                        ? 'border-accent/50 bg-accent-soft text-accent'
                        : 'border-border-default bg-surface-subtle text-text-primary hover:border-border-strong'
                    }`}
                  >
                    <Search className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden xl:inline">{t('pdfViewer.find')}</span>
                  </button>
                )}

                <button
                  type="button"
                  data-testid={`${testIdPrefix}-config-toggle`}
                  aria-label={t('pdfViewer.config')}
                  title={
                    configOpen ? t('pdfViewer.closeConfigTitle') : t('pdfViewer.openConfigTitle')
                  }
                  aria-expanded={configOpen}
                  aria-controls={`${testIdPrefix}-config-panel`}
                  onClick={() => {
                    const next = !configOpen;
                    setConfigOpen(next);
                    if (next) {
                      setSearchOpen(false);
                    } else {
                      setInfoOpenState(false);
                    }
                  }}
                  className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    configOpen
                      ? 'border-accent/50 bg-accent-soft text-accent'
                      : 'border-border-default bg-surface-subtle text-text-primary hover:border-border-strong'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">{t('pdfViewer.config')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
