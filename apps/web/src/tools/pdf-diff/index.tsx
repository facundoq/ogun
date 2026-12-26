import { ArrowLeftRight, Check, Copy } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActionBar,
  ErrorBanner,
  FileDropzone,
  OgunLoader,
  OptionGroup,
  ProgressOverlay,
  ResultStatBar,
  SliderField,
  ToolShell,
  type LoadedFile,
} from '../../components/ui';
import { engines, type DiffResult, type ToolProgress } from '../../engines';
import { copyText, useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';
import {
  buildHighlightedDiffFilename,
  generateHighlightedDiffResult,
  loadPdfDocument,
  type HighlightedDiffResult,
  type LoadedPdfHandle,
  type PageChangeStatus,
} from './pdfDiffEngine';

const TOOL = getToolById('pdf-diff');
const TOLERANCE_DEBOUNCE_MS = 350;

interface DiffOutputState extends HighlightedDiffResult {
  filename: string;
  textDiff: DiffResult | null;
  durationMs: number;
}

function pageStatusLabel(status: PageChangeStatus, changePercent: number): string {
  switch (status) {
    case 'added':
      return 'Added';
    case 'removed':
      return 'Removed';
    case 'changed':
      return `Changed (${changePercent}%)`;
    default:
      return 'Identical';
  }
}

function pageStatusClasses(status: PageChangeStatus): string {
  switch (status) {
    case 'added':
      return 'border-green-600/50 bg-green-500/15 text-green-700 dark:text-green-400';
    case 'removed':
      return 'border-red-600/50 bg-red-500/15 text-red-700 dark:text-red-400';
    case 'changed':
      return 'border-amber-600/50 bg-amber-500/15 text-amber-700 dark:text-amber-400';
    default:
      return 'border-border-default bg-surface-subtle text-text-secondary';
  }
}

export default function PdfDiffTool() {
  const [prevFile, setPrevFile] = useState<LoadedFile | null>(null);
  const [refFile, setRefFile] = useState<LoadedFile | null>(null);
  const [tolerance, setTolerance] = useState(24);

  const [generating, setGenerating] = useState(false);
  const [progress, setProgress] = useState<ToolProgress | null>(null);
  const [diffOutput, setDiffOutput] = useState<DiffOutputState | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [copied, setCopied] = useState(false);

  const lastFilesRef = useRef<{ prev: LoadedFile | null; ref: LoadedFile | null }>({
    prev: null,
    ref: null,
  });
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const bothLoaded = Boolean(prevFile && refFile);

  useToolHandoff('pdf-diff', {
    onFiles: (files) => {
      if (files.length >= 2) {
        setPrevFile(files[0]);
        setRefFile(files[1]);
      } else if (files[0]) {
        if (!prevFile) {
          setPrevFile(files[0]);
        } else {
          setRefFile(files[0]);
        }
      }
    },
  });

  useEffect(() => {
    setCopied(false);
  }, [diffOutput]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const filesChanged =
      lastFilesRef.current.prev !== prevFile || lastFilesRef.current.ref !== refFile;
    lastFilesRef.current = { prev: prevFile, ref: refFile };

    if (!prevFile || !refFile) {
      setDiffOutput(null);
      setGenerating(false);
      setProgress(null);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | null = null;

    const run = async () => {
      let prevHandle: LoadedPdfHandle | null = null;
      let refHandle: LoadedPdfHandle | null = null;
      const start = performance.now();

      setGenerating(true);
      setError(null);
      setDiffOutput(null);
      setProgress({ current: 0, total: 1, stage: 'Loading PDFs locally...' });

      try {
        const [prevRes, refRes] = await Promise.allSettled([
          loadPdfDocument(prevFile.bytes),
          loadPdfDocument(refFile.bytes),
        ]);
        if (prevRes.status === 'fulfilled') prevHandle = prevRes.value;
        if (refRes.status === 'fulfilled') refHandle = refRes.value;
        if (prevRes.status === 'rejected') throw prevRes.reason;
        if (refRes.status === 'rejected') throw refRes.reason;
        if (cancelled || controller.signal.aborted || !prevHandle || !refHandle) return;

        const report = await generateHighlightedDiffResult({
          prevHandle,
          refHandle,
          tolerance,
          signal: controller.signal,
          onProgress: (p) => {
            if (!cancelled) setProgress(p);
          },
          encodeImagesToPdf: async (imgs) => {
            const out = await engines.pdf.imagesToPdf(imgs, true);
            return out.bytes;
          },
        });
        if (cancelled || controller.signal.aborted) return;

        let textDiff: DiffResult | null = null;
        if (report.prevFullText || report.refFullText) {
          textDiff = await engines.text.diffTexts(report.prevFullText, report.refFullText, false);
          if (cancelled || controller.signal.aborted) return;
        }

        setDiffOutput({
          ...report,
          filename: buildHighlightedDiffFilename(refFile.name),
          textDiff,
          durationMs: performance.now() - start,
        });
      } catch (err) {
        if (!cancelled && !controller.signal.aborted) {
          setError(err);
        }
      } finally {
        await Promise.allSettled([prevHandle?.destroy(), refHandle?.destroy()]);
        if (!cancelled) {
          setGenerating(false);
          setProgress(null);
        }
      }
    };

    if (filesChanged) {
      void run();
    } else {
      timer = setTimeout(() => {
        void run();
      }, TOLERANCE_DEBOUNCE_MS);
    }

    return () => {
      cancelled = true;
      controller.abort();
      if (timer !== null) {
        clearTimeout(timer);
      }
    };
  }, [prevFile, refFile, tolerance]);

  const handleSwap = useCallback(() => {
    setPrevFile(refFile);
    setRefFile(prevFile);
    setError(null);
  }, [prevFile, refFile]);

  const handleCopyTextDiff = async () => {
    const unified = diffOutput?.textDiff?.unified;
    if (!unified) return;
    const ok = await copyText(unified);
    if (ok) {
      setCopied(true);
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 1800);
    }
  };

  const inputPanel = (
    <OptionGroup
      title="Compare Two PDF Documents"
      description="Load a Previous PDF and a Reference PDF to directly generate a highlighted diff PDF showing added and modified areas, plus an extracted text diff summary."
    >
      <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <FileDropzone
          accept="application/pdf,.pdf"
          label="Previous PDF (Before)"
          file={prevFile}
          onFile={(f) => {
            setPrevFile(f);
            setError(null);
          }}
          onClear={() => {
            setPrevFile(null);
            setError(null);
          }}
        />

        <div className="flex items-center justify-center md:pt-7">
          <button
            type="button"
            onClick={handleSwap}
            disabled={!prevFile && !refFile}
            aria-label="Swap Previous and Reference PDFs"
            title="Swap Previous and Reference PDFs"
            className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-border-default bg-surface-card px-3 text-xs font-medium text-text-primary transition-colors hover:border-border-strong hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <FileDropzone
          accept="application/pdf,.pdf"
          label="Reference PDF (After / Current)"
          file={refFile}
          onFile={(f) => {
            setRefFile(f);
            setError(null);
          }}
          onClear={() => {
            setRefFile(null);
            setError(null);
          }}
        />
      </div>

      <div className="mt-2 space-y-4 border-t border-border-default pt-4">
        <SliderField
          label="Diff Sensitivity (tolerance)"
          value={tolerance}
          min={5}
          max={80}
          defaultValue={24}
          onChange={setTolerance}
        />

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-3 w-3 rounded-xs border border-green-600/80 bg-green-500/30"
              aria-hidden="true"
            />
            Added in Reference
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-3 w-3 rounded-xs border border-amber-600/80 bg-amber-500/30"
              aria-hidden="true"
            />
            Modified
          </span>
        </div>
      </div>
    </OptionGroup>
  );

  const outputPanel = (
    <>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      <ProgressOverlay visible={generating} progress={progress} />

      {bothLoaded && generating && !diffOutput && (
        <div className="flex min-h-40 items-center justify-center rounded-2xl border border-border-default bg-surface-card p-6">
          <OgunLoader
            size="md"
            label={progress?.stage ?? 'Generating highlighted diff PDF...'}
          />
        </div>
      )}

      {bothLoaded && diffOutput && (
        <>
          <OptionGroup title="Highlighted Diff PDF Ready">
            <ResultStatBar
              beforeBytes={refFile?.size}
              afterBytes={diffOutput.pdfBytes.byteLength}
              durationMs={diffOutput.durationMs}
              items={[
                { label: 'File', value: diffOutput.filename, tone: 'success' },
                {
                  label: 'Changed Pages',
                  value: `${diffOutput.changedPages} / ${diffOutput.totalComparedPages}`,
                  tone: diffOutput.changedPages > 0 ? 'warning' : 'success',
                },
                { label: 'Output Pages', value: String(diffOutput.pageCount) },
                ...(diffOutput.textDiff
                  ? [
                      {
                        label: 'Text Added',
                        value: `+${diffOutput.textDiff.insertions}`,
                        tone: 'success' as const,
                      },
                      {
                        label: 'Text Removed',
                        value: `-${diffOutput.textDiff.deletions}`,
                        tone: 'danger' as const,
                      },
                    ]
                  : []),
              ]}
            />

            {diffOutput.pages.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {diffOutput.pages.map((p) => (
                  <span
                    key={p.page}
                    className={`inline-flex items-center rounded-lg border px-2.5 py-1 font-mono text-xs tabular-nums ${pageStatusClasses(p.status)}`}
                  >
                    P{p.page} · {pageStatusLabel(p.status, p.changePercent)}
                  </span>
                ))}
              </div>
            )}

            <ActionBar
              sourceToolId="pdf-diff"
              outputDataType="pdf"
              binary={{
                bytes: diffOutput.pdfBytes,
                filename: diffOutput.filename,
                mimeType: 'application/pdf',
              }}
            />
          </OptionGroup>

          <section
            data-testid="pdf-diff-text-summary"
            className="overflow-hidden rounded-2xl border border-border-default bg-surface-card"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-default px-4 py-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                Extracted Text Diff
              </h2>
              {diffOutput.textDiff && diffOutput.textDiff.unified && (
                <button
                  type="button"
                  onClick={() => void handleCopyTextDiff()}
                  className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-border-default bg-surface-subtle px-3 text-xs font-medium text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-status-success" aria-hidden="true" />
                      <span className="text-status-success">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {!diffOutput.prevFullText && !diffOutput.refFullText ? (
              <p className="px-4 py-4 text-xs text-text-muted">
                No selectable text detected in either PDF (they may be scanned or image-only). Visual changes are still highlighted in the generated PDF above.
              </p>
            ) : diffOutput.textDiff &&
              diffOutput.textDiff.insertions === 0 &&
              diffOutput.textDiff.deletions === 0 ? (
              <p className="px-4 py-4 text-xs text-text-muted">
                Extracted text is identical between both PDFs.
              </p>
            ) : (
              <div className="max-h-96 overflow-auto font-mono text-xs tabular-nums">
                {diffOutput.textDiff?.lines.map((line, i) => (
                  <div
                    key={i}
                    className={`flex gap-3 border-b border-border-default/40 px-3 py-1 ${
                      line.tag === 'insert'
                        ? 'bg-status-success/10 text-status-success'
                        : line.tag === 'delete'
                          ? 'bg-status-danger/10 text-status-danger'
                          : 'text-text-primary'
                    }`}
                  >
                    <span className="w-8 shrink-0 text-right text-text-muted">
                      {line.leftLine ?? ''}
                    </span>
                    <span className="w-8 shrink-0 text-right text-text-muted">
                      {line.rightLine ?? ''}
                    </span>
                    <span className="w-3 shrink-0 font-bold">
                      {line.tag === 'insert' ? '+' : line.tag === 'delete' ? '-' : ' '}
                    </span>
                    <span className="whitespace-pre-wrap break-all">{line.text}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </>
  );

  return (
    <ToolShell
      tool={TOOL}
      layout="stacked"
      inputPanel={inputPanel}
      outputPanel={outputPanel}
    />
  );
}
