import {
  ArrowDown,
  ArrowUp,
  Copy,
  FilePlus2,
  FlipVertical2,
  Image as ImageIcon,
  RotateCw,
  ScanText,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActionBar,
  ErrorBanner,
  FileDropzone,
  OptionGroup,
  ProgressOverlay,
  ResultStatBar,
  SegmentedControl,
  TextWorkbench,
  ToolShell,
  type LoadedFile,
} from '../../components/ui';
import {
  engines,
  type BinaryResult,
  type PdfMetadataReport,
  type PdfPageOp,
} from '../../engines';
import { saveFile, useToolHandoff } from '../../platform';
import {
  buildTesseractWorkerOptions,
  HAS_BUNDLED_OFFLINE_ASSETS,
} from '../../platform/modelCache';
import type { ToolProgress } from '../../engines/types';
import { getToolById } from '../../registry/tools';
import { openPdfDocument } from '../pdf-viewer/pdfViewerEngine';

const TO_IMAGES_TOOL = getToolById('pdf-to-images');
const ORGANIZE_TOOL = getToolById('pdf-organize');
const TEXT_TOOL = getToolById('pdf-text');
const METADATA_TOOL = getToolById('pdf-metadata');
const LAYOUT_TOOL = getToolById('pdf-layout');

function parsePageSelection(spec: string, maxPages: number): number[] {
  const trimmed = spec.trim();
  if (!trimmed) return Array.from({ length: maxPages }, (_, i) => i + 1);
  const pages: number[] = [];
  const seen = new Set<number>();
  for (const part of trimmed.split(',')) {
    const token = part.trim();
    if (!token) continue;
    if (token.includes('-')) {
      const [aStr, bStr] = token.split('-');
      const a = Math.max(1, Number.parseInt(aStr, 10) || 1);
      const b = Math.min(maxPages, Number.parseInt(bStr, 10) || maxPages);
      for (let p = Math.min(a, b); p <= Math.max(a, b); p++) {
        if (p >= 1 && p <= maxPages && !seen.has(p)) {
          seen.add(p);
          pages.push(p);
        }
      }
    } else {
      const p = Number.parseInt(token, 10);
      if (p >= 1 && p <= maxPages && !seen.has(p)) {
        seen.add(p);
        pages.push(p);
      }
    }
  }
  return pages.length > 0 ? pages : Array.from({ length: maxPages }, (_, i) => i + 1);
}

