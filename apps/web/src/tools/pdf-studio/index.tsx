import { Download, FileText, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  ActionBar,
  BatchInputList,
  BatchOutputList,
  deduplicateFilename,
  ErrorBanner,
  FileDropzone,
  OpenWithToolMenu,
  OptionGroup,
  ProgressOverlay,
  ResultStatBar,
  SegmentedControl,
  ToggleField,
  ToolShell,
  type BatchOutputEntry,
  type LoadedFile,
} from '../../components/ui';
import { engines, type BinaryResult, type PdfInfo, type ToolProgress } from '../../engines';
import { normalizeImageInput } from '../../engines/imageCodecs';
import { formatBytes, inferMimeFromFilename, saveFile, useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';

type PdfOp =
  | 'merge'
  | 'split'
  | 'rotate'
  | 'compress'
  | 'stamp'
  | 'extract'
  | 'fromImages'
  | 'unlock';

const PRIMARY_LABELS: Record<PdfOp, string> = {
  merge: 'Merge PDFs',
  split: 'Extract Pages',
  rotate: 'Rotate PDF',
  compress: 'Compress PDF',
  stamp: 'Apply Watermark & Numbers',
  extract: 'Extract Embedded Images',
  fromImages: 'Create PDF from Images',
  unlock: 'Unlock PDF',
};

export function isCannotCompressPdf(beforeBytes: number, afterBytes: number): boolean {
  if (beforeBytes <= 0) return false;
  return (beforeBytes - afterBytes) * 100 < beforeBytes;
}

export function buildMergedPdfFilename(
  firstFileName: string | undefined,
  fileCount: number,
  now: Date = new Date(),
): string {
  const stem = (firstFileName ?? '')
    .replace(/\.pdf$/i, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const prefix = stem.slice(0, 10).replace(/_+$/, '') || 'merged';
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${prefix}_${yyyy}-${mm}-${dd}_${fileCount}.pdf`;
}

function sanitizeFilenameStem(name: string | undefined, fallback: string): string {
  const leaf = (name ?? '').replace(/^.*[\\/]/, '');
  const withoutExt = leaf.replace(/\.[^./\\]+$/, '');
  const cleaned = Array.from(withoutExt, (ch) => {
    const code = ch.charCodeAt(0);
    if (code < 0x20 || '<>:"/\\|?*'.includes(ch)) return '_';
    return ch;
  })
    .join('')
    .trim()
    .replace(/^\.+|\.+$/g, '');
  return cleaned || fallback;
}

export function buildPdfOutputFilename(
  op: PdfOp,
  firstFileName: string | undefined,
  fileCount: number,
  rangeSpecs: string[],
  suggestedExt = 'pdf',
  now: Date = new Date(),
): string {
  if (op === 'merge') {
    return buildMergedPdfFilename(firstFileName, fileCount, now);
  }
  const stem = sanitizeFilenameStem(firstFileName, `ogun-${op}`);
  switch (op) {
    case 'split': {
      const cleanRanges = rangeSpecs
        .map((r) =>
          r
            .trim()
            .replace(/\s+/g, '')
            .replace(/[^0-9,-]+/g, '_')
            .replace(/,/g, '_'),
        )
        .filter(Boolean)
        .join('_');
      return `${stem}_p${cleanRanges || 'pages'}.pdf`;
    }
    case 'rotate':
      return `${stem}_rotated.pdf`;
    case 'compress':
      return `${stem}_compressed.pdf`;
    case 'stamp':
      return `${stem}_watermarked.pdf`;
    case 'unlock':
      return `${stem}_unlocked.pdf`;
    case 'extract':
      return `${stem}.${suggestedExt || 'zip'}`;
    case 'fromImages':
      return `${stem}.pdf`;
  }
}

function suggestNextRange(ranges: string[], totalPages?: number): string {
  const last = ranges[ranges.length - 1] ?? '';
  const nums = last.match(/\d+/g)?.map(Number) ?? [];
  const highest = nums.length > 0 ? Math.max(...nums) : 0;
  if (totalPages && highest > 0 && highest < totalPages) {
    const nextStart = highest + 1;
    return nextStart === totalPages ? String(nextStart) : `${nextStart}-${totalPages}`;
  }
  return totalPages ? `1-${totalPages}` : '';
}

export interface ExtractedPdfImage {
  filename: string;
  mimeType: string;
  bytes: Uint8Array;
}

function UploadedImageThumb({ file, alt }: { file: LoadedFile; alt?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (typeof URL.createObjectURL !== 'function') {
      setUrl(null);
      return;
    }
    const copy = new Uint8Array(file.bytes.byteLength);
    copy.set(file.bytes);
    const next = URL.createObjectURL(
      new Blob([copy.buffer], { type: file.type.startsWith('image/') ? file.type : 'image/png' }),
    );
    setUrl(next);
    return () => {
      if (typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(next);
      }
    };
  }, [file]);
  if (!url) return null;
  return (
    <img
      src={url}
      alt={alt ?? `Uploaded image preview: ${file.name}`}
      className="h-10 w-10 shrink-0 rounded-lg border border-border-default bg-surface-card object-contain"
    />
  );
}

export function ExtractedImagesList({ items }: { items: ExtractedPdfImage[] }) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-text-muted">
          Individual Images ({items.length})
        </span>
      </div>
      <ul className="max-h-72 overflow-auto flex flex-col gap-1.5 font-mono text-xs tabular-nums">
        {items.map((item, idx) => (
          <li
            key={`${item.filename}-${idx}`}
            className="flex items-center justify-between gap-2 rounded-xl border border-border-default bg-surface-subtle px-3 py-2"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <UploadedImageThumb
                file={{
                  name: item.filename,
                  size: item.bytes.byteLength,
                  type: item.mimeType,
                  bytes: item.bytes,
                }}
                alt={`Extracted image preview: ${item.filename}`}
              />
              <div className="min-w-0">
                <p className="truncate font-medium text-text-primary">{item.filename}</p>
                <p className="text-[11px] text-text-muted">
                  {formatBytes(item.bytes.byteLength)}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => void saveFile(item.bytes, item.filename, item.mimeType)}
                aria-label={`Download ${item.filename}`}
                className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg border border-border-default bg-surface-card px-2.5 text-xs font-medium text-text-primary hover:border-accent"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Download
              </button>
              <OpenWithToolMenu
                binary={item}
                sourceToolId="pdf-images"
                dataType="image"
                compact
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PdfOperationTool({ op, toolId }: { op: PdfOp; toolId: string }) {
  const tool = getToolById(toolId);
  const isMultiFile = op === 'merge' || op === 'fromImages';
  const supportsBatchZip = op === 'rotate' || op === 'compress' || op === 'stamp';
  const allowMultiple = isMultiFile || supportsBatchZip;

  const [files, setFiles] = useState<LoadedFile[]>([]);
  const [info, setInfo] = useState<PdfInfo | null>(null);

  const [ranges, setRanges] = useState<string[]>(['1']);
  const [degrees, setDegrees] = useState<number>(90);
  const [watermark, setWatermark] = useState('CONFIDENTIAL');
  const [pageNumbers, setPageNumbers] = useState(true);
  const [fitPage, setFitPage] = useState(false);
  const [password, setPassword] = useState('');

  const [result, setResult] = useState<BinaryResult | null>(null);
  const [batchItems, setBatchItems] = useState<BatchOutputEntry[]>([]);
  const [extractedImages, setExtractedImages] = useState<ExtractedPdfImage[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ToolProgress | null>(null);
  const [durationMs, setDurationMs] = useState<number | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);

  const clearSingleFile = () => {
    setFiles([]);
    setInfo(null);
    setResult(null);
    setBatchItems([]);
    setExtractedImages([]);
    setError(null);
  };

  const addFiles = async (incoming: LoadedFile[]) => {
    if (incoming.length === 0) return;
    setError(null);
    setResult(null);
    setBatchItems([]);
    setExtractedImages([]);
    if (isMultiFile) {
      setFiles((prev) => [...prev, ...incoming]);
      return;
    }
    if (supportsBatchZip && incoming.length > 1) {
      setFiles(incoming);
      setInfo(null);
      return;
    }
    const f = incoming[0];
    setFiles([f]);
    setInfo(null);
    try {
      const inspected = await engines.pdf.inspect(f.bytes);
      setInfo(inspected);
    } catch (err) {
      setError(err);
    }
  };

  useToolHandoff(toolId, {
    onFiles: (incoming) => {
      if (incoming.length > 0) void addFiles(incoming);
    },
  });

  const activeRanges = ranges.map((r) => r.trim()).filter(Boolean);
  const isBatchMode = supportsBatchZip && files.length > 1;

  const handleRun = async () => {
    if (files.length === 0) return;
    setBusy(true);
    setError(null);
    setResult(null);
    setBatchItems([]);
    setExtractedImages([]);
    const start = performance.now();
    try {
      if (isBatchMode) {
        const usedNames = new Set<string>();
        const outputs: BatchOutputEntry[] = [];
        for (let i = 0; i < files.length; i++) {
          const f = files[i];
          setProgress({
            current: i + 1,
            total: files.length,
            stage: `Processing ${i + 1}/${files.length}: ${f.name}`,
          });
          let itemOut: BinaryResult;
          if (op === 'rotate') {
            itemOut = await engines.pdf.rotate(f.bytes, degrees);
          } else if (op === 'compress') {
            itemOut = await engines.pdf.compress(f.bytes);
          } else {
            itemOut = await engines.pdf.stamp(f.bytes, watermark.trim() || undefined, pageNumbers);
          }
          const desired = buildPdfOutputFilename(op, f.name, 1, activeRanges, itemOut.suggestedExt || 'pdf');
          const filename = deduplicateFilename(desired, usedNames);
          outputs.push({
            filename,
            mimeType: itemOut.mimeType,
            beforeBytes: f.size,
            bytes: itemOut.bytes,
          });
        }
        setProgress({ current: files.length, total: files.length, stage: 'Packing ZIP archive...' });
        const zip = await engines.archive.create(
          outputs.map((o) => ({ name: o.filename, bytes: o.bytes })),
          'zip',
        );
        setBatchItems(outputs);
        setResult(zip);
        setDurationMs(performance.now() - start);
        return;
      }

      let out: BinaryResult;
      switch (op) {
        case 'merge':
          out = await engines.pdf.merge(files.map((f) => f.bytes));
          break;
        case 'split': {
          if (activeRanges.length === 0) {
            throw new Error('Enter at least one page range (e.g. 1-3 or 1-3,5).');
          }
          if (activeRanges.length === 1) {
            out = await engines.pdf.split(files[0].bytes, activeRanges[0]);
          } else {
            const parts: Uint8Array[] = [];
            for (const spec of activeRanges) {
              const part = await engines.pdf.split(files[0].bytes, spec);
              parts.push(part.bytes);
            }
            out = await engines.pdf.merge(parts);
          }
          break;
        }
        case 'rotate':
          out = await engines.pdf.rotate(files[0].bytes, degrees);
          break;
        case 'compress':
          out = await engines.pdf.compress(files[0].bytes);
          break;
        case 'stamp':
          out = await engines.pdf.stamp(
            files[0].bytes,
            watermark.trim() || undefined,
            pageNumbers,
          );
          break;
        case 'extract': {
          out = await engines.pdf.extractImages(files[0].bytes, files[0].name);
          const count = Number(out.stats.extractedImages ?? 0);
          if (count > 0 && out.bytes.byteLength > 0) {
            const report = await engines.archive.inspect(out.bytes, 'images.zip');
            const extractedList: ExtractedPdfImage[] = [];
            for (const entry of report.entries) {
              if (entry.isDir) continue;
              const entryResult = await engines.archive.extract(out.bytes, entry.path, 'images.zip');
              const filename = entry.path.split('/').pop() || entry.path;
              extractedList.push({
                filename,
                mimeType: inferMimeFromFilename(filename, entryResult.mimeType || 'image/jpeg'),
                bytes: entryResult.bytes,
              });
            }
            setExtractedImages(extractedList);
          }
          break;
        }
        case 'fromImages': {
          const normalizedImages = await Promise.all(
            files.map(async (f) => (await normalizeImageInput(f.bytes, f.name, f.type)).bytes),
          );
          out = await engines.pdf.imagesToPdf(normalizedImages, fitPage);
          break;
        }
        case 'unlock':
          out = await engines.pdf.unlock(files[0].bytes, password);
          break;
      }
      setResult(out);
      setDurationMs(performance.now() - start);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const beforeBytes = files.reduce((s, f) => s + f.size, 0);
  const cannotCompress =
    !isBatchMode &&
    op === 'compress' &&
    result !== null &&
    isCannotCompressPdf(beforeBytes, result.bytes.byteLength);
  const noImagesExtracted =
    !isBatchMode &&
    op === 'extract' &&
    result !== null &&
    Number(result.stats.extractedImages ?? 0) === 0;

  const outName = isBatchMode
    ? `ogun-pdf-${op}-batch.zip`
    : buildPdfOutputFilename(
        op,
        files[0]?.name,
        files.length,
        activeRanges,
        result?.suggestedExt ?? (op === 'extract' ? 'zip' : 'pdf'),
      );

  const actions = (
    <ActionBar
      verticalOnDesktop
      primaryLabel={
        isBatchMode ? `${PRIMARY_LABELS[op]} (${files.length} PDFs → ZIP)` : PRIMARY_LABELS[op]
      }
      primaryIcon={<FileText className="h-4 w-4" />}
      onPrimary={() => void handleRun()}
      primaryDisabled={files.length === 0 || (op === 'split' && activeRanges.length === 0)}
      primaryBusy={busy}
    />
  );

  const inputPanel = (
    <>
      <OptionGroup title={op === 'fromImages' ? 'Source Images' : 'Source PDF'}>
        <FileDropzone
          accept={op === 'fromImages' ? 'image/*,.avif,.heic,.heif,.jxl' : 'application/pdf,.pdf'}
          multiple={allowMultiple}
          label={
            op === 'merge'
              ? 'Add PDF files to merge (drop one or multiple)'
              : op === 'fromImages'
                ? 'Add images (PNG, JPG, WebP, AVIF, HEIC, JXL) to bundle into PDF'
                : supportsBatchZip
                  ? 'Drop one or multiple PDF documents (batch ZIP for 2+)'
                  : 'Drop a PDF document or browse'
          }
          file={isMultiFile || isBatchMode ? null : (files[0] ?? null)}
          onFile={(f) => void addFiles([f])}
          onFiles={(list) => void addFiles(list)}
          onClear={isMultiFile ? undefined : clearSingleFile}
        />

        {supportsBatchZip && (
          <BatchInputList
            files={files}
            onRemove={(idx) => {
              const next = files.filter((_, i) => i !== idx);
              setFiles(next);
              setResult(null);
              setBatchItems([]);
              if (next.length === 1) {
                void engines.pdf.inspect(next[0].bytes).then(setInfo).catch(() => {});
              } else {
                setInfo(null);
              }
            }}
            onClearAll={clearSingleFile}
          />
        )}

        {!isMultiFile && !isBatchMode && info && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-default bg-surface-subtle px-3.5 py-2 font-mono text-xs tabular-nums">
            <span className="font-semibold text-accent">
              {info.pageCount} {info.pageCount === 1 ? 'page' : 'pages'}
            </span>
            <span className="text-text-muted">
              PDF {info.version}
              {info.encrypted ? ' · Encrypted' : ''}
            </span>
          </div>
        )}

        {isMultiFile && files.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {files.map((f, idx) => (
              <li
                key={`${f.name}-${idx}`}
                className="flex items-center justify-between rounded-xl border border-border-default bg-surface-subtle px-3 py-2 text-xs font-mono"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  {op === 'fromImages' && <UploadedImageThumb file={f} />}
                  <span className="truncate">
                    {idx + 1}. {f.name} ({formatBytes(f.size)})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                  aria-label="Remove file"
                  className="ml-2 text-text-muted hover:text-status-danger"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </OptionGroup>

      {['split', 'rotate', 'stamp', 'fromImages', 'unlock'].includes(op) && (
        <OptionGroup
          title={op === 'split' ? 'Page Ranges' : 'Options'}
          description={
            op === 'split'
              ? info
                ? `Valid pages: 1–${info.pageCount}. Multiple ranges are combined in order into a single PDF.`
                : 'Add one or more page ranges (e.g. 1-3, 5). Multiple ranges are combined in order into a single PDF.'
              : undefined
          }
        >
          {op === 'split' && (
            <div className="flex flex-col gap-2.5">
              {ranges.map((spec, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className="w-16 shrink-0 font-mono text-xs text-text-muted">
                    Range {idx + 1}
                  </span>
                  <input
                    type="text"
                    aria-label={`Page range ${idx + 1}`}
                    value={spec}
                    onChange={(e) =>
                      setRanges((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                    }
                    placeholder={info ? `e.g. 1-${info.pageCount}` : 'e.g. 1-3,5'}
                    className="min-h-11 min-w-0 flex-1 rounded-xl border border-border-default bg-surface-subtle px-3.5 font-mono text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
                  />
                  {ranges.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setRanges((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label={`Remove range ${idx + 1}`}
                      className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl border border-border-default bg-surface-card text-text-muted hover:border-border-strong hover:text-status-danger"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}

              <button
                type="button"
                onClick={() =>
                  setRanges((prev) => [...prev, suggestNextRange(prev, info?.pageCount)])
                }
                className="inline-flex min-h-10 items-center justify-center gap-1.5 self-start rounded-xl border border-border-default bg-surface-subtle px-3.5 text-xs font-semibold text-text-primary hover:border-accent"
              >
                <Plus className="h-3.5 w-3.5 text-accent" />
                Add Range
              </button>
            </div>
          )}

          {op === 'rotate' && (
            <SegmentedControl
              label="Rotation Angle"
              options={[
                { value: '90', label: '90°' },
                { value: '180', label: '180°' },
                { value: '270', label: '270°' },
              ]}
              value={String(degrees)}
              onChange={(v) => setDegrees(Number(v))}
            />
          )}
          {op === 'stamp' && (
            <>
              <input
                type="text"
                aria-label="Watermark text"
                value={watermark}
                onChange={(e) => setWatermark(e.target.value)}
                placeholder="Watermark text (optional)"
                className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3.5 font-mono text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
              <ToggleField
                label="Stamp footer page numbers (Page X / N)"
                checked={pageNumbers}
                onChange={setPageNumbers}
              />
            </>
          )}
          {op === 'fromImages' && (
            <ToggleField
              label="Fit page to image size (off = A4 portrait)"
              checked={fitPage}
              onChange={setFitPage}
            />
          )}
          {op === 'unlock' && (
            <input
              type="password"
              aria-label="PDF password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="PDF password..."
              className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3.5 font-mono text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
          )}
        </OptionGroup>
      )}
    </>
  );

  const outputPanel = (
    <>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      <ProgressOverlay visible={progress !== null} progress={progress} />
      {result && isBatchMode && batchItems.length > 0 ? (
        <OptionGroup title={`Batch PDF Output Ready (${batchItems.length} PDFs)`}>
          <ResultStatBar
            beforeBytes={beforeBytes}
            afterBytes={batchItems.reduce((s, i) => s + i.bytes.byteLength, 0)}
            durationMs={durationMs}
            items={[
              { label: 'Files', value: `${batchItems.length} PDFs`, tone: 'success' },
              { label: 'Archive', value: outName },
            ]}
          />
          <BatchOutputList items={batchItems} />
          <ActionBar
            binary={{ bytes: result.bytes, filename: outName, mimeType: result.mimeType }}
          />
        </OptionGroup>
      ) : result && noImagesExtracted ? (
        <OptionGroup title="No Images Found">
          <ResultStatBar
            durationMs={durationMs}
            items={[
              { label: 'Images', value: '0', tone: 'warning' },
              { label: 'Status', value: 'No ZIP generated' },
            ]}
          />
          <p className="text-sm text-text-muted">
            No embedded images were found in this PDF, so no ZIP archive was generated.
          </p>
        </OptionGroup>
      ) : result && cannotCompress ? (
        <OptionGroup title="Cannot compress">
          <ResultStatBar
            beforeBytes={beforeBytes}
            afterBytes={result.bytes.byteLength}
            durationMs={durationMs}
            items={[{ label: 'Status', value: 'Cannot compress', tone: 'warning' }]}
          />
          <p className="text-sm text-text-muted">
            {result.bytes.byteLength >= beforeBytes
              ? 'Cannot compress: the resulting PDF is not smaller than the original file. Your original PDF is already as compact as possible.'
              : `Cannot compress: size reduction is under 1% (${(((beforeBytes - result.bytes.byteLength) / beforeBytes) * 100).toFixed(2)}%). Your original PDF is already well compressed.`}
          </p>
        </OptionGroup>
      ) : result ? (
        <OptionGroup title="PDF Output Ready">
          <ResultStatBar
            beforeBytes={beforeBytes}
            afterBytes={result.bytes.byteLength}
            durationMs={durationMs}
            items={[
              { label: 'File', value: outName, tone: 'success' },
              ...(result.stats.pageCount
                ? [{ label: 'Pages', value: String(result.stats.pageCount) }]
                : []),
              ...(result.stats.extractedImages !== undefined
                ? [{ label: 'Images', value: String(result.stats.extractedImages) }]
                : []),
            ]}
          />
          <ActionBar
            binary={{ bytes: result.bytes, filename: outName, mimeType: result.mimeType }}
          />
          {op === 'extract' && extractedImages.length > 0 && (
            <ExtractedImagesList items={extractedImages} />
          )}
        </OptionGroup>
      ) : null}
    </>
  );

  return (
    <ToolShell
      tool={tool}
      cliCommand={tool.cliTemplate({ range: activeRanges.join(',') || '1', degrees })}
      inputPanel={inputPanel}
      outputPanel={outputPanel}
      actionBar={actions}
    />
  );
}

export function PdfMergeTool() {
  return <PdfOperationTool op="merge" toolId="pdf-merge" />;
}

export function PdfSplitTool() {
  return <PdfOperationTool op="split" toolId="pdf-split" />;
}

export function PdfRotateTool() {
  return <PdfOperationTool op="rotate" toolId="pdf-rotate" />;
}

export function PdfCompressTool() {
  return <PdfOperationTool op="compress" toolId="pdf-compress" />;
}

export function PdfStampTool() {
  return <PdfOperationTool op="stamp" toolId="pdf-stamp" />;
}

export function PdfImagesTool() {
  return <PdfOperationTool op="extract" toolId="pdf-images" />;
}

export function PdfFromImagesTool() {
  return <PdfOperationTool op="fromImages" toolId="pdf-from-images" />;
}

export function PdfUnlockTool() {
  return <PdfOperationTool op="unlock" toolId="pdf-unlock" />;
}

export default PdfMergeTool;
