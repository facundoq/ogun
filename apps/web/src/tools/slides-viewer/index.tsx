import {
  ChevronDown,
  ChevronUp,
  FolderOpen,
  Info,
  LayoutGrid,
  Maximize,
  Minimize,
  MoveHorizontal,
  Maximize2,
  PanelsLeftBottom,
  Presentation,
  Search,
  SlidersHorizontal,
  StickyNote,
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
  type MouseEvent as ReactMouseEvent,
  type TouchEvent as ReactTouchEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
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
import { formatBytes, readRawFilesToLoaded, saveFile, useToolHandoff } from '../../platform';
import { useIsToolActive } from '../../platform/toolChain';
import { getToolById } from '../../registry/tools';
import { useWorkflowStepOutput } from '../../workflows';
import { SlideCanvas } from './SlideCanvas';
import {
  computeSlideFitScale,
  exportDeckPlainText,
  parsePresentationFile,
  searchDeckSlides,
  type PresentationDeck,
  type SlideSearchHit,
} from './slidesViewerEngine';

const TOOL = getToolById('slides-viewer');

const ACCEPT_SLIDES =
  '.pptx,.ppsx,.potx,.pptm,.odp,.otp,.fodp,.md,.markdown,.html,.htm,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.openxmlformats-officedocument.presentationml.slideshow,application/vnd.oasis.opendocument.presentation';

const SWIPE_THRESHOLD_PX = 48;
const WHEEL_FLIP_THRESHOLD = 40;
const WHEEL_COOLDOWN_MS = 280;

export default function SlidesViewerTool() {
  const { t } = useTranslation('tools-docs');
  const { fullscreen, toggleFullscreen } = useTheme();
  const isToolActive = useIsToolActive();
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [deck, setDeck] = useState<PresentationDeck | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [dragging, setDragging] = useState(false);

  const [currentSlide, setCurrentSlide] = useState(1);
  const [slideInput, setSlideInput] = useState('1');
  const [viewMode, setViewMode] = useState<'single' | 'grid'>('single');
  const [fitMode, setFitMode] = useState<'page' | 'width' | 'custom'>('page');
  const [manualScale, setManualScale] = useState(1);
  const [stageSize, setStageSize] = useState({ width: 960, height: 540 });

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchHits, setSearchHits] = useState<SlideSearchHit[]>([]);
  const [activeHitIdx, setActiveHitIdx] = useState(0);
  const [configOpen, setConfigOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const mouseDragRef = useRef<{ x: number; y: number; dragged: boolean } | null>(null);
  const lastWheelFlipRef = useRef(0);

  const loadNewFile = useCallback((nextFile: LoadedFile | null) => {
    setFile(nextFile);
    setDeck(null);
    setError(null);
    setCurrentSlide(1);
    setSlideInput('1');
    setViewMode('single');
    setFitMode('page');
    setDrawerOpen(false);
    setNotesOpen(false);
    setSearchOpen(false);
    setSearchQuery('');
    setSearchHits([]);
    setConfigOpen(false);
    setInfoOpen(false);
  }, []);

  useToolHandoff('slides-viewer', {
    onFiles: (files) => {
      if (files[0]) loadNewFile(files[0]);
    },
    onText: (text, formatHint) => {
      const ext = formatHint === 'html' ? 'html' : 'md';
      const bytes = new TextEncoder().encode(text);
      loadNewFile({
        name: `pasted-deck.${ext}`,
        size: bytes.byteLength,
        type: ext === 'html' ? 'text/html' : 'text/markdown',
        bytes,
      });
    },
  });

  useWorkflowStepOutput('slides-viewer', () =>
    file ? { kind: 'file', dataType: 'document', file } : null,
  );

  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    void parsePresentationFile(file)
      .then((res) => {
        if (!cancelled) {
          setDeck(res);
          setCurrentSlide(1);
          setSlideInput('1');
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
          setDeck(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [file]);

  // Measure stage dimensions for Fit Page / Fit Width
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ width: rect.width, height: rect.height });
      }
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [deck, drawerOpen, notesOpen, fullscreen]);

  const totalSlides = deck?.slides.length ?? 0;

  const goToSlide = useCallback(
    (target: number) => {
      if (totalSlides === 0) return;
      const clamped = Math.max(1, Math.min(totalSlides, target));
      setCurrentSlide(clamped);
      setSlideInput(String(clamped));
    },
    [totalSlides],
  );

  // Search across slides + speaker notes
  useEffect(() => {
    if (!deck || !searchQuery.trim()) {
      setSearchHits([]);
      setActiveHitIdx(0);
      return;
    }
    const found = searchDeckSlides(deck, searchQuery);
    setSearchHits(found);
    setActiveHitIdx(0);
    if (found[0]) {
      goToSlide(found[0].slideIndex);
      if (found[0].inNote) setNotesOpen(true);
    }
  }, [deck, searchQuery, goToSlide]);

  const activeScale = useMemo(() => {
    if (!deck) return 1;
    if (fitMode === 'custom') return manualScale;
    return computeSlideFitScale(deck.widthPt, deck.heightPt, stageSize.width, stageSize.height, fitMode);
  }, [deck, fitMode, manualScale, stageSize]);

  // Keyboard navigation
  useEffect(() => {
    if (!deck || !isToolActive) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setConfigOpen(false);
        setInfoOpen(false);
        setSearchOpen(true);
        setTimeout(() => searchInputRef.current?.focus(), 0);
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
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault();
        goToSlide(currentSlide + 1);
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        goToSlide(currentSlide - 1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        goToSlide(1);
      } else if (e.key === 'End') {
        e.preventDefault();
        goToSlide(totalSlides);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setFitMode('custom');
        setManualScale((s) => Math.min(2.5, Math.round((s + 0.15) * 100) / 100));
      } else if (e.key === '-') {
        e.preventDefault();
        setFitMode('custom');
        setManualScale((s) => Math.max(0.15, Math.round((s - 0.15) * 100) / 100));
      } else if (e.key === '0') {
        e.preventDefault();
        setFitMode('page');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [deck, isToolActive, currentSlide, totalSlides, goToSlide]);

  const handleOpenRawFiles = async (raw: FileList | File[]) => {
    const loaded = await readRawFilesToLoaded(raw);
    if (loaded[0]) loadNewFile(loaded[0]);
  };

  const jumpHit = (delta: number) => {
    if (searchHits.length === 0) return;
    const next = (activeHitIdx + delta + searchHits.length) % searchHits.length;
    setActiveHitIdx(next);
    goToSlide(searchHits[next].slideIndex);
    if (searchHits[next].inNote) setNotesOpen(true);
  };

  const handleExportText = async () => {
    if (!deck || !file) return;
    const stem = file.name.replace(/\.[^./\\]+$/, '') || 'presentation';
    await saveFile(
      new TextEncoder().encode(exportDeckPlainText(deck)),
      `${stem}_slides.txt`,
      'text/plain;charset=utf-8',
    );
  };

  const activeSlide = deck?.slides[currentSlide - 1] ?? null;
  const anyNotes = Boolean(deck?.slides.some((s) => s.note.trim().length > 0));

  const clampPan = (val: number) => Math.max(-72, Math.min(72, val));

  const handleTouchStart = (e: ReactTouchEvent<HTMLDivElement>) => {
    if (viewMode !== 'single' || e.touches.length !== 1) return;
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handleTouchMove = (e: ReactTouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    if (!start || viewMode !== 'single' || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - start.x;
    const dy = e.touches[0].clientY - start.y;
    setIsPanning(true);
    setPanOffset(
      Math.abs(dx) >= Math.abs(dy)
        ? { x: clampPan(dx * 0.35), y: 0 }
        : { x: 0, y: clampPan(dy * 0.35) },
    );
  };

  const handleTouchEnd = (e: ReactTouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    setPanOffset({ x: 0, y: 0 });
    setIsPanning(false);
    if (!start || viewMode !== 'single') return;
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) >= SWIPE_THRESHOLD_PX && Math.abs(dx) >= Math.abs(dy)) {
      goToSlide(currentSlide + (dx < 0 ? 1 : -1));
    } else if (Math.abs(dy) >= SWIPE_THRESHOLD_PX && Math.abs(dy) > Math.abs(dx)) {
      goToSlide(currentSlide + (dy < 0 ? 1 : -1));
    }
  };

  const handleMouseDown = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || viewMode !== 'single') return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, textarea, select, a')) return;
    mouseDragRef.current = { x: e.clientX, y: e.clientY, dragged: false };
  };

  const handleMouseMove = (e: ReactMouseEvent<HTMLDivElement>) => {
    const drag = mouseDragRef.current;
    if (!drag || viewMode !== 'single') return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.dragged && Math.hypot(dx, dy) < 6) return;
    drag.dragged = true;
    setIsPanning(true);
    setPanOffset(
      Math.abs(dx) >= Math.abs(dy)
        ? { x: clampPan(dx * 0.35), y: 0 }
        : { x: 0, y: clampPan(dy * 0.35) },
    );
  };

  const handleMouseUp = (e: ReactMouseEvent<HTMLDivElement>) => {
    const drag = mouseDragRef.current;
    mouseDragRef.current = null;
    setPanOffset({ x: 0, y: 0 });
    setIsPanning(false);
    if (!drag || !drag.dragged || viewMode !== 'single') return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (Math.abs(dx) >= SWIPE_THRESHOLD_PX && Math.abs(dx) >= Math.abs(dy)) {
      goToSlide(currentSlide + (dx < 0 ? 1 : -1));
    } else if (Math.abs(dy) >= SWIPE_THRESHOLD_PX && Math.abs(dy) > Math.abs(dx)) {
      goToSlide(currentSlide + (dy < 0 ? 1 : -1));
    }
  };

  const handleWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    if (viewMode !== 'single' || !deck || e.ctrlKey || e.metaKey) return;
    const el = stageRef.current;
    if (!el) return;
    const now = Date.now();
    if (now - lastWheelFlipRef.current < WHEEL_COOLDOWN_MS) return;
    const absX = Math.abs(e.deltaX);
    const absY = Math.abs(e.deltaY);
    if (absX >= absY && absX >= WHEEL_FLIP_THRESHOLD && el.scrollWidth - el.clientWidth <= 2) {
      lastWheelFlipRef.current = now;
      goToSlide(currentSlide + (e.deltaX > 0 ? 1 : -1));
    } else if (absY >= WHEEL_FLIP_THRESHOLD && el.scrollHeight - el.clientHeight <= 2) {
      lastWheelFlipRef.current = now;
      goToSlide(currentSlide + (e.deltaY > 0 ? 1 : -1));
    }
  };

  const zoomLabel =
    fitMode === 'page'
      ? t('slidesViewer.fitLabel')
      : fitMode === 'width'
        ? t('slidesViewer.fitWidthLabel')
        : `${Math.round(activeScale * 100)}%`;

  const body = !file ? (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
      <OptionGroup
        title={t('slidesViewer.openTitle')}
        description={t('slidesViewer.openDescription')}
      >
        <FileDropzone
          accept={ACCEPT_SLIDES}
          label={t('slidesViewer.dropLabel')}
          file={null}
          onFile={(f) => loadNewFile(f)}
          onClear={() => loadNewFile(null)}
        />
        <p className="pt-1 text-xs text-text-muted">
          {t('slidesViewer.hint')}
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
      <style>{`
        .ogun-slide-prose h1 { font-size: 2.5em; font-weight: 800; margin: 0 0 0.45em; line-height: 1.15; }
        .ogun-slide-prose h2 { font-size: 1.9em; font-weight: 700; margin: 0 0 0.4em; line-height: 1.2; }
        .ogun-slide-prose h3 { font-size: 1.4em; font-weight: 600; margin: 0 0 0.35em; }
        .ogun-slide-prose p { font-size: 1.25em; margin: 0.4em 0; line-height: 1.5; }
        .ogun-slide-prose ul, .ogun-slide-prose ol { font-size: 1.2em; margin: 0.5em 0; padding-left: 1.4em; list-style: revert; }
        .ogun-slide-prose pre { background: #f1f5f9; border-radius: 8px; padding: 14px; font-size: 0.95em; overflow: hidden; }
        .ogun-slide-prose table { border-collapse: collapse; font-size: 1em; margin: 0.5em 0; }
        .ogun-slide-prose th, .ogun-slide-prose td { border: 1px solid #cbd5e1; padding: 6px 12px; }
      `}</style>

      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPT_SLIDES}
        aria-label={t('slidesViewer.openAnotherAria')}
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
        data-testid="slides-viewer-top-toolbar"
        className="shrink-0 border-b border-border-default bg-surface-card px-2 py-1 sm:px-3"
      >
        <div className="mx-auto flex max-w-full flex-nowrap items-center justify-between gap-2 overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="inline-flex min-w-0 items-center gap-1.5">
            {deck && deck.slides.length > 0 && (
              <button
                type="button"
                aria-label={t('slidesViewer.slides')}
                aria-expanded={drawerOpen}
                onClick={() => setDrawerOpen((v) => !v)}
                className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border px-2 text-xs font-medium ${
                  drawerOpen
                    ? 'border-accent/50 bg-accent-soft text-accent'
                    : 'border-border-default bg-surface-subtle text-text-primary hover:border-border-strong'
                }`}
              >
                <PanelsLeftBottom className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{t('slidesViewer.slides')}</span>
              </button>
            )}
            {anyNotes && (
              <button
                type="button"
                aria-label={t('slidesViewer.speakerNotes')}
                aria-expanded={notesOpen}
                onClick={() => setNotesOpen((v) => !v)}
                className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border px-2 text-xs font-medium ${
                  notesOpen
                    ? 'border-accent/50 bg-accent-soft text-accent'
                    : 'border-border-default bg-surface-subtle text-text-primary hover:border-border-strong'
                }`}
              >
                <StickyNote className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{t('slidesViewer.notes')}</span>
              </button>
            )}
            <span className="truncate text-xs font-medium text-text-primary sm:text-sm">
              {file.name}
            </span>
          </div>

          <button
            type="button"
            aria-label={fullscreen ? t('slidesViewer.exitFullscreen') : t('slidesViewer.fullscreen')}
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
            <span className="hidden sm:inline">{fullscreen ? t('slidesViewer.exit') : t('slidesViewer.fullscreen')}</span>
          </button>
        </div>
      </div>

      {/* 2. Middle Stage + Optional Thumbnail Drawer & Speaker Notes */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {drawerOpen && deck && (
          <nav
            aria-label={t('slidesViewer.thumbnailsAria')}
            className="w-44 shrink-0 overflow-y-auto border-r border-border-default bg-surface-canvas p-2 space-y-2"
          >
            {deck.slides.map((s) => {
              const active = s.index === currentSlide;
              const thumbScale = 148 / deck.widthPt;
              return (
                <button
                  key={s.index}
                  type="button"
                  onClick={() => {
                    goToSlide(s.index);
                    setViewMode('single');
                  }}
                  className={`flex w-full flex-col items-start gap-1 rounded-xl border p-1.5 text-left transition-colors ${
                    active
                      ? 'border-accent bg-accent-soft/40'
                      : 'border-transparent hover:border-border-default hover:bg-surface-subtle'
                  }`}
                >
                  <SlideCanvas
                    slide={s}
                    widthPt={deck.widthPt}
                    heightPt={deck.heightPt}
                    scale={thumbScale}
                    className="pointer-events-none"
                  />
                  <span className="w-full truncate font-mono text-[10px] text-text-muted">
                    {s.index}. {s.title}
                  </span>
                </button>
              );
            })}
          </nav>
        )}

        <div className="flex flex-1 min-w-0 min-h-0 flex-col overflow-hidden">
          <div
            ref={stageRef}
            data-testid="slides-viewer-stage"
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
            onWheel={handleWheel}
            className={`flex-1 min-h-0 overflow-auto bg-surface-subtle/70 p-3 ${
              viewMode === 'single' && deck
                ? isPanning
                  ? 'cursor-grabbing select-none'
                  : 'cursor-grab select-none'
                : ''
            }`}
          >
            <ErrorBanner error={error} onDismiss={() => setError(null)} />

            {loading && (
              <div className="flex h-full min-h-48 items-center justify-center p-6">
                <OgunLoader size="md" label={t('slidesViewer.loading')} />
              </div>
            )}

            {deck && !loading && viewMode === 'single' && activeSlide && (
              <div
                style={
                  panOffset.x !== 0 || panOffset.y !== 0
                    ? { transform: `translate3d(${panOffset.x}px, ${panOffset.y}px, 0)` }
                    : undefined
                }
                className={`flex min-h-full w-fit min-w-full items-center justify-center${
                  isPanning ? '' : ' transition-transform duration-150'
                }`}
              >
                <SlideCanvas
                  slide={activeSlide}
                  widthPt={deck.widthPt}
                  heightPt={deck.heightPt}
                  scale={activeScale}
                />
              </div>
            )}

            {deck && !loading && viewMode === 'grid' && (
              <div
                data-testid="slides-viewer-grid"
                className="mx-auto grid max-w-6xl grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
              >
                {deck.slides.map((s) => {
                  const gridScale = Math.min(0.32, 300 / deck.widthPt);
                  return (
                    <button
                      key={s.index}
                      type="button"
                      onClick={() => {
                        goToSlide(s.index);
                        setViewMode('single');
                      }}
                      className={`flex flex-col items-center gap-1.5 rounded-2xl border bg-surface-card p-3 text-left transition-colors hover:border-accent ${
                        s.index === currentSlide ? 'border-accent ring-1 ring-accent/40' : 'border-border-default'
                      }`}
                    >
                      <SlideCanvas
                        slide={s}
                        widthPt={deck.widthPt}
                        heightPt={deck.heightPt}
                        scale={gridScale}
                        className="pointer-events-none"
                      />
                      <span className="w-full truncate text-xs font-medium text-text-primary">
                        {s.index}. {s.title}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {notesOpen && activeSlide && (
            <aside
              data-testid="slides-viewer-notes"
              aria-label={t('slidesViewer.notesAria')}
              className="max-h-36 shrink-0 overflow-y-auto border-t border-border-default bg-surface-canvas px-4 py-2.5 text-xs text-text-primary"
            >
              <p className="mb-1 font-semibold text-text-muted">
                {t('slidesViewer.notesHeader', { index: activeSlide.index })}
              </p>
              <p className="whitespace-pre-wrap leading-relaxed">
                {activeSlide.note || t('slidesViewer.noNotes')}
              </p>
            </aside>
          )}
        </div>
      </div>

      {/* 3. Single-line Bottom Toolbar */}
      <div
        data-testid="slides-viewer-bottom-toolbar"
        className="relative z-20 shrink-0 border-t border-border-default bg-surface-card px-2 pb-[calc(env(safe-area-inset-bottom)+0.25rem)] pt-1 sm:px-3"
      >
        <div className="mx-auto flex max-w-full flex-col gap-1">
          {deck && searchOpen && (
            <div className="flex flex-nowrap items-center gap-1.5 border-b border-border-default/70 pb-1">
              <div className="relative min-w-0 flex-1">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted"
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  type="search"
                  aria-label={t('slidesViewer.searchAria')}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      jumpHit(e.shiftKey ? -1 : 1);
                    } else if (e.key === 'Escape') {
                      setSearchQuery('');
                      setSearchOpen(false);
                    }
                  }}
                  placeholder={t('slidesViewer.searchPlaceholder')}
                  className="h-8 w-full rounded-lg border border-border-default bg-surface-subtle pl-8 pr-3 text-xs text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
                />
              </div>
              <span className="shrink-0 font-mono text-xs tabular-nums text-text-muted">
                {!searchQuery.trim()
                  ? ''
                  : searchHits.length === 0
                    ? t('slidesViewer.noMatches')
                    : t('slidesViewer.matchSlides', {
                        current: activeHitIdx + 1,
                        count: searchHits.length,
                      })}
              </span>
              <button
                type="button"
                aria-label={t('slidesViewer.previousMatch')}
                disabled={searchHits.length === 0}
                onClick={() => jumpHit(-1)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-default bg-surface-subtle disabled:opacity-40"
              >
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={t('slidesViewer.nextMatch')}
                disabled={searchHits.length === 0}
                onClick={() => jumpHit(1)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-default bg-surface-subtle disabled:opacity-40"
              >
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={t('slidesViewer.closeSearch')}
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
              data-testid="slides-viewer-config-panel"
              aria-label={t('slidesViewer.configAria')}
              className="space-y-2 border-b border-border-default/70 pb-2 pt-1"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <div role="group" aria-label={t('slidesViewer.layoutAria')} className="inline-flex rounded-lg border border-border-default bg-surface-subtle p-0.5">
                    <button
                      type="button"
                      aria-pressed={viewMode === 'single'}
                      onClick={() => setViewMode('single')}
                      className={`inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium ${
                        viewMode === 'single' ? 'bg-surface-card text-accent shadow-xs' : 'text-text-muted'
                      }`}
                    >
                      <Presentation className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('slidesViewer.singleSlide')}</span>
                    </button>
                    <button
                      type="button"
                      aria-pressed={viewMode === 'grid'}
                      onClick={() => setViewMode('grid')}
                      className={`inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium ${
                        viewMode === 'grid' ? 'bg-surface-card text-accent shadow-xs' : 'text-text-muted'
                      }`}
                    >
                      <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('slidesViewer.overview')}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    aria-pressed={notesOpen}
                    onClick={() => setNotesOpen((v) => !v)}
                    className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-xs font-medium ${
                      notesOpen ? 'border-accent/50 bg-accent-soft text-accent' : 'border-border-default bg-surface-subtle text-text-primary'
                    }`}
                  >
                    <StickyNote className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('slidesViewer.speakerNotes')}</span>
                  </button>
                </div>

                <button
                  type="button"
                  data-testid="slides-viewer-info-toggle"
                  aria-expanded={infoOpen}
                  onClick={() => setInfoOpen((v) => !v)}
                  className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-xs font-medium ${
                    infoOpen ? 'border-accent/50 bg-accent-soft text-accent' : 'border-border-default bg-surface-subtle text-text-primary'
                  }`}
                >
                  <Info className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('slidesViewer.info')}</span>
                </button>
              </div>

              {infoOpen && (
                <section
                  data-testid="slides-viewer-info-panel"
                  aria-label={t('slidesViewer.detailsAria')}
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
                        <span>{t('slidesViewer.openPresentation')}</span>
                      </button>
                      {deck && (
                        <button
                          type="button"
                          onClick={() => void handleExportText()}
                          className="inline-flex min-h-9 items-center rounded-lg border border-border-default bg-surface-subtle px-2.5 text-xs font-medium text-text-primary"
                        >
                          {t('slidesViewer.exportTextNotes')}
                        </button>
                      )}
                    </div>
                    <ActionBar
                      sourceToolId="slides-viewer"
                      outputDataType="document"
                      menuPlacement="top"
                      registerWorkflowOutput={false}
                      binary={{
                        bytes: file.bytes,
                        filename: file.name,
                        mimeType: file.type || 'application/octet-stream',
                      }}
                    />
                  </div>
                  {deck && (
                    <dl className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border-default/60 pt-1.5 text-[11px] text-text-muted">
                      {deck.metadata.title && (
                        <div>
                          <dt className="inline">{t('slidesViewer.meta.title')} </dt>
                          <dd className="inline font-medium text-text-primary">{deck.metadata.title}</dd>
                        </div>
                      )}
                      {deck.metadata.author && (
                        <div>
                          <dt className="inline">{t('slidesViewer.meta.author')} </dt>
                          <dd className="inline font-medium text-text-primary">{deck.metadata.author}</dd>
                        </div>
                      )}
                      <div>
                        <dt className="inline">{t('slidesViewer.meta.format')} </dt>
                        <dd className="inline font-medium text-text-primary">{deck.formatLabel}</dd>
                      </div>
                      <div>
                        <dt className="inline">{t('slidesViewer.meta.slides')} </dt>
                        <dd className="inline font-mono tabular-nums text-text-primary">{deck.metadata.slideCount}</dd>
                      </div>
                      <div>
                        <dt className="inline">{t('slidesViewer.meta.dimensions')} </dt>
                        <dd className="inline font-mono tabular-nums text-text-primary">
                          {Math.round(deck.widthPt)} × {Math.round(deck.heightPt)}
                        </dd>
                      </div>
                      <div>
                        <dt className="inline">{t('slidesViewer.meta.size')} </dt>
                        <dd className="inline font-mono tabular-nums text-text-primary">{formatBytes(file.size)}</dd>
                      </div>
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
                aria-label={t('slidesViewer.zoomOut')}
                disabled={activeScale <= 0.15}
                onClick={() => {
                  setFitMode('custom');
                  setManualScale(Math.max(0.15, Math.round((activeScale - 0.15) * 100) / 100));
                }}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-default bg-surface-subtle text-text-primary disabled:opacity-40"
              >
                <ZoomOut className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="min-w-10 text-center font-mono text-[11px] font-medium tabular-nums text-text-primary">
                {zoomLabel}
              </span>
              <button
                type="button"
                aria-label={t('slidesViewer.zoomIn')}
                disabled={activeScale >= 2.5}
                onClick={() => {
                  setFitMode('custom');
                  setManualScale(Math.min(2.5, Math.round((activeScale + 0.15) * 100) / 100));
                }}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-default bg-surface-subtle text-text-primary disabled:opacity-40"
              >
                <ZoomIn className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={t('slidesViewer.fitSlideAria')}
                aria-pressed={fitMode === 'page'}
                onClick={() => setFitMode('page')}
                className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-xs font-medium ${
                  fitMode === 'page' ? 'border-accent/50 bg-accent-soft text-accent' : 'border-border-default bg-surface-subtle text-text-primary'
                }`}
              >
                <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden xl:inline">{t('slidesViewer.fitLabel')}</span>
              </button>
              <button
                type="button"
                aria-label={t('slidesViewer.fitWidthAria')}
                aria-pressed={fitMode === 'width'}
                onClick={() => setFitMode('width')}
                className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-xs font-medium ${
                  fitMode === 'width' ? 'border-accent/50 bg-accent-soft text-accent' : 'border-border-default bg-surface-subtle text-text-primary'
                }`}
              >
                <MoveHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden xl:inline">{t('slidesViewer.fitWidthLabel')}</span>
              </button>
            </div>

            {/* Centered editable Slide Counter */}
            {deck ? (
              <div
                data-testid="slides-viewer-counter"
                className="inline-flex shrink-0 items-center gap-1 sm:justify-self-center"
              >
                <input
                  type="number"
                  min={1}
                  max={totalSlides}
                  aria-label={t('slidesViewer.currentSlideAria')}
                  value={slideInput}
                  onChange={(e) => {
                    const v = e.target.value;
                    setSlideInput(v);
                    const n = Number(v);
                    if (Number.isInteger(n) && n >= 1 && n <= totalSlides) {
                      goToSlide(n);
                    }
                  }}
                  onBlur={() => setSlideInput(String(currentSlide))}
                  className="h-8 w-11 rounded-lg border border-border-default bg-surface-subtle px-1 text-center font-mono text-xs tabular-nums text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
                />
                <span className="font-mono text-xs tabular-nums text-text-muted">
                  / {totalSlides}
                </span>
              </div>
            ) : (
              <div />
            )}

            <div className="inline-flex shrink-0 items-center gap-1 sm:justify-self-end">
              {deck && (
                <button
                  type="button"
                  aria-label={t('slidesViewer.find')}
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
                  <span className="hidden xl:inline">{t('slidesViewer.find')}</span>
                </button>
              )}
              <button
                type="button"
                data-testid="slides-viewer-config-toggle"
                aria-label={t('slidesViewer.config')}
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
                <span className="hidden sm:inline">{t('slidesViewer.config')}</span>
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
      inputPanel={body}
      outputPanel={null}
    />
  );
}
