import {
  ChevronLeft,
  ChevronRight,
  Download,
  Eraser,
  Maximize,
  Minimize,
  Move,
  PenTool,
  Share2,
  Upload,
} from 'lucide-react';
import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  ErrorBanner,
  FileDropzone,
  OgunLoader,
  OpenWithToolMenu,
  OptionGroup,
  SegmentedControl,
  SliderField,
  ToolShell,
  useTheme,
  type LoadedFile,
} from '../../components/ui';
import { engines, type PdfInfo } from '../../engines';
import { normalizeImageInput } from '../../engines/imageCodecs';
import { saveFile, shareFile, useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';
import { useWorkflowStepOutput } from '../../workflows';

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const TOOL = getToolById('pdf-sign');

type SigSourceMode = 'upload' | 'draw';

const INK_COLORS = [
  { labelKey: 'pdfSign.inkColors.black', value: '#0F172A' },
  { labelKey: 'pdfSign.inkColors.navy', value: '#1E3A8A' },
  { labelKey: 'pdfSign.inkColors.blue', value: '#1D4ED8' },
] as const;

const POSITION_PRESETS = [
  { labelKey: 'pdfSign.presets.bottomRight', x: 0.65, y: 0.8 },
  { labelKey: 'pdfSign.presets.bottomLeft', x: 0.08, y: 0.8 },
  { labelKey: 'pdfSign.presets.bottomCenter', x: 0.375, y: 0.8 },
  { labelKey: 'pdfSign.presets.topRight', x: 0.65, y: 0.06 },
] as const;

function sanitizeStem(name: string | undefined): string {
  const leaf = (name ?? '').replace(/^.*[\\/]/, '');
  const withoutExt = leaf.replace(/\.[^./\\]+$/, '');
  const cleaned = withoutExt.replace(/[<>:"/\\|?*]/g, '_').trim().replace(/^\.+|\.+$/g, '');
  return cleaned || 'document';
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** Renders a single 1-based page of a PDF onto a crisp HTML5 canvas using PDF.js. */
function PdfPageCanvas({
  pdfBytes,
  pageNumber,
  fallbackAspect,
  label,
}: {
  pdfBytes: Uint8Array;
  pageNumber: number;
  fallbackAspect: number;
  label: string;
}) {
  const { t } = useTranslation('tools-pdf');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rendered, setRendered] = useState(false);
  const [renderError, setRenderError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let loadingTask: ReturnType<typeof getDocument> | null = null;

    setRendered(false);
    setRenderError(false);

    const run = async () => {
      try {
        const copy = new Uint8Array(pdfBytes.byteLength);
        copy.set(pdfBytes);
        loadingTask = getDocument({ data: copy, enableXfa: false });
        const pdfDoc = await loadingTask.promise;
        if (cancelled) return;
        const safePage = clamp(pageNumber, 1, pdfDoc.numPages);
        const page = await pdfDoc.getPage(safePage);
        if (cancelled) return;
        const baseViewport = page.getViewport({ scale: 1 });
        const targetWidth = 900;
        const rawScale = Math.min(2.5, Math.max(1, targetWidth / Math.max(1, baseViewport.width)));
        const maxSideScale = Math.min(
          4096 / Math.max(1, baseViewport.width),
          4096 / Math.max(1, baseViewport.height),
        );
        const maxAreaScale = Math.sqrt(
          16_777_216 / Math.max(1, baseViewport.width * baseViewport.height),
        );
        const scale = Math.max(0.1, Math.min(rawScale, maxSideScale, maxAreaScale));
        const viewport = page.getViewport({ scale });

        const canvas = canvasRef.current;
        if (!canvas) return;
        canvas.width = Math.max(1, Math.min(4096, Math.round(viewport.width)));
        canvas.height = Math.max(1, Math.min(4096, Math.round(viewport.height)));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const renderTask = page.render({ canvas, canvasContext: ctx, viewport });
        await renderTask.promise;
        if (!cancelled) {
          setRendered(true);
        }
      } catch {
        if (!cancelled) {
          setRenderError(true);
        }
      } finally {
        if (loadingTask) {
          void loadingTask.destroy();
          loadingTask = null;
        }
      }
    };

    void run();
    return () => {
      cancelled = true;
      if (loadingTask) {
        void loadingTask.destroy();
      }
    };
  }, [pdfBytes, pageNumber]);

  return (
    <div
      className="relative w-full bg-white"
      style={!rendered ? { aspectRatio: String(fallbackAspect) } : undefined}
    >
      <canvas
        ref={canvasRef}
        aria-label={label}
        className={`block h-auto w-full select-none ${rendered ? 'opacity-100' : 'opacity-0'}`}
      />
      {!rendered && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-white p-4 text-center text-xs text-slate-600">
          {renderError ? (
            <>
              <span className="font-semibold">
                {t('pdfSign.placementGuideTitle', { page: pageNumber })}
              </span>
              <span>{t('pdfSign.placementGuideDesc')}</span>
            </>
          ) : (
            <span>{t('pdfSign.renderingPage', { page: pageNumber })}</span>
          )}
        </div>
      )}
    </div>
  );
}

/** Transparent PNG signature drawing pad (mouse + touch). */
function SignaturePad({
  onChange,
}: {
  onChange: (pngBytes: Uint8Array | null, dims: { width: number; height: number } | null) => void;
}) {
  const { t } = useTranslation('tools-pdf');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const hasInkRef = useRef(false);
  const [inkColor, setInkColor] = useState<string>(INK_COLORS[0].value);
  const [hasInk, setHasInk] = useState(false);

  const exportCroppedPng = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !hasInkRef.current) {
      onChange(null, null);
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { width, height } = canvas;
    const data = ctx.getImageData(0, 0, width, height).data;

    let minX = width;
    let minY = height;
    let maxX = 0;
    let maxY = 0;
    let found = false;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (data[(y * width + x) * 4 + 3] > 0) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          found = true;
        }
      }
    }
    if (!found) {
      onChange(null, null);
      return;
    }

    const pad = 8;
    const sx = Math.max(0, minX - pad);
    const sy = Math.max(0, minY - pad);
    const sw = Math.min(width - sx, maxX - minX + 1 + pad * 2);
    const sh = Math.min(height - sy, maxY - minY + 1 + pad * 2);

    const outCanvas = document.createElement('canvas');
    outCanvas.width = sw;
    outCanvas.height = sh;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) return;
    outCtx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);

    outCanvas.toBlob((blob) => {
      if (!blob) return;
      void blob.arrayBuffer().then((buf) => {
        onChange(new Uint8Array(buf), { width: sw, height: sh });
      });
    }, 'image/png');
  }, [onChange]);

  const getPoint = (e: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getPoint(e);
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    ctx.lineTo(pt.x + 0.1, pt.y + 0.1);
    ctx.stroke();
    hasInkRef.current = true;
    setHasInk(true);
  };

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const pt = getPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    exportCroppedPng();
  };

  const clearPad = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    hasInkRef.current = false;
    setHasInk(false);
    onChange(null, null);
  };

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5" role="group" aria-label={t('pdfSign.inkColorAria')}>
          {INK_COLORS.map((c) => {
            const active = inkColor === c.value;
            return (
              <button
                key={c.value}
                type="button"
                onClick={() => setInkColor(c.value)}
                aria-pressed={active}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  active
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border-default bg-surface-subtle text-text-muted hover:text-text-primary'
                }`}
              >
                <span
                  className="h-3 w-3 rounded-full border border-border-strong"
                  style={{ backgroundColor: c.value }}
                  aria-hidden="true"
                />
                {t(c.labelKey)}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={clearPad}
          disabled={!hasInk}
          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-border-default bg-surface-subtle px-2.5 text-xs font-medium text-text-muted hover:text-status-danger disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
          {t('pdfSign.clear')}
        </button>
      </div>
      <div className="ogun-checkerboard overflow-hidden rounded-xl border border-border-strong">
        <canvas
          ref={canvasRef}
          width={640}
          height={220}
          aria-label={t('pdfSign.padAria')}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="block h-36 w-full cursor-crosshair touch-none"
        />
      </div>
      <p className="text-xs text-text-muted">{t('pdfSign.padHint')}</p>
    </div>
  );
}

export default function PdfSignTool() {
  const { t } = useTranslation('tools-pdf');
  const { fullscreen, toggleFullscreen } = useTheme();
  const [pdfFile, setPdfFile] = useState<LoadedFile | null>(null);
  const [info, setInfo] = useState<PdfInfo | null>(null);

  const [sigMode, setSigMode] = useState<SigSourceMode>('upload');
  const [uploadedImg, setUploadedImg] = useState<LoadedFile | null>(null);
  const [uploadedImgDims, setUploadedImgDims] = useState<{ width: number; height: number } | null>(
    null,
  );
  const [drawnBytes, setDrawnBytes] = useState<Uint8Array | null>(null);
  const [drawnDims, setDrawnDims] = useState<{ width: number; height: number } | null>(null);

  const [page, setPage] = useState(1);
  const [xRatio, setXRatio] = useState(0.65);
  const [yRatio, setYRatio] = useState(0.8);
  const [widthRatio, setWidthRatio] = useState(0.25);

  const [busyAction, setBusyAction] = useState<'save' | 'share' | null>(null);
  const [error, setError] = useState<unknown>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragOffsetRef = useRef<{ dx: number; dy: number } | null>(null);

  const activeImageBytes = sigMode === 'upload' ? (uploadedImg?.bytes ?? null) : drawnBytes;
  const activeImageDims = sigMode === 'upload' ? uploadedImgDims : drawnDims;

  const activeImageUrl = useMemo(() => {
    if (!activeImageBytes) return null;
    const copy = new Uint8Array(activeImageBytes.byteLength);
    copy.set(activeImageBytes);
    const mime =
      sigMode === 'upload' && uploadedImg?.type.startsWith('image/')
        ? uploadedImg.type
        : 'image/png';
    return URL.createObjectURL(new Blob([copy.buffer], { type: mime }));
  }, [activeImageBytes, sigMode, uploadedImg?.type]);

  useEffect(() => {
    return () => {
      if (activeImageUrl) URL.revokeObjectURL(activeImageUrl);
    };
  }, [activeImageUrl]);

  // Measure uploaded image natural dimensions for exact aspect-ratio clamping
  useEffect(() => {
    if (!uploadedImg) {
      setUploadedImgDims(null);
      return;
    }
    const copy = new Uint8Array(uploadedImg.bytes.byteLength);
    copy.set(uploadedImg.bytes);
    const url = URL.createObjectURL(
      new Blob([copy.buffer], {
        type: uploadedImg.type.startsWith('image/') ? uploadedImg.type : 'image/png',
      }),
    );
    const img = new Image();
    img.onload = () => {
      setUploadedImgDims({
        width: img.naturalWidth || 1,
        height: img.naturalHeight || 1,
      });
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      setUploadedImgDims({ width: 3, height: 1 });
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }, [uploadedImg]);

  const pageSize = info?.pageSizes?.[page - 1] ?? { width: 595, height: 842 };
  const pageAspect = pageSize.width / Math.max(1, pageSize.height);

  // Height ratio of the stamped image relative to page height (matching Rust stamp_image_on_pdf)
  const heightRatio = useMemo(() => {
    const imgAspect =
      activeImageDims && activeImageDims.width > 0
        ? activeImageDims.height / activeImageDims.width
        : 0.4;
    return clamp(widthRatio * imgAspect * pageAspect, 0.02, 1);
  }, [activeImageDims, widthRatio, pageAspect]);

  const clampedX = clamp(xRatio, 0, Math.max(0, 1 - widthRatio));
  const clampedY = clamp(yRatio, 0, Math.max(0, 1 - heightRatio));

  const handlePdfUpload = async (f: LoadedFile) => {
    setPdfFile(f);
    setInfo(null);
    setError(null);
    setPage(1);
    try {
      const inspected = await engines.pdf.inspect(f.bytes);
      setInfo(inspected);
    } catch (err) {
      setError(err);
    }
  };

  const clearPdf = () => {
    setPdfFile(null);
    setInfo(null);
    setError(null);
    setPage(1);
  };

  useToolHandoff('pdf-sign', {
    onFiles: (files) => {
      if (files[0]) void handlePdfUpload(files[0]);
    },
  });

  const handleDrawnChange = useCallback(
    (bytes: Uint8Array | null, dims: { width: number; height: number } | null) => {
      setDrawnBytes(bytes);
      setDrawnDims(dims);
    },
    [],
  );

  const updatePosFromClient = (clientX: number, clientY: number, centerOnCursor: boolean) => {
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const rawX = (clientX - rect.left) / rect.width;
    const rawY = (clientY - rect.top) / rect.height;

    const nextX = centerOnCursor
      ? rawX - widthRatio / 2
      : rawX - (dragOffsetRef.current?.dx ?? widthRatio / 2);
    const nextY = centerOnCursor
      ? rawY - heightRatio / 2
      : rawY - (dragOffsetRef.current?.dy ?? heightRatio / 2);

    setXRatio(Number(clamp(nextX, 0, Math.max(0, 1 - widthRatio)).toFixed(3)));
    setYRatio(Number(clamp(nextY, 0, Math.max(0, 1 - heightRatio)).toFixed(3)));
  };

  const handleStagePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!activeImageBytes) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = (e.clientX - rect.left) / rect.width;
    const clickY = (e.clientY - rect.top) / rect.height;
    const insideSig =
      clickX >= clampedX &&
      clickX <= clampedX + widthRatio &&
      clickY >= clampedY &&
      clickY <= clampedY + heightRatio;

    if (insideSig) {
      dragOffsetRef.current = { dx: clickX - clampedX, dy: clickY - clampedY };
    } else {
      dragOffsetRef.current = { dx: widthRatio / 2, dy: heightRatio / 2 };
      updatePosFromClient(e.clientX, e.clientY, true);
    }
  };

  const handleStagePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragOffsetRef.current) return;
    updatePosFromClient(e.clientX, e.clientY, false);
  };

  const handleStagePointerUp = () => {
    dragOffsetRef.current = null;
  };

  const handleOverlayKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 0.05 : 0.01;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setXRatio((v) => Number(clamp(v - step, 0, Math.max(0, 1 - widthRatio)).toFixed(3)));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setXRatio((v) => Number(clamp(v + step, 0, Math.max(0, 1 - widthRatio)).toFixed(3)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setYRatio((v) => Number(clamp(v - step, 0, Math.max(0, 1 - heightRatio)).toFixed(3)));
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setYRatio((v) => Number(clamp(v + step, 0, Math.max(0, 1 - heightRatio)).toFixed(3)));
    }
  };

  const outFilename = `${sanitizeStem(pdfFile?.name)}_signed.pdf`;

  const renderSignedPdfBytes = useCallback(async () => {
    if (!pdfFile || !activeImageBytes) return null;
    const stampBytes =
      sigMode === 'upload' && uploadedImg
        ? (await normalizeImageInput(activeImageBytes, uploadedImg.name, uploadedImg.type)).bytes
        : activeImageBytes;
    const out = await engines.pdf.stampImage(pdfFile.bytes, stampBytes, {
      page,
      xRatio: clampedX,
      yRatio: clampedY,
      widthRatio,
    });
    return {
      bytes: out.bytes,
      filename: outFilename,
      mimeType: out.mimeType,
    };
  }, [pdfFile, activeImageBytes, sigMode, uploadedImg, page, clampedX, clampedY, widthRatio, outFilename]);

  useWorkflowStepOutput('pdf-sign', async () => {
    const out = await renderSignedPdfBytes();
    if (!out) return null;
    return {
      kind: 'file',
      dataType: 'pdf',
      file: {
        name: out.filename,
        size: out.bytes.byteLength,
        type: out.mimeType,
        bytes: out.bytes,
      },
    };
  });

  const handleExportSigned = async (action: 'save' | 'share') => {
    if (!pdfFile || !activeImageBytes || busyAction) return;
    setBusyAction(action);
    setError(null);
    try {
      const out = await renderSignedPdfBytes();
      if (!out) return;
      if (action === 'save') {
        await saveFile(out.bytes, out.filename, out.mimeType);
      } else {
        await shareFile(out.bytes, out.filename, out.mimeType);
      }
    } catch (err) {
      setError(err);
    } finally {
      setBusyAction(null);
    }
  };

  const inputPanel = (
    <>
      <OptionGroup title={t('pdfSign.sourcePdfTitle')}>
        <FileDropzone
          accept="application/pdf,.pdf"
          label={t('pdfSign.sourcePdfDropzone')}
          file={pdfFile}
          onFile={(f) => void handlePdfUpload(f)}
          onClear={clearPdf}
        />

        {info && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-default bg-surface-subtle px-3.5 py-2 font-mono text-xs tabular-nums">
            <span className="font-semibold text-accent">
              {t('pdfSign.pageCount', { count: info.pageCount })}
            </span>
            <span className="text-text-muted">
              {t('pdfSign.pdfMeta', {
                version: info.version,
                width: Math.round(pageSize.width),
                height: Math.round(pageSize.height),
              })}
            </span>
          </div>
        )}
      </OptionGroup>

      <OptionGroup
        title={t('pdfSign.signatureTitle')}
        description={t('pdfSign.signatureDesc')}
      >
        <SegmentedControl
          label={t('pdfSign.signatureSourceLabel')}
          options={[
            { value: 'upload', label: t('pdfSign.modeUpload') },
            { value: 'draw', label: t('pdfSign.modeDraw') },
          ]}
          value={sigMode}
          onChange={setSigMode}
        />

        {sigMode === 'upload' ? (
          <FileDropzone
            accept="image/*"
            label={t('pdfSign.uploadDropzoneLabel')}
            hint={t('pdfSign.uploadDropzoneHint')}
            file={uploadedImg}
            onFile={setUploadedImg}
            onClear={() => setUploadedImg(null)}
            enablePaste={false}
          />
        ) : (
          <SignaturePad onChange={handleDrawnChange} />
        )}
      </OptionGroup>

      {pdfFile && (
        <OptionGroup
          title={t('pdfSign.positionTitle')}
          description={t('pdfSign.positionDesc')}
        >
          <div
            className="flex flex-wrap gap-1.5"
            role="group"
            aria-label={t('pdfSign.presetsAria')}
          >
            {POSITION_PRESETS.map((preset) => (
              <button
                key={preset.labelKey}
                type="button"
                onClick={() => {
                  setXRatio(preset.x);
                  setYRatio(preset.y);
                }}
                className="inline-flex min-h-9 items-center rounded-lg border border-border-default bg-surface-subtle px-2.5 text-xs font-medium text-text-primary hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {t(preset.labelKey)}
              </button>
            ))}
          </div>

          <SliderField
            label={t('pdfSign.imageWidthLabel')}
            value={Math.round(widthRatio * 100)}
            min={5}
            max={90}
            step={1}
            defaultValue={25}
            unit="%"
            onChange={(v) => setWidthRatio(v / 100)}
          />

          <SliderField
            label={t('pdfSign.posXLabel')}
            value={Math.round(clampedX * 100)}
            min={0}
            max={Math.max(0, Math.round((1 - widthRatio) * 100))}
            step={1}
            defaultValue={65}
            unit="%"
            onChange={(v) => setXRatio(v / 100)}
          />

          <SliderField
            label={t('pdfSign.posYLabel')}
            value={Math.round(clampedY * 100)}
            min={0}
            max={Math.max(0, Math.round((1 - heightRatio) * 100))}
            step={1}
            defaultValue={80}
            unit="%"
            onChange={(v) => setYRatio(v / 100)}
          />
        </OptionGroup>
      )}
    </>
  );

  const outputPanel = (
    <>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />

      {pdfFile && (
        <OptionGroup
          title={t('pdfSign.previewTitle', { page })}
          description={
            activeImageUrl ? t('pdfSign.previewDescReady') : t('pdfSign.previewDescEmpty')
          }
        >
          <div
            data-testid="pdf-sign-preview-shell"
            className={
              fullscreen
                ? 'fixed inset-0 z-40 flex flex-col bg-surface-canvas pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]'
                : 'flex flex-col gap-3'
            }
          >
            <div
              className={`flex flex-wrap items-center justify-between gap-2 ${
                fullscreen
                  ? 'shrink-0 border-b border-border-default bg-surface-card px-3 py-2'
                  : 'rounded-xl border border-border-default bg-surface-subtle px-3 py-2'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                {info && info.pageCount > 1 ? (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={t('pdfSign.previousPage')}
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-border-default bg-surface-card text-text-primary hover:border-border-strong disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <span className="min-w-20 text-center font-mono text-xs font-semibold tabular-nums text-text-primary">
                      {t('pdfSign.pageOfTotal', { page, total: info.pageCount })}
                    </span>
                    <button
                      type="button"
                      aria-label={t('pdfSign.nextPage')}
                      disabled={page >= info.pageCount}
                      onClick={() => setPage((p) => Math.min(info.pageCount, p + 1))}
                      className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-border-default bg-surface-card text-text-primary hover:border-border-strong disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ) : (
                  <span className="font-mono text-xs font-semibold tabular-nums text-text-primary">
                    {t('pdfSign.pageSingle', { page })}
                  </span>
                )}

                {fullscreen && activeImageUrl && (
                  <label className="inline-flex items-center gap-2 text-xs text-text-muted">
                    <span>{t('pdfSign.sizeLabel')}</span>
                    <input
                      type="range"
                      aria-label={t('pdfSign.fullscreenWidthAria')}
                      min={5}
                      max={90}
                      step={1}
                      value={Math.round(widthRatio * 100)}
                      onChange={(e) => setWidthRatio(Number(e.target.value) / 100)}
                      className="w-24 accent-accent"
                    />
                    <span className="w-9 font-mono text-text-primary">
                      {Math.round(widthRatio * 100)}%
                    </span>
                  </label>
                )}
              </div>

              <button
                type="button"
                onClick={toggleFullscreen}
                aria-label={fullscreen ? t('pdfSign.exitFullscreen') : t('pdfSign.fullscreen')}
                aria-pressed={fullscreen}
                title={fullscreen ? t('pdfSign.exitFullscreen') : t('pdfSign.enterFullscreen')}
                className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  fullscreen
                    ? 'border-accent/50 bg-accent-soft text-accent'
                    : 'border-border-default bg-surface-card text-text-primary hover:border-border-strong'
                }`}
              >
                {fullscreen ? (
                  <>
                    <Minimize className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('pdfSign.exitFullscreen')}</span>
                  </>
                ) : (
                  <>
                    <Maximize className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('pdfSign.fullscreen')}</span>
                  </>
                )}
              </button>
            </div>

            <div
              className={
                fullscreen
                  ? 'flex-1 min-h-0 overflow-auto bg-surface-subtle/50 p-3'
                  : ''
              }
            >
              <div
                ref={stageRef}
                onPointerDown={handleStagePointerDown}
                onPointerMove={handleStagePointerMove}
                onPointerUp={handleStagePointerUp}
                onPointerCancel={handleStagePointerUp}
                className={`relative mx-auto w-full ${
                  fullscreen ? 'max-w-3xl' : 'max-w-xl'
                } overflow-hidden rounded-xl border border-border-strong shadow-sm ${
                  activeImageUrl ? 'cursor-crosshair touch-none' : ''
                }`}
              >
                <PdfPageCanvas
                  pdfBytes={pdfFile.bytes}
                  pageNumber={page}
                  fallbackAspect={pageAspect}
                  label={t('pdfSign.pdfPagePreviewAria', { page })}
                />

                {activeImageUrl && (
                  <div
                    role="slider"
                    tabIndex={0}
                    aria-label={t('pdfSign.overlayAria')}
                    aria-valuetext={t('pdfSign.overlayValueText', {
                      x: Math.round(clampedX * 100),
                      y: Math.round(clampedY * 100),
                      width: Math.round(widthRatio * 100),
                    })}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(clampedX * 100)}
                    onKeyDown={handleOverlayKeyDown}
                    style={{
                      left: `${clampedX * 100}%`,
                      top: `${clampedY * 100}%`,
                      width: `${widthRatio * 100}%`,
                    }}
                    className="group absolute cursor-move select-none rounded border-2 border-dashed border-accent bg-accent/5 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <img
                      src={activeImageUrl}
                      alt={t('pdfSign.overlayAlt')}
                      draggable={false}
                      className="pointer-events-none block h-auto w-full"
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -top-6 left-0 inline-flex items-center gap-1 whitespace-nowrap rounded bg-accent px-1.5 py-0.5 font-mono text-[10px] font-semibold text-accent-foreground shadow"
                    >
                      <Move className="h-2.5 w-2.5" />
                      {Math.round(clampedX * 100)}%, {Math.round(clampedY * 100)}%
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {activeImageUrl ? (
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                aria-label={busyAction === 'save' ? t('pdfSign.saving') : t('pdfSign.save')}
                title={busyAction === 'save' ? t('pdfSign.saving') : t('pdfSign.save')}
                disabled={busyAction !== null}
                onClick={() => void handleExportSigned('save')}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl bg-accent text-accent-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-canvas"
              >
                {busyAction === 'save' ? (
                  <OgunLoader size="xs" />
                ) : (
                  <Download className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                aria-label={busyAction === 'share' ? t('pdfSign.sharing') : t('pdfSign.share')}
                title={busyAction === 'share' ? t('pdfSign.sharing') : t('pdfSign.share')}
                disabled={busyAction !== null}
                onClick={() => void handleExportSigned('share')}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-border-default bg-surface-card text-text-primary hover:border-border-strong hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-canvas"
              >
                {busyAction === 'share' ? (
                  <OgunLoader size="xs" />
                ) : (
                  <Share2 className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
              <OpenWithToolMenu
                sourceToolId="pdf-sign"
                dataType="pdf"
                getBinary={renderSignedPdfBytes}
                disabled={!activeImageBytes || busyAction !== null}
              />
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-xl border border-border-default bg-surface-subtle px-3 py-2 text-xs text-text-muted">
              {sigMode === 'upload' ? (
                <Upload className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
              ) : (
                <PenTool className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
              )}
              <span>
                {sigMode === 'upload' ? t('pdfSign.emptyUploadHint') : t('pdfSign.emptyDrawHint')}
              </span>
            </div>
          )}
        </OptionGroup>
      )}
    </>
  );

  return (
    <ToolShell
      tool={TOOL}
      cliCommand={TOOL.cliTemplate({
        page,
        x: clampedX.toFixed(2),
        y: clampedY.toFixed(2),
        width: widthRatio.toFixed(2),
      })}
      inputPanel={inputPanel}
      outputPanel={outputPanel}
    />
  );
}
