import { FileText, FileUp, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useInRouterContext, useLocation } from 'react-router-dom';
import { formatBytes } from '../../platform';
import { recordRecentInput, registerFileHandle } from '../../platform/recentFiles';
import { getToolIdByPath } from '../../registry/toolSpecs';
import { getToolById } from '../../registry/tools';

export interface LoadedFile {
  name: string;
  size: number;
  type: string;
  bytes: Uint8Array;
}

interface FileDropzoneProps {
  accept?: string;
  label?: string;
  hint?: string;
  file?: LoadedFile | null;
  onFile: (file: LoadedFile) => void;
  /** Optional multi-file callback. When provided with `multiple`, all dropped/selected files are passed at once. */
  onFiles?: (files: LoadedFile[]) => void;
  multiple?: boolean;
  onClear?: () => void;
  enablePaste?: boolean;
  variant?: 'default' | 'compact';
  testId?: string;
}

const IMAGE_EXT_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  avif: 'image/avif',
  jxl: 'image/jxl',
  heic: 'image/heic',
  heif: 'image/heif',
};

const NON_NATIVE_PREVIEW_MIMES = new Set(['image/heic', 'image/heif', 'image/jxl']);

function inferImageMimeByName(name: string): string | null {
  const ext = name.split('.').pop()?.toLowerCase();
  return ext && Object.prototype.hasOwnProperty.call(IMAGE_EXT_MIME, ext)
    ? IMAGE_EXT_MIME[ext]
    : null;
}

function inferImageMime(file: LoadedFile | null | undefined): string | null {
  if (!file) return null;
  const mime =
    file.type && file.type.startsWith('image/') ? file.type.toLowerCase() : inferImageMimeByName(file.name);
  if (!mime || NON_NATIVE_PREVIEW_MIMES.has(mime)) return null;
  return mime;
}

interface DataTransferItemWithHandle extends DataTransferItem {
  getAsFileSystemHandle?: () => Promise<FileSystemHandle | null>;
}

async function extractDropHandles(
  dataTransfer: DataTransfer | null,
  limit?: number,
): Promise<Array<FileSystemFileHandle | null>> {
  const items = dataTransfer?.items;
  if (!items || items.length === 0) return [];
  const results: Array<FileSystemFileHandle | null> = [];
  for (let i = 0; i < items.length; i++) {
    if (limit !== undefined && results.length >= limit) break;
    const item = items[i] as DataTransferItemWithHandle;
    if (item.kind !== 'file') continue;
    if (typeof item.getAsFileSystemHandle !== 'function') {
      results.push(null);
      continue;
    }
    try {
      const h = await item.getAsFileSystemHandle();
      results.push(h && h.kind === 'file' ? (h as FileSystemFileHandle) : null);
    } catch {
      results.push(null);
    }
  }
  return results;
}

function RecentInputRouterSync({ pathnameRef }: { pathnameRef: { current: string | null } }) {
  const location = useLocation();
  pathnameRef.current = location.pathname;
  return null;
}

