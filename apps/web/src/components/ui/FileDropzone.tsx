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

  const readFile = useCallback(
    async (raw: File) => {
      const buf = await raw.arrayBuffer();
      onFile({
        name: raw.name || 'pasted-file',
        size: raw.size,
        type: raw.type || 'application/octet-stream',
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
        <div className="flex items-center justify-between gap-2 rounded-xl border border-border-default bg-surface-card px-3.5 py-2.5">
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
      )}
    </div>
  );
}
