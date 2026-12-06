import { FileText, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  ActionBar,
  ErrorBanner,
  FileDropzone,
  OptionGroup,
  ResultStatBar,
  SegmentedControl,
  ToggleField,
  ToolShell,
  type LoadedFile,
} from '../../components/ui';
import { engines, type BinaryResult, type PdfInfo } from '../../engines';
import { formatBytes } from '../../platform';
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

const EMPTY_HINTS: Record<PdfOp, string> = {
  merge: 'Add two or more PDF files on the left to combine them locally.',
  split: 'Drop a PDF document and enter the page ranges (e.g. 1-3,5) to extract.',
  rotate: 'Drop a PDF document and choose a rotation angle (90°, 180°, or 270°).',
  compress: 'Drop a PDF document to compress its object streams locally.',
  stamp: 'Drop a PDF document to add a watermark and/or footer page numbers.',
  extract: 'Drop a PDF document to extract all embedded images as a ZIP archive.',
  fromImages: 'Add PNG or JPG images on the left to bundle them into a multi-page PDF.',
  unlock: 'Drop a password-protected PDF and enter its password to produce an unlocked copy.',
};

function PdfOperationTool({ op, toolId }: { op: PdfOp; toolId: string }) {
  const tool = getToolById(toolId);

  const [files, setFiles] = useState<LoadedFile[]>([]);
  const [info, setInfo] = useState<PdfInfo | null>(null);

  const [range, setRange] = useState('1');
  const [degrees, setDegrees] = useState<number>(90);
  const [watermark, setWatermark] = useState('CONFIDENTIAL');
  const [pageNumbers, setPageNumbers] = useState(true);
  const [fitPage, setFitPage] = useState(false);
  const [password, setPassword] = useState('');

  const [result, setResult] = useState<BinaryResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [durationMs, setDurationMs] = useState<number | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);

  const addFile = async (f: LoadedFile) => {
    setError(null);
    setResult(null);
    if (op === 'merge' || op === 'fromImages') {
      setFiles((prev) => [...prev, f]);
    } else {
      setFiles([f]);
      if (f.name.toLowerCase().endsWith('.pdf')) {
        try {
          setInfo(await engines.pdf.inspect(f.bytes));
        } catch (err) {
          setError(err);
        }
      }
    }
  };

  const handleRun = async () => {
    if (files.length === 0) return;
    setBusy(true);
    setError(null);
    const start = performance.now();
    try {
      let out: BinaryResult;
      switch (op) {
        case 'merge':
          out = await engines.pdf.merge(files.map((f) => f.bytes));
          break;
        case 'split':
          out = await engines.pdf.split(files[0].bytes, range);
          break;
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
        case 'extract':
          out = await engines.pdf.extractImages(files[0].bytes);
          break;
        case 'fromImages':
          out = await engines.pdf.imagesToPdf(
            files.map((f) => f.bytes),
            fitPage,
          );
          break;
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
    }
  };

  const outName = `ogun-${op}.${result?.suggestedExt ?? 'pdf'}`;

  const actions = (
    <ActionBar
      verticalOnDesktop
      primaryLabel={PRIMARY_LABELS[op]}
      primaryIcon={<FileText className="h-4 w-4" />}
      onPrimary={() => void handleRun()}
      primaryDisabled={files.length === 0}
      primaryBusy={busy}
      binary={result ? { bytes: result.bytes, filename: outName, mimeType: result.mimeType } : null}
    />
  );

  const inputPanel = (
    <>
      <OptionGroup title={op === 'fromImages' ? 'Source Images' : 'Source PDF'}>
        <FileDropzone
          accept={op === 'fromImages' ? 'image/*' : 'application/pdf,.pdf'}
          label={
            op === 'merge'
              ? 'Add PDF files to merge (drop one by one)'
              : op === 'fromImages'
                ? 'Add PNG / JPG images to bundle into PDF'
                : 'Drop a PDF document'
          }
          onFile={(f) => void addFile(f)}
        />
        {files.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {files.map((f, idx) => (
              <li
                key={`${f.name}-${idx}`}
                className="flex items-center justify-between rounded-xl border border-border-default bg-surface-subtle px-3 py-2 text-xs font-mono"
              >
                <span className="truncate">
                  {idx + 1}. {f.name} ({formatBytes(f.size)})
                </span>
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
        <OptionGroup title="Options">
          {op === 'split' && (
            <input
              type="text"
              value={range}
              onChange={(e) => setRange(e.target.value)}
              placeholder="Pages e.g. 1-3,5"
              className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3.5 font-mono text-sm text-text-primary"
            />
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
                value={watermark}
                onChange={(e) => setWatermark(e.target.value)}
                placeholder="Watermark text (optional)"
                className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3.5 font-mono text-sm text-text-primary"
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
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="PDF password..."
              className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3.5 font-mono text-sm text-text-primary"
            />
          )}
        </OptionGroup>
      )}
    </>
  );

  const outputPanel = (
    <>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      {info && (
        <ResultStatBar
          items={[
            { label: 'PDF Version', value: info.version },
            { label: 'Pages', value: String(info.pageCount) },
            { label: 'Encrypted', value: info.encrypted ? 'Yes' : 'No' },
          ]}
        />
      )}
      {result ? (
        <OptionGroup title="PDF Output Ready">
          <ResultStatBar
            beforeBytes={files.reduce((s, f) => s + f.size, 0)}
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
        </OptionGroup>
      ) : (
        <div className="flex min-h-56 flex-col items-center justify-center gap-2 rounded-2xl border border-border-default bg-surface-card p-8 text-center text-sm text-text-muted">
          <Plus className="h-6 w-6 text-accent" />
          <p>{EMPTY_HINTS[op]}</p>
        </div>
      )}
    </>
  );

  return (
    <ToolShell
      tool={tool}
      cliCommand={tool.cliTemplate({ range, degrees })}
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
