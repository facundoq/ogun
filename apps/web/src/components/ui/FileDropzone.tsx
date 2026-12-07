import { FileUp, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { formatBytes } from '../../platform';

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
  onClear?: () => void;
  enablePaste?: boolean;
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
};

function inferImageMimeByName(name: string): string | null {
  const ext = name.split('.').pop()?.toLowerCase();
  return ext ? (IMAGE_EXT_MIME[ext] ?? null) : null;
}

function inferImageMime(file: LoadedFile | null | undefined): string | null {
  if (!file) return null;
  if (file.type && file.type.startsWith('image/')) return file.type;
  return inferImageMimeByName(file.name);
}

export function FileDropzone({
  accept,
  label = 'Drop a file here or browse',
  hint = '100% local — files never leave your device. You can also paste (Ctrl+V).',
  file,
  onFile,
  onClear,
  enablePaste = true,
}: FileDropzoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);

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

  const readFile = useCallback(
    async (raw: File) => {
      const buf = await raw.arrayBuffer();
      const name = raw.name || 'pasted-file';
      const inferred =
        raw.type && raw.type !== 'application/octet-stream'
          ? raw.type
          : (inferImageMimeByName(name) ?? raw.type) || 'application/octet-stream';
      onFile({
        name,
        size: raw.size,
        type: inferred,
        bytes: new Uint8Array(buf),
      });
    },
    [onFile],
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
        void readFile(items[0]);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [enablePaste, readFile]);

  return (
    <div className="flex flex-col gap-2.5">
      <div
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
          const dropped = e.dataTransfer.files?.[0];
          if (dropped) void readFile(dropped);
        }}
        className={`flex min-h-32 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed p-5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-canvas ${
          dragging
            ? 'border-accent bg-accent-soft'
            : 'border-border-strong bg-surface-card hover:border-accent'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          className="hidden"
          onChange={(e) => {
            const selected = e.target.files?.[0];
            if (selected) void readFile(selected);
            e.target.value = '';
          }}
        />
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface-subtle text-accent">
          <FileUp className="h-5 w-5" aria-hidden="true" />
        </div>
        <p className="text-sm font-medium text-text-primary">{label}</p>
        <p className="max-w-xs text-xs text-text-muted">{hint}</p>
      </div>

      {file && (
        <div className="flex flex-col gap-2.5 rounded-xl border border-border-default bg-surface-card p-3">
          {imagePreviewUrl && (
            <div className="ogun-checkerboard flex items-center justify-center rounded-lg border border-border-default p-2">
              <img
                src={imagePreviewUrl}
                alt={`Uploaded image preview: ${file.name}`}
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
                aria-label="Remove file"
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
