import { Download, Trash2 } from 'lucide-react';
import { formatBytes, saveFile } from '../../platform';
import type { LoadedFile } from './FileDropzone';

export interface BatchOutputEntry {
  filename: string;
  mimeType: string;
  beforeBytes: number;
  bytes: Uint8Array;
  note?: string;
}

export function deduplicateFilename(desired: string, used: Set<string>): string {
  if (!used.has(desired)) {
    used.add(desired);
    return desired;
  }
  const dotIdx = desired.lastIndexOf('.');
  const stem = dotIdx > 0 ? desired.slice(0, dotIdx) : desired;
  const ext = dotIdx > 0 ? desired.slice(dotIdx) : '';
  let n = 2;
  while (used.has(`${stem}_${n}${ext}`)) {
    n++;
  }
  const unique = `${stem}_${n}${ext}`;
  used.add(unique);
  return unique;
}

export function BatchInputList({
  files,
  onRemove,
  onClearAll,
}: {
  files: LoadedFile[];
  onRemove: (index: number) => void;
  onClearAll: () => void;
}) {
  if (files.length <= 1) return null;
  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border-default bg-surface-subtle p-3">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-accent">
          Batch Queue: {files.length} files ({formatBytes(totalBytes)})
        </span>
        <button
          type="button"
          onClick={onClearAll}
          className="font-medium text-text-muted hover:text-status-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded px-1"
        >
          Clear all
        </button>
      </div>
      <ul className="max-h-48 overflow-auto flex flex-col gap-1.5 font-mono text-xs">
        {files.map((f, idx) => (
          <li
            key={`${f.name}-${idx}`}
            className="flex items-center justify-between gap-2 rounded-lg border border-border-default bg-surface-card px-2.5 py-1.5"
          >
            <span className="truncate text-text-primary">
              {idx + 1}. {f.name}{' '}
              <span className="text-text-muted">({formatBytes(f.size)})</span>
            </span>
            <button
              type="button"
              onClick={() => onRemove(idx)}
              aria-label={`Remove ${f.name}`}
              className="shrink-0 text-text-muted hover:text-status-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded p-0.5"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function BatchOutputList({ items }: { items: BatchOutputEntry[] }) {
  if (items.length === 0) return null;
  return (
    <ul className="max-h-72 overflow-auto flex flex-col gap-1.5 font-mono text-xs tabular-nums">
      {items.map((item, idx) => {
        const deltaPct =
          item.beforeBytes > 0
            ? Math.round(((item.bytes.byteLength - item.beforeBytes) / item.beforeBytes) * 100)
            : 0;
        return (
          <li
            key={`${item.filename}-${idx}`}
            className="flex items-center justify-between gap-2 rounded-xl border border-border-default bg-surface-subtle px-3 py-2"
          >
            <div className="min-w-0">
              <p className="truncate font-medium text-text-primary">{item.filename}</p>
              <p className="text-[11px] text-text-muted">
                {formatBytes(item.beforeBytes)} → {formatBytes(item.bytes.byteLength)}
                {item.beforeBytes > 0 && ` (${deltaPct > 0 ? '+' : ''}${deltaPct}%)`}
                {item.note ? ` · ${item.note}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void saveFile(item.bytes, item.filename, item.mimeType)}
              aria-label={`Download ${item.filename}`}
              className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg border border-border-default bg-surface-card px-2.5 text-xs font-medium text-text-primary hover:border-accent"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Save
            </button>
          </li>
        );
      })}
    </ul>
  );
}
