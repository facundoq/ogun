import {
  ChevronDown,
  ChevronUp,
  Copy,
  FileCode2,
  FileText,
  FolderOpen,
  Info,
  List,
  Maximize,
  Minimize,
  Search,
  SlidersHorizontal,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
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
import {
  clearSearchHighlights,
  highlightSearchInContainer,
} from '../../engines/officeSanitize';
import { copyText, formatBytes, readRawFilesToLoaded, saveFile, useToolHandoff } from '../../platform';
import { useIsToolActive } from '../../platform/toolChain';
import { getToolById } from '../../registry/tools';
import { useWorkflowStepOutput } from '../../workflows';
import { parseDocumentFile, type ParsedDocument } from './docViewerEngine';

const TOOL = getToolById('doc-viewer');

type WidthPreset = 'narrow' | 'comfortable' | 'wide';
type FontPreset = 'sans' | 'serif' | 'mono';

const ACCEPT_DOCS =
  '.docx,.docm,.dotx,.odt,.ott,.fodt,.rtf,.md,.markdown,.mkd,.mdown,.mdx,.epub,.html,.htm,.xhtml,.mhtml,.mht,.txt,.log,.rst,.tex,.latex,.adoc,.asciidoc,.org,.srt,.vtt,.bib,.ris,.ics,.vcf,.json,.yaml,.yml,.toml,.xml,.ini,.conf,.env,.sql,.css,.js,.ts,.tsx,.jsx,.py,.rs,.go,.java,.c,.cpp,.h,.sh,.diff,.patch,text/*,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.oasis.opendocument.text,application/rtf,text/rtf,application/epub+zip';

const WIDTH_CLASS: Record<WidthPreset, string> = {
  narrow: 'max-w-2xl',
  comfortable: 'max-w-4xl',
  wide: 'max-w-none',
};

const FONT_CLASS: Record<FontPreset, string> = {
  sans: 'font-sans',
  serif: 'font-serif',
  mono: 'font-mono',
};

export default function DocViewerTool() {
  const { t } = useTranslation('tools-docs');
  const { fullscreen, toggleFullscreen } = useTheme();
  const isToolActive = useIsToolActive();
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [parsed, setParsed] = useState<ParsedDocument | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [dragging, setDragging] = useState(false);

  const [zoomPct, setZoomPct] = useState(100);
  const [widthPreset, setWidthPreset] = useState<WidthPreset>('comfortable');
  const [fontPreset, setFontPreset] = useState<FontPreset>('sans');
  const [viewSource, setViewSource] = useState(false);
  const [wrapLines, setWrapLines] = useState(true);
  const [lineNumbers, setLineNumbers] = useState(true);

  const [outlineOpen, setOutlineOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [matchCount, setMatchCount] = useState(0);
  const [activeMatch, setActiveMatch] = useState(0);
  const [configOpen, setConfigOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const loadNewFile = useCallback((nextFile: LoadedFile | null) => {
    setFile(nextFile);
    setParsed(null);
    setError(null);
    setViewSource(false);
    setOutlineOpen(false);
    setSearchOpen(false);
    setSearchQuery('');
    setMatchCount(0);
    setActiveMatch(0);
    setConfigOpen(false);
    setInfoOpen(false);
  }, []);

  useToolHandoff('doc-viewer', {
    onFiles: (files) => {
      if (files[0]) loadNewFile(files[0]);
    },
    onText: (text, formatHint) => {
      const ext =
        formatHint === 'html' ? 'html' : formatHint === 'markdown' ? 'md' : 'txt';
      const mime =
        ext === 'html' ? 'text/html' : ext === 'md' ? 'text/markdown' : 'text/plain';
      const bytes = new TextEncoder().encode(text);
      loadNewFile({
        name: `pasted-document.${ext}`,
        size: bytes.byteLength,
        type: mime,
        bytes,
      });
    },
  });

  useWorkflowStepOutput('doc-viewer', () =>
    file ? { kind: 'file', dataType: 'document', file } : null,
  );

  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    void parseDocumentFile(file)
      .then((res) => {
        if (cancelled) return;
        setParsed(res);
        setFontPreset(res.isCode ? 'mono' : 'sans');
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
          setParsed(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [file]);

  // Apply search highlighting directly to rendered DOM without innerHTML mutation
  useEffect(() => {
    const el = contentRef.current;
    if (!el || !parsed) {
      setMatchCount(0);
      return;
    }
    if (!searchQuery.trim()) {
      clearSearchHighlights(el);
      setMatchCount(0);
      setActiveMatch(0);
      return;
    }
    const count = highlightSearchInContainer(el, searchQuery, activeMatch);
    setMatchCount(count);
    if (count > 0 && activeMatch >= count) {
      setActiveMatch(0);
    }
  }, [parsed, searchQuery, activeMatch, viewSource, lineNumbers]);

  // Ctrl/Cmd+F shortcut
  useEffect(() => {
    if (!parsed || !isToolActive) return;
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
  }, [parsed, isToolActive]);

  const handleOpenRawFiles = async (raw: FileList | File[]) => {
    const loaded = await readRawFilesToLoaded(raw);
    if (loaded[0]) loadNewFile(loaded[0]);
  };

  const handleOpenPasted = () => {
    const trimmed = pasteText.trim();
    if (!trimmed) return;
    const isHtml = /^<!DOCTYPE\s+html|^<html\b|^<(div|section|article|p|h1)\b/i.test(trimmed);
    const isMd = !isHtml && /^#{1,6}\s+|\*\*[^*]+\*\*/m.test(trimmed);
    const ext = isHtml ? 'html' : isMd ? 'md' : 'txt';
    const mime = isHtml ? 'text/html' : isMd ? 'text/markdown' : 'text/plain';
    const bytes = new TextEncoder().encode(pasteText);
    setShowPasteBox(false);
    setPasteText('');
    loadNewFile({
      name: `pasted-document.${ext}`,
      size: bytes.byteLength,
      type: mime,
      bytes,
    });
  };

  const jumpToHeading = (id: string) => {
    const target = contentRef.current?.querySelector(`#${CSS.escape ? CSS.escape(id) : id}`);
    if (target && typeof (target as HTMLElement).scrollIntoView === 'function') {
      (target as HTMLElement).scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    setOutlineOpen(false);
  };

  const jumpMatch = (delta: number) => {
    if (matchCount === 0) return;
    setActiveMatch((prev) => (prev + delta + matchCount) % matchCount);
  };

  const handleCopyPlainText = async () => {
    if (!parsed) return;
    await copyText(parsed.rawText);
    setCopiedMsg(t('docViewer.copiedPlainText'));
    setTimeout(() => setCopiedMsg(null), 1800);
  };

  const handleExportTxt = async () => {
    if (!parsed || !file) return;
    const stem = file.name.replace(/\.[^./\\]+$/, '') || 'document';
    await saveFile(new TextEncoder().encode(parsed.rawText), `${stem}.txt`, 'text/plain;charset=utf-8');
  };

  const handleExportHtml = async () => {
    if (!parsed || !file || !parsed.html) return;
    const stem = file.name.replace(/\.[^./\\]+$/, '') || 'document';
    const wrapped = `<!doctype html><html><head><meta charset="utf-8"><title>${file.name}</title></head><body>${parsed.html}</body></html>`;
    await saveFile(new TextEncoder().encode(wrapped), `${stem}.html`, 'text/html;charset=utf-8');
  };

  const canToggleSource = Boolean(parsed && parsed.mode === 'html' && parsed.rawSource);
  const textLines = parsed && (parsed.mode === 'text' || viewSource)
    ? (viewSource ? parsed.rawSource ?? parsed.rawText : parsed.rawText).split(/\r?\n/)
    : [];

  const body = !file ? (
    <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-6 sm:px-6">
      <OptionGroup
        title={t('docViewer.openTitle')}
        description={t('docViewer.openDescription')}
      >
        <FileDropzone
          accept={ACCEPT_DOCS}
          label={t('docViewer.dropLabel')}
          file={null}
          onFile={(f) => loadNewFile(f)}
          onClear={() => loadNewFile(null)}
        />
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <p className="text-xs text-text-muted">
            {t('docViewer.supportsNote')}
          </p>
          <button
            type="button"
            onClick={() => setShowPasteBox((v) => !v)}
            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border-default bg-surface-subtle px-2.5 text-xs font-medium text-text-primary hover:border-accent"
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{showPasteBox ? t('docViewer.hidePaste') : t('docViewer.pasteButton')}</span>
          </button>
        </div>

        {showPasteBox && (
          <div className="space-y-2 border-t border-border-default pt-3">
            <textarea
              aria-label={t('docViewer.pasteAria')}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              rows={6}
              placeholder={t('docViewer.pastePlaceholder')}
              className="w-full rounded-xl border border-border-default bg-surface-subtle p-3 font-mono text-xs text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
            />
            <button
              type="button"
              disabled={!pasteText.trim()}
              onClick={handleOpenPasted}
              className="inline-flex min-h-9 items-center rounded-xl bg-accent px-4 text-xs font-semibold text-accent-foreground hover:opacity-90 disabled:opacity-45"
            >
              {t('docViewer.openInViewer')}
            </button>
          </div>
        )}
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
        accept={ACCEPT_DOCS}
        aria-label={t('docViewer.openAnotherAria')}
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleOpenRawFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />

      {/* Scoped DOCX styles (sanitized) */}
      {parsed?.mode === 'docx' && parsed.scopedCss && !viewSource && (
        <style>{parsed.scopedCss}</style>
      )}
      <style>{`
        mark.ogun-find-hit { background: rgba(250, 204, 21, 0.45); color: inherit; border-radius: 2px; padding: 0 1px; }
        mark.ogun-find-hit-active { background: rgba(234, 88, 12, 0.8); color: #fff; }
        .ogun-docx-wrapper { background: transparent !important; padding: 0 !important; }
        .ogun-docx-wrapper > section.ogun-docx { background: #fff; color: #111827; box-shadow: 0 2px 10px rgba(0,0,0,0.08); margin: 0 auto 1rem auto !important; border-radius: 6px; max-width: 100%; overflow-x: auto; }
        .ogun-doc-prose h1 { font-size: 1.75em; font-weight: 700; margin: 0.9em 0 0.4em; line-height: 1.25; }
        .ogun-doc-prose h2 { font-size: 1.4em; font-weight: 700; margin: 0.85em 0 0.35em; line-height: 1.3; }
        .ogun-doc-prose h3 { font-size: 1.15em; font-weight: 600; margin: 0.75em 0 0.3em; }
        .ogun-doc-prose p { margin: 0.55em 0; line-height: 1.65; }
        .ogun-doc-prose ul, .ogun-doc-prose ol { margin: 0.5em 0; padding-left: 1.5em; list-style: revert; }
        .ogun-doc-prose table { border-collapse: collapse; margin: 0.75em 0; width: 100%; overflow-x: auto; display: block; }
        .ogun-doc-prose th, .ogun-doc-prose td { border: 1px solid rgba(128,128,128,0.35); padding: 0.4rem 0.6rem; text-align: left; }
        .ogun-doc-prose pre { overflow-x: auto; border-radius: 8px; padding: 0.75rem 1rem; background: rgba(128,128,128,0.12); font-size: 0.875em; }
        .ogun-doc-prose code { font-family: var(--font-mono, monospace); font-size: 0.9em; }
        .ogun-doc-prose blockquote { border-left: 3px solid rgba(128,128,128,0.45); margin: 0.75em 0; padding-left: 0.9rem; opacity: 0.85; }
        .ogun-doc-prose img { max-width: 100%; height: auto; border-radius: 4px; }
        .ogun-blocked-image-note { display: inline-block; font-size: 0.8em; opacity: 0.7; border: 1px dashed currentColor; border-radius: 4px; padding: 0.1rem 0.4rem; }
      `}</style>

      {/* 1. Single-line Top Toolbar */}
      <div
        data-testid="doc-viewer-top-toolbar"
        className="relative z-20 shrink-0 border-b border-border-default bg-surface-card px-2 py-1 sm:px-3"
      >
        <div className="mx-auto flex max-w-6xl flex-col gap-1">
          <div className="flex flex-nowrap items-center justify-between gap-2 overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <div className="inline-flex min-w-0 items-center gap-2">
              {parsed && parsed.outline.length > 0 && !viewSource && (
                <button
                  type="button"
                  aria-label={t('docViewer.outline')}
                  aria-expanded={outlineOpen}
                  onClick={() => setOutlineOpen((v) => !v)}
                  className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    outlineOpen
                      ? 'border-accent/50 bg-accent-soft text-accent'
                      : 'border-border-default bg-surface-subtle text-text-primary hover:border-border-strong'
                  }`}
                >
                  <List className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">{t('docViewer.outline')}</span>
                </button>
              )}
              <span className="truncate text-xs font-medium text-text-primary sm:text-sm">
                {file.name}
              </span>
              {parsed && (
                <span className="hidden shrink-0 rounded-md bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] text-text-muted md:inline">
                  {parsed.formatLabel}
                </span>
              )}
            </div>

            <button
              type="button"
              aria-label={fullscreen ? t('docViewer.exitFullscreen') : t('docViewer.fullscreen')}
              aria-pressed={fullscreen}
              onClick={toggleFullscreen}
              className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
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
              <span className="hidden sm:inline">{fullscreen ? t('docViewer.exit') : t('docViewer.fullscreen')}</span>
            </button>
          </div>

          {outlineOpen && parsed && parsed.outline.length > 0 && (
            <nav
              aria-label={t('docViewer.outlineAria')}
              className="max-h-48 overflow-y-auto rounded-xl border border-border-default bg-surface-canvas p-2"
            >
              <ul className="space-y-0.5">
                {parsed.outline.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => jumpToHeading(item.id)}
                      style={{ paddingLeft: `${0.5 + (item.level - 1) * 0.75}rem` }}
                      className="flex w-full items-center rounded-lg px-2 py-1 text-left text-xs text-text-primary hover:bg-surface-subtle"
                    >
                      <span className="truncate">{item.title}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </div>
      </div>

      {/* 2. Reading Stage */}
      <div
        ref={stageRef}
        data-testid="doc-viewer-stage"
        className="flex-1 min-h-0 overflow-auto bg-surface-subtle/70 p-3 sm:p-5"
      >
        <ErrorBanner error={error} onDismiss={() => setError(null)} />

        {loading && (
          <div className="m-auto flex min-h-48 items-center justify-center rounded-2xl border border-border-default bg-surface-card p-6">
            <OgunLoader size="md" label={t('docViewer.loading')} />
          </div>
        )}

        {parsed && !loading && (
          <div
            ref={contentRef}
            data-testid="doc-viewer-content"
            style={{ fontSize: `${zoomPct}%` }}
            className={`mx-auto w-full ${WIDTH_CLASS[widthPreset]} ${FONT_CLASS[fontPreset]} ${
              parsed.mode === 'docx' && !viewSource
                ? 'text-text-primary'
                : 'rounded-2xl border border-border-default bg-surface-card p-5 shadow-xs sm:p-8'
            }`}
          >
            {parsed.mode === 'text' || viewSource ? (
              <div className="overflow-x-auto font-mono text-xs leading-6 sm:text-sm">
                {lineNumbers ? (
                  <table className="w-full border-collapse">
                    <tbody>
                      {textLines.map((line, i) => (
                        <tr key={i}>
                          <td className="select-none pr-3 text-right align-top font-mono text-[11px] tabular-nums text-text-muted">
                            {i + 1}
                          </td>
                          <td
                            className={`align-top text-text-primary ${
                              wrapLines ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'
                            }`}
                          >
                            {line || ' '}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <pre
                    className={`m-0 text-text-primary ${
                      wrapLines ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'
                    }`}
                  >
                    {viewSource ? parsed.rawSource ?? parsed.rawText : parsed.rawText}
                  </pre>
                )}
              </div>
            ) : parsed.mode === 'docx' ? (
              <div dangerouslySetInnerHTML={{ __html: parsed.html }} />
            ) : (
              <div
                className="ogun-doc-prose text-text-primary"
                dangerouslySetInnerHTML={{ __html: parsed.html }}
              />
            )}
          </div>
        )}
      </div>

      {/* 3. Single-line Bottom Toolbar */}
      <div
        data-testid="doc-viewer-bottom-toolbar"
        className="relative z-20 shrink-0 border-t border-border-default bg-surface-card px-2 pb-[calc(env(safe-area-inset-bottom)+0.25rem)] pt-1 sm:px-3"
      >
        <div className="mx-auto flex max-w-6xl flex-col gap-1">
          {/* Find Bar */}
          {parsed && searchOpen && (
            <div className="flex flex-nowrap items-center gap-1.5 border-b border-border-default/70 pb-1">
              <div className="relative min-w-0 flex-1">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted"
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  type="search"
                  aria-label={t('docViewer.searchAria')}
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setActiveMatch(0);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      jumpMatch(e.shiftKey ? -1 : 1);
                    } else if (e.key === 'Escape') {
                      setSearchQuery('');
                      setSearchOpen(false);
                    }
                  }}
                  placeholder={t('docViewer.searchPlaceholder')}
                  className="h-8 w-full rounded-lg border border-border-default bg-surface-subtle pl-8 pr-3 text-xs text-text-primary placeholder:text-text-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
                />
              </div>
              <span className="shrink-0 font-mono text-xs tabular-nums text-text-muted">
                {!searchQuery.trim()
                  ? ''
                  : matchCount === 0
                    ? t('docViewer.noMatches')
                    : `${activeMatch + 1} / ${matchCount}`}
              </span>
              <button
                type="button"
                aria-label={t('docViewer.previousMatch')}
                disabled={matchCount === 0}
                onClick={() => jumpMatch(-1)}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-default bg-surface-subtle text-text-primary disabled:opacity-40"
              >
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={t('docViewer.nextMatch')}
                disabled={matchCount === 0}
                onClick={() => jumpMatch(1)}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-default bg-surface-subtle text-text-primary disabled:opacity-40"
              >
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={t('docViewer.closeSearch')}
                onClick={() => {
                  setSearchQuery('');
                  setSearchOpen(false);
                }}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-default bg-surface-subtle text-text-muted hover:text-text-primary"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Collapsible Config & Info Pane */}
          {configOpen && (
            <section
              data-testid="doc-viewer-config-panel"
              aria-label={t('docViewer.configAria')}
              className="space-y-2 border-b border-border-default/70 pb-2 pt-1"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {/* Width Preset */}
                  <div role="group" aria-label={t('docViewer.pageWidthAria')} className="inline-flex rounded-lg border border-border-default bg-surface-subtle p-0.5">
                    {([
                      ['narrow', t('docViewer.widthNarrow')],
                      ['comfortable', t('docViewer.widthComfortable')],
                      ['wide', t('docViewer.widthWide')],
                    ] as const).map(([w, label]) => (
                      <button
                        key={w}
                        type="button"
                        aria-pressed={widthPreset === w}
                        onClick={() => setWidthPreset(w)}
                        className={`h-7 rounded-md px-2 text-xs font-medium capitalize ${
                          widthPreset === w ? 'bg-surface-card text-accent shadow-xs' : 'text-text-muted hover:text-text-primary'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {/* Font Preset */}
                  <div role="group" aria-label={t('docViewer.typographyAria')} className="inline-flex rounded-lg border border-border-default bg-surface-subtle p-0.5">
                    {([
                      ['sans', t('docViewer.fontSans')],
                      ['serif', t('docViewer.fontSerif')],
                      ['mono', t('docViewer.fontMono')],
                    ] as const).map(([f, label]) => (
                      <button
                        key={f}
                        type="button"
                        aria-pressed={fontPreset === f}
                        onClick={() => setFontPreset(f)}
                        className={`h-7 rounded-md px-2 text-xs font-medium capitalize ${
                          fontPreset === f ? 'bg-surface-card text-accent shadow-xs' : 'text-text-muted hover:text-text-primary'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {canToggleSource && (
                    <button
                      type="button"
                      aria-pressed={viewSource}
                      onClick={() => setViewSource((v) => !v)}
                      className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-xs font-medium ${
                        viewSource
                          ? 'border-accent/50 bg-accent-soft text-accent'
                          : 'border-border-default bg-surface-subtle text-text-primary'
                      }`}
                    >
                      <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{viewSource ? t('docViewer.rendered') : t('docViewer.source')}</span>
                    </button>
                  )}

                  {(parsed?.mode === 'text' || viewSource) && (
                    <>
                      <button
                        type="button"
                        aria-pressed={wrapLines}
                        onClick={() => setWrapLines((v) => !v)}
                        className={`inline-flex h-8 items-center rounded-lg border px-2 text-xs font-medium ${
                          wrapLines
                            ? 'border-accent/50 bg-accent-soft text-accent'
                            : 'border-border-default bg-surface-subtle text-text-primary'
                        }`}
                      >
                        {t('docViewer.wrap')}
                      </button>
                      <button
                        type="button"
                        aria-pressed={lineNumbers}
                        onClick={() => setLineNumbers((v) => !v)}
                        className={`inline-flex h-8 items-center rounded-lg border px-2 text-xs font-medium ${
                          lineNumbers
                            ? 'border-accent/50 bg-accent-soft text-accent'
                            : 'border-border-default bg-surface-subtle text-text-primary'
                        }`}
                      >
                        {t('docViewer.lineNumbers')}
                      </button>
                    </>
                  )}
                </div>

                <button
                  type="button"
                  data-testid="doc-viewer-info-toggle"
                  aria-expanded={infoOpen}
                  onClick={() => setInfoOpen((v) => !v)}
                  className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border px-2 text-xs font-medium ${
                    infoOpen
                      ? 'border-accent/50 bg-accent-soft text-accent'
                      : 'border-border-default bg-surface-subtle text-text-primary'
                  }`}
                >
                  <Info className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('docViewer.info')}</span>
                </button>
              </div>

              {infoOpen && (
                <section
                  data-testid="doc-viewer-info-panel"
                  aria-label={t('docViewer.detailsAria')}
                  className="space-y-2.5 border-t border-border-default/70 pt-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border-default bg-surface-subtle px-2.5 text-xs font-medium text-text-primary hover:border-border-strong"
                      >
                        <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('docViewer.openDocument')}</span>
                      </button>
                      {parsed && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleCopyPlainText()}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border-default bg-surface-subtle px-2.5 text-xs font-medium text-text-primary hover:border-border-strong"
                          >
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{copiedMsg ?? t('docViewer.copyText')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleExportTxt()}
                            className="inline-flex min-h-9 items-center rounded-lg border border-border-default bg-surface-subtle px-2.5 text-xs font-medium text-text-primary hover:border-border-strong"
                          >
                            {t('docViewer.exportTxt')}
                          </button>
                          {parsed.html && (
                            <button
                              type="button"
                              onClick={() => void handleExportHtml()}
                              className="inline-flex min-h-9 items-center rounded-lg border border-border-default bg-surface-subtle px-2.5 text-xs font-medium text-text-primary hover:border-border-strong"
                            >
                              {t('docViewer.exportHtml')}
                            </button>
                          )}
                        </>
                      )}
                    </div>

                    <ActionBar
                      sourceToolId="doc-viewer"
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

                  {parsed && (
                    <dl className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border-default/60 pt-1.5 text-[11px] text-text-muted">
                      {parsed.metadata.title && (
                        <div>
                          <dt className="inline">{t('docViewer.meta.title')} </dt>
                          <dd className="inline font-medium text-text-primary">{parsed.metadata.title}</dd>
                        </div>
                      )}
                      {parsed.metadata.author && (
                        <div>
                          <dt className="inline">{t('docViewer.meta.author')} </dt>
                          <dd className="inline font-medium text-text-primary">{parsed.metadata.author}</dd>
                        </div>
                      )}
                      <div>
                        <dt className="inline">{t('docViewer.meta.format')} </dt>
                        <dd className="inline font-medium text-text-primary">{parsed.formatLabel}</dd>
                      </div>
                      <div>
                        <dt className="inline">{t('docViewer.meta.size')} </dt>
                        <dd className="inline font-mono tabular-nums text-text-primary">{formatBytes(file.size)}</dd>
                      </div>
                      <div>
                        <dt className="inline">{t('docViewer.meta.words')} </dt>
                        <dd className="inline font-mono tabular-nums text-text-primary">{parsed.metadata.wordCount}</dd>
                      </div>
                      <div>
                        <dt className="inline">{t('docViewer.meta.lines')} </dt>
                        <dd className="inline font-mono tabular-nums text-text-primary">{parsed.metadata.lineCount}</dd>
                      </div>
                      {parsed.metadata.sections && (
                        <div>
                          <dt className="inline">{t('docViewer.meta.chapters')} </dt>
                          <dd className="inline font-mono tabular-nums text-text-primary">{parsed.metadata.sections}</dd>
                        </div>
                      )}
                    </dl>
                  )}
                </section>
              )}
            </section>
          )}

          {/* Main Single-line Row */}
          <div className="flex flex-nowrap items-center justify-between gap-1.5 overflow-x-auto whitespace-nowrap sm:grid sm:grid-cols-[1fr_auto_1fr]">
            <div className="inline-flex shrink-0 items-center gap-1 sm:justify-self-start">
              <button
                type="button"
                aria-label={t('docViewer.zoomOut')}
                disabled={zoomPct <= 50}
                onClick={() => setZoomPct((z) => Math.max(50, z - 10))}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-default bg-surface-subtle text-text-primary disabled:opacity-40"
              >
                <ZoomOut className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={t('docViewer.resetZoom')}
                onClick={() => setZoomPct(100)}
                className="min-w-11 rounded-lg px-1 py-1 text-center font-mono text-[11px] font-medium tabular-nums text-text-primary hover:bg-surface-subtle"
              >
                {zoomPct}%
              </button>
              <button
                type="button"
                aria-label={t('docViewer.zoomIn')}
                disabled={zoomPct >= 250}
                onClick={() => setZoomPct((z) => Math.min(250, z + 10))}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-default bg-surface-subtle text-text-primary disabled:opacity-40"
              >
                <ZoomIn className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="shrink-0 font-mono text-[11px] tabular-nums text-text-muted sm:justify-self-center">
              {parsed
                ? parsed.mode === 'text' || viewSource
                  ? t('docViewer.linesCount', { count: parsed.metadata.lineCount })
                  : t('docViewer.wordsAndRead', {
                      words: parsed.metadata.wordCount,
                      minutes: parsed.metadata.readingMinutes,
                    })
                : ''}
            </div>

            <div className="inline-flex shrink-0 items-center gap-1 sm:justify-self-end">
              {parsed && (
                <button
                  type="button"
                  aria-label={t('docViewer.find')}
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
                    searchOpen
                      ? 'border-accent/50 bg-accent-soft text-accent'
                      : 'border-border-default bg-surface-subtle text-text-primary'
                  }`}
                >
                  <Search className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden xl:inline">{t('docViewer.find')}</span>
                </button>
              )}
              <button
                type="button"
                data-testid="doc-viewer-config-toggle"
                aria-label={t('docViewer.config')}
                aria-expanded={configOpen}
                onClick={() => {
                  const next = !configOpen;
                  setConfigOpen(next);
                  if (next) setSearchOpen(false);
                  else setInfoOpen(false);
                }}
                className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-xs font-medium ${
                  configOpen
                    ? 'border-accent/50 bg-accent-soft text-accent'
                    : 'border-border-default bg-surface-subtle text-text-primary'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{t('docViewer.config')}</span>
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
