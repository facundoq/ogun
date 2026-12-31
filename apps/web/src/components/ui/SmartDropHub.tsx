import { ArrowRight, ClipboardPaste, FileUp, Loader2, Sparkles, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { getLocalizedToolName } from '../../i18n';
import { engines } from '../../engines';
import {
  clearSmartDropSnapshot,
  consumeIncomingShare,
  detectFilesPayload,
  detectTextPayload,
  detectZipBatchFromEntries,
  formatBytes,
  getSmartDropSnapshot,
  INCOMING_SHARE_EVENT,
  inferMimeFromFilename,
  isSinglePdfPayload,
  isZipFile,
  readRawFilesToLoaded,
  sanitizePlatformFilename,
  setPendingHandoff,
  setSmartDropSnapshot,
  ZIP_BATCH_MAX_BYTES,
  type SmartDetectionResult,
  type SmartSuggestion,
  type ToolHandoff,
  type ZipBatchAnalysis,
} from '../../platform';
import { recordRecentInput, registerFileHandle } from '../../platform/recentFiles';
import { CATEGORY_COLORS, getToolById } from '../../registry/tools';
import type { LoadedFile } from './FileDropzone';
import { ToolIcon } from './ToolIcon';

// Cache extracted ZIP batch entries in memory so navigating back lets the user try another batch tool instantly
const zipExtractionCache = new WeakMap<Uint8Array, LoadedFile[]>();

export function SmartDropHub() {
  const { t } = useTranslation(['common', 'registry']);
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const resultsRef = useRef<HTMLDivElement | null>(null);
  const [focusIncomingSeq, setFocusIncomingSeq] = useState(0);

  const initialSnapshot = getSmartDropSnapshot();
  const [text, setText] = useState(() => initialSnapshot.text);
  const [files, setFiles] = useState<LoadedFile[]>(() => initialSnapshot.files);
  const [source, setSource] = useState<'smart-drop' | 'share-target' | 'android-share'>(
    () => initialSnapshot.source,
  );
  const [dragging, setDragging] = useState(false);
  const [pasteFeedback, setPasteFeedback] = useState<string | null>(null);
  const [zipBatch, setZipBatch] = useState<ZipBatchAnalysis | null>(null);
  const [extractingZip, setExtractingZip] = useState(false);

  // Persist current Smart Drop Hub input across route navigation so returning to Home keeps it ready
  useEffect(() => {
    setSmartDropSnapshot({ text, files, source });
  }, [text, files, source]);

  const applyIncoming = useCallback(
    (incoming: ToolHandoff) => {
      if (incoming.files && incoming.files.length > 0) {
        const nextSource = incoming.source === 'android-share' ? 'android-share' : 'share-target';
        if (isSinglePdfPayload(incoming.files)) {
          setSmartDropSnapshot({ text: '', files: incoming.files, source: nextSource });
          setPendingHandoff({
            targetToolId: 'pdf-viewer',
            files: incoming.files,
            source: nextSource,
          });
          navigate('/pdf-viewer');
          return;
        }
        setFiles(incoming.files);
        setText('');
        setSource(nextSource);
        setFocusIncomingSeq((n) => n + 1);
      } else if (incoming.text && incoming.text.trim().length > 0) {
        setText(incoming.text);
        setFiles([]);
        setSource(incoming.source === 'android-share' ? 'android-share' : 'share-target');
        setFocusIncomingSeq((n) => n + 1);
      }
    },
    [navigate],
  );

  // Consume any share-target or Android share intent queued before mount, and listen live
  useEffect(() => {
    const existing = consumeIncomingShare();
    if (existing) applyIncoming(existing);

    const onShare = (e: Event) => {
      const detail = (e as CustomEvent<ToolHandoff>).detail;
      if (detail) {
        consumeIncomingShare();
        applyIncoming(detail);
      }
    };
    window.addEventListener(INCOMING_SHARE_EVENT, onShare);
    return () => window.removeEventListener(INCOMING_SHARE_EVENT, onShare);
  }, [applyIncoming]);

  const handleLoadedFiles = useCallback(
    async (raw: FileList | File[], handles?: Array<FileSystemFileHandle | null>) => {
      if (!raw || raw.length === 0) return;
      const loaded = await readRawFilesToLoaded(raw);
      if (loaded.length === 0) return;
      if (handles) {
        loaded.forEach((item, idx) => {
          registerFileHandle(item.bytes, handles[idx]);
        });
      }
      if (isSinglePdfPayload(loaded)) {
        const pdfTool = getToolById('pdf-viewer');
        void recordRecentInput({
          toolId: pdfTool.id,
          toolName: pdfTool.name,
          toolPath: pdfTool.path,
          file: loaded[0],
        });
        setSmartDropSnapshot({ text: '', files: loaded, source: 'smart-drop' });
        setPendingHandoff({
          targetToolId: 'pdf-viewer',
          files: loaded,
          source: 'smart-drop',
        });
        navigate('/pdf-viewer');
        return;
      }
      setFiles(loaded);
      setText('');
      setSource('smart-drop');
      setPasteFeedback(null);
    },
    [navigate],
  );

  // Global window paste on Home page when focus is outside inputs
  useEffect(() => {
    const onWindowPaste = (e: ClipboardEvent) => {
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
      const clipFiles = e.clipboardData?.files;
      if (clipFiles && clipFiles.length > 0) {
        e.preventDefault();
        void handleLoadedFiles(clipFiles);
        return;
      }
      const clipText = e.clipboardData?.getData('text/plain');
      if (clipText && clipText.trim().length > 0) {
        e.preventDefault();
        setText(clipText);
        setFiles([]);
        setSource('smart-drop');
      }
    };
    window.addEventListener('paste', onWindowPaste);
    return () => window.removeEventListener('paste', onWindowPaste);
  }, [handleLoadedFiles]);

  const handlePasteButton = async () => {
    setPasteFeedback(null);
    try {
      if (navigator.clipboard?.read) {
        try {
          const items = await navigator.clipboard.read();
          const pastedFiles: File[] = [];
          for (const item of items) {
            const imgType = item.types.find((t) => t.startsWith('image/'));
            if (imgType) {
              const blob = await item.getType(imgType);
              const ext = imgType.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
              pastedFiles.push(new File([blob], `clipboard-image.${ext}`, { type: imgType }));
            }
          }
          if (pastedFiles.length > 0) {
            await handleLoadedFiles(pastedFiles);
            return;
          }
        } catch {
          // Fall back to readText when image clipboard permission is unavailable
        }
      }
      if (navigator.clipboard?.readText) {
        const clipText = await navigator.clipboard.readText();
        if (clipText.trim()) {
          setText(clipText);
          setFiles([]);
          setSource('smart-drop');
          return;
        }
        setPasteFeedback(t('smartDrop.clipboardEmpty'));
        return;
      }
      setPasteFeedback(t('smartDrop.pasteHint'));
    } catch {
      setPasteFeedback(t('smartDrop.pasteBoxHint'));
    }
  };

  // Inspect single ZIP files (< 100 MB) to detect uniform-format archives for direct batch handoff
  useEffect(() => {
    if (files.length !== 1 || !isZipFile(files[0]) || files[0].size >= ZIP_BATCH_MAX_BYTES) {
      setZipBatch(null);
      return;
    }
    let cancelled = false;
    const zipFile = files[0];
    setZipBatch(null);
    void engines.archive
      .inspect(zipFile.bytes, zipFile.name)
      .then((report) => {
        if (cancelled) return;
        setZipBatch(detectZipBatchFromEntries(report.entries, zipFile.name, zipFile.size));
      })
      .catch(() => {
        if (!cancelled) setZipBatch(null);
      });
    return () => {
      cancelled = true;
    };
  }, [files]);

  const detection: SmartDetectionResult | null = useMemo(() => {
    if (files.length > 0) {
      if (zipBatch && files.length === 1) {
        return {
          kind: 'files',
          detectedLabel: zipBatch.detectedLabel,
          summary: zipBatch.summary,
          suggestions: zipBatch.suggestions,
        };
      }
      return detectFilesPayload(files);
    }
    if (text.trim().length > 0) return detectTextPayload(text);
    return null;
  }, [files, text, zipBatch]);

  const handleOpenSuggestion = async (suggestion: SmartSuggestion) => {
    const tool = getToolById(suggestion.toolId);

    if (suggestion.extractZipForBatch && zipBatch && files.length === 1) {
      const zipFile = files[0];
      let extracted = zipExtractionCache.get(zipFile.bytes);
      if (!extracted) {
        setExtractingZip(true);
        setPasteFeedback(null);
        try {
          const MAX_ZIP_BATCH_EXTRACTED_BYTES = 250 * 1024 * 1024;
          let totalExtractedBytes = 0;
          const outFiles: LoadedFile[] = [];
          for (const entryPath of zipBatch.entryPaths) {
            const res = await engines.archive.extract(zipFile.bytes, entryPath, zipFile.name);
            totalExtractedBytes += res.bytes.byteLength;
            if (totalExtractedBytes > MAX_ZIP_BATCH_EXTRACTED_BYTES) {
              setPasteFeedback(t('smartDrop.zipLimit'));
              return;
            }
            const baseName = sanitizePlatformFilename(entryPath, 'extracted.bin');
            outFiles.push({
              name: baseName,
              size: res.bytes.byteLength,
              type: inferMimeFromFilename(baseName, res.mimeType || 'application/octet-stream'),
              bytes: res.bytes,
            });
          }
          extracted = outFiles;
          zipExtractionCache.set(zipFile.bytes, extracted);
        } catch {
          setPasteFeedback(t('smartDrop.zipError'));
          setExtractingZip(false);
          return;
        } finally {
          setExtractingZip(false);
        }
      }
      setPendingHandoff({
        targetToolId: suggestion.toolId,
        files: extracted,
        formatHint: suggestion.formatHint,
        source,
      });
      navigate(tool.path);
      return;
    }

    if (files.length > 0) {
      void recordRecentInput({
        toolId: tool.id,
        toolName: tool.name,
        toolPath: tool.path,
        file: files[0],
      });
    }
    setPendingHandoff({
      targetToolId: suggestion.toolId,
      text: files.length === 0 && text.trim().length > 0 ? text : undefined,
      files: files.length > 0 ? files : undefined,
      formatHint: suggestion.formatHint,
      source,
    });
    navigate(tool.path);
  };

  const handleClear = () => {
    setText('');
    setFiles([]);
    setZipBatch(null);
    setSource('smart-drop');
    setPasteFeedback(null);
    clearSmartDropSnapshot();
  };

  const hasPayload = files.length > 0 || text.trim().length > 0;

  useEffect(() => {
    if (focusIncomingSeq === 0 || !detection) return;
    const el = resultsRef.current;
    if (!el) return;
    const frame = window.requestAnimationFrame(() => {
      if (typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      el.focus({ preventScroll: true });
    });
    setFocusIncomingSeq(0);
    return () => window.cancelAnimationFrame(frame);
  }, [focusIncomingSeq, detection]);

  return (
    <section
      aria-label={t('smartDrop.regionAria')}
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
          const rawFiles = Array.from(e.dataTransfer.files);
          const items = e.dataTransfer.items;
          const handlePromises: Promise<FileSystemFileHandle | null>[] = [];
          if (items) {
            for (let i = 0; i < items.length; i++) {
              const item = items[i] as DataTransferItem & {
                getAsFileSystemHandle?: () => Promise<FileSystemHandle | null>;
              };
              if (item.kind !== 'file') continue;
              if (typeof item.getAsFileSystemHandle === 'function') {
                handlePromises.push(
                  item
                    .getAsFileSystemHandle()
                    .then((h) => (h && h.kind === 'file' ? (h as FileSystemFileHandle) : null))
                    .catch(() => null),
                );
              } else {
                handlePromises.push(Promise.resolve(null));
              }
            }
          }
          void Promise.all(handlePromises).then((handles) =>
            handleLoadedFiles(rawFiles, handles.length > 0 ? handles : undefined),
          );
        }
      }}
      className={`mb-7 rounded-2xl border-2 transition-colors ${
        dragging
          ? 'border-dashed border-accent bg-accent-soft/60'
          : hasPayload
            ? 'border-accent/45 bg-surface-card'
            : 'border-dashed border-border-strong bg-surface-card hover:border-accent/60'
      } p-4 sm:p-6`}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        aria-label={t('smartDrop.fileInputAria')}
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleLoadedFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <Sparkles className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold tracking-tight text-text-primary">
                {t('smartDrop.title')}
              </h2>
              <span className="inline-flex items-center rounded-full border border-accent/35 bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent">
                {t('smartDrop.badge')}
              </span>
              {source !== 'smart-drop' && hasPayload && (
                <span className="inline-flex items-center rounded-full border border-border-default bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-text-muted">
                  {t('smartDrop.sharedBadge')}
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-text-muted">
              {t('smartDrop.description')}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-semibold text-accent-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <FileUp className="h-4 w-4" aria-hidden="true" />
            <span>{t('smartDrop.browseFiles')}</span>
          </button>
          <button
            type="button"
            onClick={() => void handlePasteButton()}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border-default bg-surface-subtle px-3.5 text-xs font-semibold text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <ClipboardPaste className="h-4 w-4 text-accent" aria-hidden="true" />
            <span>{t('smartDrop.paste')}</span>
          </button>
          {hasPayload && (
            <button
              type="button"
              onClick={handleClear}
              aria-label={t('smartDrop.clearAria')}
              className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-border-default bg-surface-subtle px-3 text-xs font-medium text-text-muted hover:border-status-danger/50 hover:text-status-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('smartDrop.clear')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline text / clipboard paste area (hidden when files are loaded to keep focus on files) */}
      {files.length === 0 ? (
        <div className="mt-3.5">
          <textarea
            rows={2}
            aria-label={t('smartDrop.textareaAria')}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setSource('smart-drop');
              setPasteFeedback(null);
            }}
            onPaste={(e) => {
              const pastedFiles = e.clipboardData?.files;
              if (pastedFiles && pastedFiles.length > 0) {
                e.preventDefault();
                void handleLoadedFiles(pastedFiles);
              }
            }}
            placeholder={t('smartDrop.placeholder')}
            spellCheck={false}
            className="w-full resize-y rounded-xl border border-border-default bg-surface-subtle/80 px-3.5 py-2.5 font-mono text-xs sm:text-sm text-text-primary placeholder:font-sans placeholder:text-text-muted focus:border-accent focus:bg-surface-card focus:outline-none focus:ring-2 focus:ring-accent/30"
          />
          {pasteFeedback && (
            <p className="mt-1.5 text-xs text-text-muted" role="status">
              {pasteFeedback}
            </p>
          )}
        </div>
      ) : (
        <div className="mt-3.5 flex flex-wrap items-center gap-2 rounded-xl border border-border-default bg-surface-subtle px-3 py-2">
          {files.slice(0, 6).map((f, idx) => (
            <span
              key={`${f.name}-${idx}`}
              className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-border-default bg-surface-card px-2.5 py-1 font-mono text-xs text-text-primary"
            >
              <span className="truncate max-w-44">{f.name}</span>
              <span className="text-text-muted">({formatBytes(f.size)})</span>
              {files.length > 1 && (
                <button
                  type="button"
                  aria-label={t('smartDrop.removeFile', { name: f.name })}
                  onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                  className="text-text-muted hover:text-status-danger"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </span>
          ))}
          {files.length > 6 && (
            <span className="font-mono text-xs text-text-muted">
              {t('smartDrop.moreFiles', { count: files.length - 6 })}
            </span>
          )}
        </div>
      )}

      {/* Smart Detection Results */}
      {detection && (
        <div
          ref={resultsRef}
          tabIndex={-1}
          aria-label={t('smartDrop.resultsAria')}
          className="mt-4 scroll-mt-20 rounded-xl border-t border-border-default pt-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-accent-soft px-2.5 py-1 text-xs font-semibold text-accent">
                {t('smartDrop.detected', { label: detection.detectedLabel })}
              </span>
              <span className="font-mono text-xs text-text-muted">{detection.summary}</span>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs text-text-muted">
              {extractingZip ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />
                  {t('smartDrop.unpackingZip')}
                </>
              ) : source !== 'smart-drop' ? (
                t('smartDrop.sharedHint')
              ) : (
                t('smartDrop.clickHint')
              )}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {detection.suggestions.map((suggestion) => {
              const tool = getToolById(suggestion.toolId);
              const colors = CATEGORY_COLORS[tool.category];
              return (
                <button
                  key={suggestion.toolId}
                  type="button"
                  disabled={extractingZip}
                  onClick={() => void handleOpenSuggestion(suggestion)}
                  className="group flex min-h-14 items-center gap-3 rounded-xl border border-border-default bg-surface-subtle/70 p-3 text-start transition-colors hover:border-accent hover:bg-surface-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60"
                >
                  <ToolIcon name={tool.icon} category={tool.category} size="sm" badge />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-semibold text-text-primary">
                        {getLocalizedToolName(tool)}
                      </span>
                      {suggestion.badge && (
                        <span
                          style={{
                            color: colors.color,
                            backgroundColor: colors.soft,
                            borderColor: colors.border,
                          }}
                          className="shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold"
                        >
                          {suggestion.badge}
                        </span>
                      )}
                    </div>
                    <p className="truncate text-xs text-text-muted">{suggestion.reason}</p>
                  </div>
                  <ArrowRight
                    style={{ color: colors.color }}
                    className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5"
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