export function FileDropzone({
  accept,
  label,
  hint,
  file,
  onFile,
  onFiles,
  multiple = false,
  onClear,
  enablePaste = true,
  variant = 'default',
  testId,
}: FileDropzoneProps) {
  const { t } = useTranslation('ui');
  const resolvedLabel = label ?? t('dropzone.defaultLabel');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const inRouter = useInRouterContext();
  const pathnameRef = useRef<string | null>(null);
  const recordInput = useCallback((loadedList: LoadedFile[]) => {
    if (!pathnameRef.current || loadedList.length === 0) return;
    const toolId = getToolIdByPath(pathnameRef.current);
    if (!toolId) return;
    const tool = getToolById(toolId);
    const first = loadedList[0];
    if (!first) return;
    void recordRecentInput({
      toolId: tool.id,
      toolName: tool.name,
      toolPath: tool.path,
      file: first,
    });
  }, []);

  useEffect(() => {
    const mime = inferImageMime(file);
    if (!file || !mime) {
      setImagePreviewUrl(null);
      return;
    }
    const copy = new Uint8Array(file.bytes.byteLength);
    copy.set(file.bytes);
    const url = URL.createObjectURL(new Blob([copy.buffer], { type: mime }));
    setImagePreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const readFiles = useCallback(
    async (rawList: FileList | File[], handles?: Array<FileSystemFileHandle | null>) => {
      const arr = Array.from(rawList);
      if (arr.length === 0) return;
      const loadedList = await Promise.all(
        arr.map(async (raw, idx) => {
          const buf = await raw.arrayBuffer();
          const bytes = new Uint8Array(buf);
          const handle = handles?.[idx] ?? null;
          if (handle) {
            registerFileHandle(bytes, handle);
          }
          const name = raw.name || 'pasted-file';
          const inferred =
            raw.type && raw.type !== 'application/octet-stream'
              ? raw.type
              : (inferImageMimeByName(name) ?? raw.type) || 'application/octet-stream';
          return {
            name,
            size: raw.size,
            type: inferred,
            bytes,
          };
        }),
      );
      recordInput(loadedList);
      if (multiple && onFiles) {
        onFiles(loadedList);
      } else if (multiple) {
        for (const item of loadedList) onFile(item);
      } else {
        onFile(loadedList[0]);
      }
    },
    [multiple, onFile, onFiles, recordInput],
  );

  useEffect(() => {
    if (!enablePaste) return;
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      const items = e.clipboardData?.files;
      if (items && items.length > 0) {
        e.preventDefault();
        void readFiles(multiple ? items : [items[0]]);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [enablePaste, multiple, readFiles]);

  const hiddenInput = (
    <>
      {inRouter && <RecentInputRouterSync pathnameRef={pathnameRef} />}
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void readFiles(multiple ? e.target.files : [e.target.files[0]]);
          }
          e.target.value = '';
        }}
      />
    </>
  );

  if (variant === 'compact') {
    return (
      <div
        data-testid={testId}
        data-has-file={file ? 'true' : 'false'}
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
            const selected = multiple ? rawFiles : [rawFiles[0]];
            const handlesPromise = extractDropHandles(e.dataTransfer, multiple ? undefined : 1);
            void handlesPromise.then((handles) => readFiles(selected, handles));
          }
        }}
        className={`flex min-h-24 items-stretch rounded-xl border transition-colors ${
          dragging
            ? 'border-dashed border-accent bg-accent-soft'
            : file
              ? 'border-border-strong bg-surface-card hover:border-accent'
              : 'border-dashed border-border-strong bg-surface-card hover:border-accent'
        }`}
      >
        {hiddenInput}
        {!file ? (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="flex min-h-24 w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-xl px-4 py-3 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-canvas"
          >
            <div className="inline-flex items-center gap-1.5 text-sm font-medium text-text-primary">
              <FileUp className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              <span>{resolvedLabel}</span>
            </div>
            {hint && <span className="text-xs text-text-muted">{hint}</span>}
          </button>
        ) : (
          <div className="flex w-full items-start gap-2 p-3">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="flex min-w-0 flex-1 cursor-pointer flex-col gap-1.5 rounded-lg text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                {resolvedLabel}
              </span>
              {imagePreviewUrl && (
                <div className="ogun-checkerboard flex items-center justify-center rounded-lg border border-border-default p-1.5">
                  <img
                    src={imagePreviewUrl}
                    alt={t('dropzone.previewAlt', { name: file.name })}
                    className="max-h-24 w-auto max-w-full rounded-md object-contain"
                  />
                </div>
              )}
              <div className="flex min-w-0 items-start gap-2">
                <FileText className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <span className="block text-sm font-medium leading-snug text-text-primary break-words [overflow-wrap:anywhere]">
                    {file.name}
                  </span>
                  <span className="mt-0.5 block font-mono text-[11px] tabular-nums text-text-muted">
                    {formatBytes(file.size)}
                  </span>
                </div>
              </div>
            </button>
            {onClear && (
              <button
                type="button"
                onClick={onClear}
                aria-label={
                  label ? t('dropzone.removeLabel', { label }) : t('dropzone.removeFile')
                }
                title={t('dropzone.removeFile')}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-status-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2.5">
      <div
        data-testid={testId}
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            const rawFiles = Array.from(e.dataTransfer.files);
            const selected = multiple ? rawFiles : [rawFiles[0]];
            const handlesPromise = extractDropHandles(e.dataTransfer, multiple ? undefined : 1);
            void handlesPromise.then((handles) => readFiles(selected, handles));
          }
        }}
        className={`flex min-h-32 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed p-5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-canvas ${
          dragging
            ? 'border-accent bg-accent-soft'
            : 'border-border-strong bg-surface-card hover:border-accent'
        }`}
      >
        {hiddenInput}
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface-subtle text-accent">
          <FileUp className="h-5 w-5" aria-hidden="true" />
        </div>
        <p className="text-sm font-medium text-text-primary">{resolvedLabel}</p>
        {hint && <p className="max-w-xs text-xs text-text-muted">{hint}</p>}
      </div>

      {file && (
        <div className="flex flex-col gap-2.5 rounded-xl border border-border-default bg-surface-card p-3">
          {imagePreviewUrl && (
            <div className="ogun-checkerboard flex items-center justify-center rounded-lg border border-border-default p-2">
              <img
                src={imagePreviewUrl}
                alt={t('dropzone.previewAlt', { name: file.name })}
                className="max-h-40 w-auto max-w-full rounded-md object-contain"
              />
            </div>
          )}
          <div className="flex items-center justify-between gap-2 px-0.5">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-text-primary">{file.name}</p>
              <p className="font-mono text-xs tabular-nums text-text-muted">
                {formatBytes(file.size)} · {file.type}
              </p>
            </div>
            {onClear && (
              <button
                type="button"
                onClick={onClear}
                aria-label={t('dropzone.removeFile')}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-status-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