export function PdfToImagesTool() {
  const { t } = useTranslation('tools-pdf');
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [dpi, setDpi] = useState<'72' | '150' | '300'>('150');
  const [format, setFormat] = useState<'png' | 'jpeg' | 'webp'>('png');
  const [range, setRange] = useState('');
  const [thumbs, setThumbs] = useState<Array<{ page: number; name: string; bytes: Uint8Array; url: string; mime: string }>>([]);
  const [zipResult, setZipResult] = useState<BinaryResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ToolProgress | null>(null);
  const [error, setError] = useState<unknown>(null);
  const thumbUrlsRef = useRef<string[]>([]);

  const clearThumbs = () => {
    for (const url of thumbUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    thumbUrlsRef.current = [];
    setThumbs([]);
  };

  const loadPdf = async (f: LoadedFile) => {
    setFile(f);
    clearThumbs();
    setZipResult(null);
    setError(null);
    try {
      const info = await engines.pdf.inspect(f.bytes);
      setPageCount(info.pageCount);
    } catch (err) {
      setPageCount(null);
      setError(err);
    }
  };

  useToolHandoff('pdf-to-images', {
    onFiles: (files) => {
      if (files[0]) void loadPdf(files[0]);
    },
  });

  useEffect(
    () => () => {
      for (const url of thumbUrlsRef.current) {
        URL.revokeObjectURL(url);
      }
      thumbUrlsRef.current = [];
    },
    [],
  );

  const handleRender = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    clearThumbs();
    setZipResult(null);
    let doc: Awaited<ReturnType<typeof openPdfDocument>> | null = null;
    try {
      doc = await openPdfDocument(file.bytes);
      const targets = parsePageSelection(range, doc.numPages);
      const scale = Number(dpi) / 72;
      const mime = format === 'jpeg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : 'image/png';
      const ext = format === 'jpeg' ? 'jpg' : format;
      const stem = file.name.replace(/\.[^./\\]+$/, '') || 'page';
      const rendered: Array<{ page: number; name: string; bytes: Uint8Array; url: string; mime: string }> = [];

      for (let i = 0; i < targets.length; i++) {
        const p = targets[i];
        setProgress({
          current: i + 1,
          total: targets.length,
          stage: t('pdfAdvanced.toImages.renderingPage', { page: p, total: doc.numPages }),
        });
        const canvas = document.createElement('canvas');
        await doc.renderPageToCanvas({ pageNumber: p, canvas, scale, rotation: 0, dpr: 1 }).promise;
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, mime, format === 'png' ? undefined : 0.9),
        );
        if (!blob) continue;
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const url = URL.createObjectURL(blob);
        thumbUrlsRef.current.push(url);
        rendered.push({
          page: p,
          name: `${stem}-page-${String(p).padStart(3, '0')}.${ext}`,
          bytes,
          url,
          mime,
        });
      }

      setThumbs(rendered);
      if (rendered.length > 0) {
        const zip = await engines.archive.create(
          rendered.map((r) => ({ name: r.name, bytes: r.bytes })),
          'zip',
        );
        setZipResult(zip);
      }
    } catch (err) {
      setError(err);
    } finally {
      if (doc) await doc.destroy();
      setBusy(false);
      setProgress(null);
    }
  };

  return (
    <ToolShell
      tool={TO_IMAGES_TOOL}
      inputPanel={
        <OptionGroup
          title={t('pdfAdvanced.toImages.title')}
          description={t('pdfAdvanced.toImages.description')}
        >
          <FileDropzone
            accept="application/pdf,.pdf"
            label={t('pdfAdvanced.toImages.dropzoneLabel')}
            file={file}
            onFile={(f) => void loadPdf(f)}
            onClear={() => {
              setFile(null);
              setPageCount(null);
              clearThumbs();
              setZipResult(null);
            }}
          />
          {pageCount !== null && (
            <p className="text-xs text-text-muted">
              {t('pdfAdvanced.toImages.pagesDetected', { count: pageCount })}
            </p>
          )}
          <SegmentedControl
            label={t('pdfAdvanced.toImages.resolutionLabel')}
            options={[
              { value: '72', label: t('pdfAdvanced.toImages.dpiOption', { dpi: 72 }) },
              { value: '150', label: t('pdfAdvanced.toImages.dpiOption', { dpi: 150 }) },
              { value: '300', label: t('pdfAdvanced.toImages.dpiOption', { dpi: 300 }) },
            ]}
            value={dpi}
            onChange={setDpi}
          />
          <SegmentedControl
            label={t('pdfAdvanced.toImages.imageFormatLabel')}
            options={[
              { value: 'png', label: 'PNG' },
              { value: 'jpeg', label: 'JPEG' },
              { value: 'webp', label: 'WebP' },
            ]}
            value={format}
            onChange={setFormat}
          />
          <label className="flex flex-col gap-1 text-xs font-medium text-text-muted">
            {t('pdfAdvanced.toImages.pagesRangeLabel')}
            <input
              type="text"
              value={range}
              onChange={(e) => setRange(e.target.value)}
              placeholder={t('pdfAdvanced.toImages.pagesRangePlaceholder')}
              className="min-h-9 rounded-lg border border-border-default bg-surface-subtle px-2.5 font-mono text-xs text-text-primary"
            />
          </label>
        </OptionGroup>
      }
      outputPanel={
        <div className="flex flex-col gap-3">
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          <ProgressOverlay visible={busy} progress={progress} />
          {thumbs.length > 0 && (
            <>
              <ResultStatBar
                afterBytes={zipResult?.bytes.byteLength}
                items={[
                  {
                    label: t('pdfAdvanced.toImages.renderedPagesStat'),
                    value: String(thumbs.length),
                    tone: 'success',
                  },
                ]}
              />
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {thumbs.map((thumb) => (
                  <div key={thumb.name} className="flex flex-col gap-1.5 rounded-xl border border-border-default bg-surface-card p-2">
                    <img
                      src={thumb.url}
                      alt={t('pdfAdvanced.toImages.pageAlt', { page: thumb.page })}
                      className="h-36 w-full rounded object-contain bg-surface-subtle"
                    />
                    <div className="flex items-center justify-between gap-1 text-[11px]">
                      <span className="truncate font-mono text-text-primary">P{thumb.page}</span>
                      <button
                        type="button"
                        onClick={() => void saveFile(thumb.bytes, thumb.name, thumb.mime)}
                        className="rounded border border-border-default px-1.5 py-0.5 font-medium hover:border-accent"
                      >
                        {t('pdfAdvanced.toImages.save')}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
          <ActionBar
            primaryLabel={t('pdfAdvanced.toImages.primaryAction')}
            primaryIcon={<ImageIcon className="h-4 w-4" />}
            onPrimary={() => void handleRender()}
            primaryDisabled={!file}
            primaryBusy={busy}
            binary={
              zipResult
                ? { bytes: zipResult.bytes, filename: 'pdf-pages.zip', mimeType: 'application/zip' }
                : null
            }
          />
        </div>
      }
    />
  );
}

interface OrgItem {
  key: string;
  page: number | null;
  rotateDeg: number;
  thumbUrl?: string;
}

export function PdfOrganizeTool() {
  const { t } = useTranslation('tools-pdf');
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [items, setItems] = useState<OrgItem[]>([]);
  const [result, setResult] = useState<BinaryResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const thumbUrlsRef = useRef<Set<string>>(new Set());

  const revokeThumbUrls = () => {
    for (const url of thumbUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    thumbUrlsRef.current.clear();
  };

  useEffect(() => () => revokeThumbUrls(), []);

  const loadPdf = async (f: LoadedFile) => {
    setFile(f);
    setResult(null);
    setError(null);
    revokeThumbUrls();
    setItems([]);
    try {
      const info = await engines.pdf.inspect(f.bytes);
      const initial: OrgItem[] = Array.from({ length: info.pageCount }, (_, i) => ({
        key: `p-${i + 1}-${Date.now()}`,
        page: i + 1,
        rotateDeg: 0,
      }));
      setItems(initial);
      // Best-effort thumbnail generation
      try {
        const doc = await openPdfDocument(f.bytes);
        try {
          const cap = Math.min(doc.numPages, 24);
          for (let p = 1; p <= cap; p++) {
            const canvas = document.createElement('canvas');
            await doc.renderPageToCanvas({ pageNumber: p, canvas, scale: 0.22, rotation: 0, dpr: 1 }).promise;
            const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.65));
            if (blob) {
              const url = URL.createObjectURL(blob);
              thumbUrlsRef.current.add(url);
              setItems((curr) => curr.map((it) => (it.page === p && !it.thumbUrl ? { ...it, thumbUrl: url } : it)));
            }
          }
        } finally {
          await doc.destroy();
        }
      } catch {
        // Thumbnails are optional if pdfjs worker fails in headless test env.
      }
    } catch (err) {
      setError(err);
    }
  };

  useToolHandoff('pdf-organize', {
    onFiles: (files) => {
      if (files[0]) void loadPdf(files[0]);
    },
  });

  const move = (idx: number, delta: number) => {
    setItems((prev) => {
      const next = prev.slice();
      const target = idx + delta;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const handleApply = async () => {
    if (!file || items.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const ops: PdfPageOp[] = items.map((it) => ({ page: it.page, rotateDeg: it.rotateDeg }));
      const out = await engines.pdf.organize(file.bytes, ops);
      setResult(out);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ToolShell
      tool={ORGANIZE_TOOL}
      cliCommand={ORGANIZE_TOOL.cliTemplate()}
      inputPanel={
        <OptionGroup
          title={t('pdfAdvanced.organize.title')}
          description={t('pdfAdvanced.organize.description')}
        >
          <FileDropzone
            accept="application/pdf,.pdf"
            label={t('pdfAdvanced.organize.dropzoneLabel')}
            file={file}
            onFile={(f) => void loadPdf(f)}
            onClear={() => {
              revokeThumbUrls();
              setFile(null);
              setItems([]);
              setResult(null);
            }}
          />
          {items.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setItems((prev) => prev.slice().reverse())}
                className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-border-default bg-surface-card px-3 text-xs hover:border-accent"
              >
                <FlipVertical2 className="h-3.5 w-3.5" /> {t('pdfAdvanced.organize.reverseAll')}
              </button>
              <button
                type="button"
                onClick={() =>
                  setItems((prev) => [
                    ...prev,
                    { key: `blank-${Date.now()}-${prev.length}`, page: null, rotateDeg: 0 },
                  ])
                }
                className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-border-default bg-surface-card px-3 text-xs hover:border-accent"
              >
                <FilePlus2 className="h-3.5 w-3.5" /> {t('pdfAdvanced.organize.addBlankA4')}
              </button>
            </div>
          )}
        </OptionGroup>
      }
      outputPanel={
        <div className="flex flex-col gap-3">
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {items.length > 0 && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((it, idx) => (
                <div
                  key={it.key}
                  className="flex flex-col gap-2 rounded-xl border border-border-default bg-surface-card p-2.5 text-xs"
                >
                  <div className="flex items-center justify-between font-mono text-text-primary">
                    <span>
                      #{idx + 1} ·{' '}
                      {it.page === null
                        ? t('pdfAdvanced.organize.blankA4')
                        : t('pdfAdvanced.organize.sourcePage', { page: it.page })}
                    </span>
                    {it.rotateDeg !== 0 && <span className="text-accent">{it.rotateDeg}°</span>}
                  </div>
                  {it.thumbUrl && (
                    <img
                      src={it.thumbUrl}
                      alt={t('pdfAdvanced.organize.pageAlt', { page: it.page ?? idx + 1 })}
                      className="mx-auto h-24 rounded object-contain"
                      style={{ transform: `rotate(${it.rotateDeg}deg)` }}
                    />
                  )}
                  <div className="flex flex-wrap items-center gap-1">
                    <button type="button" aria-label={t('pdfAdvanced.organize.moveUp')} onClick={() => move(idx, -1)} disabled={idx === 0} className="rounded border border-border-default p-1 disabled:opacity-40"><ArrowUp className="h-3.5 w-3.5" /></button>
                    <button type="button" aria-label={t('pdfAdvanced.organize.moveDown')} onClick={() => move(idx, 1)} disabled={idx === items.length - 1} className="rounded border border-border-default p-1 disabled:opacity-40"><ArrowDown className="h-3.5 w-3.5" /></button>
                    <button type="button" aria-label={t('pdfAdvanced.organize.rotate90')} onClick={() => setItems((prev) => prev.map((x, i) => (i === idx ? { ...x, rotateDeg: (x.rotateDeg + 90) % 360 } : x)))} className="rounded border border-border-default p-1"><RotateCw className="h-3.5 w-3.5" /></button>
                    <button type="button" aria-label={t('pdfAdvanced.organize.duplicatePage')} onClick={() => setItems((prev) => [...prev.slice(0, idx + 1), { ...it, key: `${it.key}-d-${Date.now()}` }, ...prev.slice(idx + 1)])} className="rounded border border-border-default p-1"><Copy className="h-3.5 w-3.5" /></button>
                    <button type="button" aria-label={t('pdfAdvanced.organize.deletePage')} onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))} className="rounded border border-border-default p-1 text-status-danger"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {result && (
            <ResultStatBar
              afterBytes={result.bytes.byteLength}
              items={[
                {
                  label: t('pdfAdvanced.organize.outputPagesStat'),
                  value: String(result.stats.outputPages),
                  tone: 'success',
                },
              ]}
            />
          )}
          <ActionBar
            primaryLabel={t('pdfAdvanced.organize.primaryAction')}
            primaryIcon={<FlipVertical2 className="h-4 w-4" />}
            onPrimary={() => void handleApply()}
            primaryDisabled={!file || items.length === 0}
            primaryBusy={busy}
            binary={
              result
                ? { bytes: result.bytes, filename: 'organized.pdf', mimeType: 'application/pdf' }
                : null
            }
          />
        </div>
      }
    />
  );
}

export function PdfTextOcrTool() {
  const { t } = useTranslation('tools-pdf');
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [mode, setMode] = useState<'extract' | 'ocr'>('extract');
  const [lang, setLang] = useState<'eng' | 'spa' | 'fra' | 'deu' | 'por'>('eng');
  const [text, setText] = useState('');
  const [searchablePdf, setSearchablePdf] = useState<BinaryResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ToolProgress | null>(null);
  const [error, setError] = useState<unknown>(null);

  useToolHandoff('pdf-text', {
    onFiles: (files) => {
      if (files[0]) {
        setFile(files[0]);
        setText('');
        setSearchablePdf(null);
      }
    },
  });

  const handleRun = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    setText('');
    setSearchablePdf(null);
    let doc: Awaited<ReturnType<typeof openPdfDocument>> | null = null;
    try {
      doc = await openPdfDocument(file.bytes);
      if (mode === 'extract') {
        const parts: string[] = [];
        for (let p = 1; p <= doc.numPages; p++) {
          setProgress({
            current: p,
            total: doc.numPages,
            stage: t('pdfAdvanced.textOcr.extractingPage', { page: p, total: doc.numPages }),
          });
          const pageTxt = await doc.getPageText(p);
          parts.push(`${t('pdfAdvanced.textOcr.pageMarker', { page: p })}\n${pageTxt}`);
        }
        setText(parts.join('\n\n'));
      } else {
        const { createWorker } = await import('tesseract.js');
        const worker = await createWorker(lang, 1, buildTesseractWorkerOptions());
        try {
          const pageTexts: string[] = [];
          for (let p = 1; p <= doc.numPages; p++) {
            setProgress({
              current: p,
              total: doc.numPages,
              stage: t('pdfAdvanced.textOcr.ocrScanningPage', { page: p, total: doc.numPages }),
            });
            const canvas = document.createElement('canvas');
            await doc.renderPageToCanvas({ pageNumber: p, canvas, scale: 2, rotation: 0, dpr: 1 }).promise;
            const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
            if (!blob) {
              pageTexts.push('');
              continue;
            }
            const res = await worker.recognize(blob);
            pageTexts.push(res.data.text);
          }
          setText(
            pageTexts
              .map((pageTxt, i) => `${t('pdfAdvanced.textOcr.pageMarker', { page: i + 1 })}\n${pageTxt}`)
              .join('\n\n'),
          );
          const pdfOut = await engines.pdf.embedOcr(file.bytes, pageTexts);
          setSearchablePdf(pdfOut);
        } finally {
          await worker.terminate();
        }
      }
    } catch (err) {
      setError(err);
    } finally {
      if (doc) await doc.destroy();
      setBusy(false);
      setProgress(null);
    }
  };

  return (
    <ToolShell
      tool={TEXT_TOOL}
      inputPanel={
        <OptionGroup
          title={t('pdfAdvanced.textOcr.title')}
          description={t('pdfAdvanced.textOcr.description')}
          info={
            HAS_BUNDLED_OFFLINE_ASSETS
              ? t('pdfAdvanced.textOcr.infoBundled')
              : t('pdfAdvanced.textOcr.infoCached')
          }
        >
          <SegmentedControl
            label={t('pdfAdvanced.textOcr.modeLabel')}
            options={[
              { value: 'extract', label: t('pdfAdvanced.textOcr.modeExtract') },
              { value: 'ocr', label: t('pdfAdvanced.textOcr.modeOcr') },
            ]}
            value={mode}
            onChange={setMode}
          />
          {mode === 'ocr' && (
            <SegmentedControl
              label={t('pdfAdvanced.textOcr.ocrLanguageLabel')}
              options={[
                { value: 'eng', label: 'ENG' },
                { value: 'spa', label: 'SPA' },
                { value: 'fra', label: 'FRA' },
                { value: 'deu', label: 'DEU' },
                { value: 'por', label: 'POR' },
              ]}
              value={lang}
              onChange={setLang}
            />
          )}
          <FileDropzone
            accept="application/pdf,.pdf"
            label={t('pdfAdvanced.textOcr.dropzoneLabel')}
            file={file}
            onFile={(f) => {
              setFile(f);
              setText('');
              setSearchablePdf(null);
            }}
            onClear={() => {
              setFile(null);
              setText('');
              setSearchablePdf(null);
            }}
          />
        </OptionGroup>
      }
      outputPanel={
        <div className="flex flex-col gap-3">
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          <ProgressOverlay visible={busy} progress={progress} />
          {text && (
            <TextWorkbench
              singlePane
              readOnlyInput
              inputLabel={t('pdfAdvanced.textOcr.outputLabel')}
              inputValue={text}
              downloadFilename="pdf-text.txt"
              rows={12}
            />
          )}
          <ActionBar
            primaryLabel={
              mode === 'ocr'
                ? t('pdfAdvanced.textOcr.primaryOcr')
                : t('pdfAdvanced.textOcr.primaryExtract')
            }
            primaryIcon={<ScanText className="h-4 w-4" />}
            onPrimary={() => void handleRun()}
            primaryDisabled={!file}
            primaryBusy={busy}
            copyValue={text || null}
            binary={
              searchablePdf
                ? { bytes: searchablePdf.bytes, filename: 'searchable-ocr.pdf', mimeType: 'application/pdf' }
                : null
            }
          />
        </div>
      }
    />
  );
}

export function PdfMetadataTool() {
  const { t } = useTranslation('tools-pdf');
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [report, setReport] = useState<PdfMetadataReport | null>(null);
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [subject, setSubject] = useState('');
  const [keywords, setKeywords] = useState('');
  const [creator, setCreator] = useState('');
  const [producer, setProducer] = useState('');
  const [stripXmp, setStripXmp] = useState(true);
  const [result, setResult] = useState<BinaryResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const inspect = async (f: LoadedFile) => {
    setFile(f);
    setResult(null);
    setError(null);
    try {
      const r = await engines.pdf.inspectMetadata(f.bytes);
      setReport(r);
      setTitle(r.title ?? '');
      setAuthor(r.author ?? '');
      setSubject(r.subject ?? '');
      setKeywords(r.keywords ?? '');
      setCreator(r.creator ?? '');
      setProducer(r.producer ?? '');
    } catch (err) {
      setReport(null);
      setError(err);
    }
  };

  useToolHandoff('pdf-metadata', {
    onFiles: (files) => {
      if (files[0]) void inspect(files[0]);
    },
  });

  const handleSave = async () => {
    if (!file) return;
    setBusy(true);
    try {
      setError(null);
      const out = await engines.pdf.updateMetadata(file.bytes, {
        title,
        author,
        subject,
        keywords,
        creator,
        producer,
        stripXmp,
      });
      setResult(out);
      try {
        setReport(await engines.pdf.inspectMetadata(out.bytes));
      } catch {
        setReport((prev) =>
          prev
            ? {
                ...prev,
                title: title || null,
                author: author || null,
                subject: subject || null,
                keywords: keywords || null,
                creator: creator || null,
                producer: producer || null,
                hasXmpMetadata: stripXmp ? false : prev.hasXmpMetadata,
              }
            : prev,
        );
      }
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleStrip = async () => {
    if (!file) return;
    setBusy(true);
    try {
      setError(null);
      const out = await engines.pdf.stripMetadata(file.bytes);
      setResult(out);
      setTitle('');
      setAuthor('');
      setSubject('');
      setKeywords('');
      setCreator('');
      setProducer('');
      try {
        setReport(await engines.pdf.inspectMetadata(out.bytes));
      } catch {
        setReport((prev) =>
          prev
            ? {
                ...prev,
                title: null,
                author: null,
                subject: null,
                keywords: null,
                creator: null,
                producer: null,
                hasXmpMetadata: false,
              }
            : prev,
        );
      }
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ToolShell
      tool={METADATA_TOOL}
      cliCommand={METADATA_TOOL.cliTemplate()}
      inputPanel={
        <OptionGroup
          title={t('pdfAdvanced.metadata.title')}
          description={t('pdfAdvanced.metadata.description')}
        >
          <FileDropzone
            accept="application/pdf,.pdf"
            label={t('pdfAdvanced.metadata.dropzoneLabel')}
            file={file}
            onFile={(f) => void inspect(f)}
            onClear={() => {
              setFile(null);
              setReport(null);
              setResult(null);
            }}
          />
          {report && (
            <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
              {([
                [t('pdfAdvanced.metadata.fieldTitle'), title, setTitle],
                [t('pdfAdvanced.metadata.fieldAuthor'), author, setAuthor],
                [t('pdfAdvanced.metadata.fieldSubject'), subject, setSubject],
                [t('pdfAdvanced.metadata.fieldKeywords'), keywords, setKeywords],
                [t('pdfAdvanced.metadata.fieldCreator'), creator, setCreator],
                [t('pdfAdvanced.metadata.fieldProducer'), producer, setProducer],
              ] as const).map(([label, val, setter]) => (
                <label key={label} className="flex flex-col gap-1 text-text-muted">
                  {label}
                  <input
                    type="text"
                    value={val}
                    onChange={(e) => setter(e.target.value)}
                    className="min-h-9 rounded-lg border border-border-default bg-surface-subtle px-2.5 text-text-primary"
                  />
                </label>
              ))}
              <label className="flex items-center gap-2 text-text-primary sm:col-span-2">
                <input type="checkbox" checked={stripXmp} onChange={(e) => setStripXmp(e.target.checked)} />
                {t('pdfAdvanced.metadata.removeXmp')}
              </label>
            </div>
          )}
        </OptionGroup>
      }
      outputPanel={
        <div className="flex flex-col gap-3">
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {report && (
            <ResultStatBar
              items={[
                { label: t('pdfAdvanced.metadata.statPages'), value: String(report.pageCount) },
                {
                  label: t('pdfAdvanced.metadata.statXmp'),
                  value: report.hasXmpMetadata
                    ? t('pdfAdvanced.metadata.statusPresent')
                    : t('pdfAdvanced.metadata.statusNone'),
                  tone: report.hasXmpMetadata ? 'warning' : 'success',
                },
                {
                  label: t('pdfAdvanced.metadata.statJavascript'),
                  value: report.hasJavascript
                    ? t('pdfAdvanced.metadata.statusDetected')
                    : t('pdfAdvanced.metadata.statusNone'),
                  tone: report.hasJavascript ? 'warning' : 'success',
                },
                {
                  label: t('pdfAdvanced.metadata.statAttachments'),
                  value: String(report.embeddedFileCount),
                },
                {
                  label: t('pdfAdvanced.metadata.statAnnotations'),
                  value: String(report.annotationCount),
                },
              ]}
            />
          )}
          {report && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleStrip()}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-status-danger/40 bg-status-danger/10 px-3 text-xs font-semibold text-status-danger hover:bg-status-danger/20 disabled:opacity-45"
              >
                <ShieldAlert className="h-3.5 w-3.5" /> {t('pdfAdvanced.metadata.stripAll')}
              </button>
            </div>
          )}
          <ActionBar
            primaryLabel={t('pdfAdvanced.metadata.primaryAction')}
            primaryIcon={<ShieldAlert className="h-4 w-4" />}
            onPrimary={() => void handleSave()}
            primaryDisabled={!file}
            primaryBusy={busy}
            binary={
              result
                ? { bytes: result.bytes, filename: 'clean-metadata.pdf', mimeType: 'application/pdf' }
                : null
            }
          />
        </div>
      }
    />
  );
}

export function PdfLayoutTool() {
  const { t } = useTranslation('tools-pdf');
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [mode, setMode] = useState<'nup' | 'crop'>('nup');
  const [grid, setGrid] = useState<'2x1' | '1x2' | '2x2'>('2x1');
  const [landscape, setLandscape] = useState(true);
  const [topPct, setTopPct] = useState(5);
  const [rightPct, setRightPct] = useState(5);
  const [bottomPct, setBottomPct] = useState(5);
  const [leftPct, setLeftPct] = useState(5);
  const [result, setResult] = useState<BinaryResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useToolHandoff('pdf-layout', {
    onFiles: (files) => {
      if (files[0]) {
        setFile(files[0]);
        setResult(null);
      }
    },
  });

  const handleRun = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      if (mode === 'crop') {
        setResult(await engines.pdf.crop(file.bytes, { topPct, rightPct, bottomPct, leftPct }));
      } else {
        const [cols, rows] = grid.split('x').map(Number);
        setResult(await engines.pdf.nup(file.bytes, cols, rows, landscape));
      }
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ToolShell
      tool={LAYOUT_TOOL}
      cliCommand={LAYOUT_TOOL.cliTemplate()}
      inputPanel={
        <OptionGroup
          title={t('pdfAdvanced.layout.title')}
          description={t('pdfAdvanced.layout.description')}
        >
          <SegmentedControl
            label={t('pdfAdvanced.layout.modeLabel')}
            options={[
              { value: 'nup', label: t('pdfAdvanced.layout.modeNup') },
              { value: 'crop', label: t('pdfAdvanced.layout.modeCrop') },
            ]}
            value={mode}
            onChange={setMode}
          />
          <FileDropzone
            accept="application/pdf,.pdf"
            label={t('pdfAdvanced.layout.dropzoneLabel')}
            file={file}
            onFile={(f) => {
              setFile(f);
              setResult(null);
            }}
            onClear={() => {
              setFile(null);
              setResult(null);
            }}
          />
          {mode === 'nup' ? (
            <>
              <SegmentedControl
                label={t('pdfAdvanced.layout.pagesPerSheetLabel')}
                options={[
                  { value: '2x1', label: t('pdfAdvanced.layout.grid2x1') },
                  { value: '1x2', label: t('pdfAdvanced.layout.grid1x2') },
                  { value: '2x2', label: t('pdfAdvanced.layout.grid2x2') },
                ]}
                value={grid}
                onChange={setGrid}
              />
              <label className="flex items-center gap-2 text-xs text-text-primary">
                <input type="checkbox" checked={landscape} onChange={(e) => setLandscape(e.target.checked)} />
                {t('pdfAdvanced.layout.landscapeOutput')}
              </label>
            </>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <label className="flex flex-col gap-1 text-text-muted">{t('pdfAdvanced.layout.topPct', { pct: topPct })}<input type="range" min={0} max={40} value={topPct} onChange={(e) => setTopPct(Number(e.target.value))} /></label>
              <label className="flex flex-col gap-1 text-text-muted">{t('pdfAdvanced.layout.rightPct', { pct: rightPct })}<input type="range" min={0} max={40} value={rightPct} onChange={(e) => setRightPct(Number(e.target.value))} /></label>
              <label className="flex flex-col gap-1 text-text-muted">{t('pdfAdvanced.layout.bottomPct', { pct: bottomPct })}<input type="range" min={0} max={40} value={bottomPct} onChange={(e) => setBottomPct(Number(e.target.value))} /></label>
              <label className="flex flex-col gap-1 text-text-muted">{t('pdfAdvanced.layout.leftPct', { pct: leftPct })}<input type="range" min={0} max={40} value={leftPct} onChange={(e) => setLeftPct(Number(e.target.value))} /></label>
            </div>
          )}
        </OptionGroup>
      }
      outputPanel={
        <div className="flex flex-col gap-3">
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {result && (
            <ResultStatBar
              beforeBytes={file?.size}
              afterBytes={result.bytes.byteLength}
              items={[
                {
                  label:
                    mode === 'nup'
                      ? t('pdfAdvanced.layout.statOutputSheets')
                      : t('pdfAdvanced.layout.statPages'),
                  value: String(result.stats.outputSheets ?? result.stats.pageCount ?? ''),
                  tone: 'success',
                },
              ]}
            />
          )}
          <ActionBar
            primaryLabel={
              mode === 'nup'
                ? t('pdfAdvanced.layout.primaryNup', { grid })
                : t('pdfAdvanced.layout.primaryCrop')
            }
            primaryIcon={<RotateCw className="h-4 w-4" />}
            onPrimary={() => void handleRun()}
            primaryDisabled={!file}
            primaryBusy={busy}
            binary={
              result
                ? { bytes: result.bytes, filename: `layout-${mode}.pdf`, mimeType: 'application/pdf' }
                : null
            }
          />
        </div>
      }
    />
  );
}
