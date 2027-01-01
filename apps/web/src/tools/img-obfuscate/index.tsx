import {
  Download,
  Maximize,
  Minimize,
  RotateCcw,
  Share2,
  ShieldAlert,
  Trash2,
  Undo2,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import {
  ErrorBanner,
  FileDropzone,
  OpenWithToolMenu,
  OptionGroup,
  ResultStatBar,
  SegmentedControl,
  SliderField,
  ToggleField,
  ToolShell,
  useTheme,
  type LoadedFile,
} from '../../components/ui';
import { normalizeImageInput } from '../../engines/imageCodecs';
import { saveFile, shareFile, useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';
import { useWorkflowStepOutput } from '../../workflows';
import {
  getRegionHandles,
  hitTestRegion,
  moveRect,
  normalizeRect,
  renderObfuscatedCanvas,
  resizeRect,
  type NormalizedRect,
  type RedactionRegion,
  type RedactionStyle,
  type ResizeHandle,
  type WatermarkSettings,
} from './obfuscateCanvas';

const TOOL = getToolById('img-obfuscate');

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

type PointerInteraction =
  | { mode: 'create'; startPt: { x: number; y: number } }
  | { mode: 'move'; regionId: string; startPt: { x: number; y: number }; initialRect: NormalizedRect }
  | {
      mode: 'resize';
      regionId: string;
      handle: ResizeHandle;
      startPt: { x: number; y: number };
      initialRect: NormalizedRect;
    };

function cursorForHandle(handle: ResizeHandle): string {
  if (handle === 'nw' || handle === 'se') return 'nwse-resize';
  if (handle === 'ne' || handle === 'sw') return 'nesw-resize';
  if (handle === 'n' || handle === 's') return 'ns-resize';
  return 'ew-resize';
}

export default function ImgObfuscateTool() {
  const { t } = useTranslation('tools-image');
  const { fullscreen, toggleFullscreen } = useTheme();
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [loadedImg, setLoadedImg] = useState<HTMLImageElement | null>(null);
  const [regions, setRegions] = useState<RedactionRegion[]>([]);
  const [selectedRegionId, setSelectedRegionId] = useState<string | null>(null);
  const [hoverCursor, setHoverCursor] = useState<string>('crosshair');
  const [activeStyle, setActiveStyle] = useState<RedactionStyle>('pixelate');
  const [blurStrength, setBlurStrength] = useState(18);
  const [pixelSize, setPixelSize] = useState(16);
  const [exportFormat, setExportFormat] = useState<'png' | 'jpeg'>('png');
  const [watermark, setWatermark] = useState<WatermarkSettings>(() => ({
    enabled: true,
    text: t('imgObfuscate.watermark.defaultText', { date: todayIso() }),
    mode: 'tiled',
    opacity: 0.24,
    fontSize: 30,
    angleDeg: -30,
    spacing: 1.6,
    color: '#DC2626',
  }));
  const [draftRect, setDraftRect] = useState<NormalizedRect | null>(null);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const interactionRef = useRef<PointerInteraction | null>(null);

  useToolHandoff('img-obfuscate', {
    onFiles: (incoming) => {
      if (incoming[0]) {
        setFile(incoming[0]);
        setRegions([]);
        setSelectedRegionId(null);
        setError(null);
      }
    },
  });

  // Decode uploaded image (including HEIC/JXL) into HTMLImageElement
  useEffect(() => {
    if (!file) {
      setLoadedImg(null);
      return;
    }
    let cancelled = false;
    let objectUrl: string | null = null;

    void normalizeImageInput(file.bytes, file.name, file.type)
      .then((norm) => {
        if (cancelled) return;
        const copy = new Uint8Array(norm.bytes.byteLength);
        copy.set(norm.bytes);
        objectUrl = URL.createObjectURL(new Blob([copy.buffer], { type: norm.mimeType }));
        const img = new Image();
        img.onload = () => {
          if (!cancelled) {
            setLoadedImg(img);
            setError(null);
          }
        };
        img.onerror = () => {
          if (!cancelled) {
            setLoadedImg(null);
            setError(new Error(t('imgObfuscate.errors.decodeFailed')));
          }
        };
        img.src = objectUrl;
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadedImg(null);
          setError(err);
        }
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  // Redraw preview canvas whenever image, regions, or watermark settings change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !loadedImg) return;
    const w = loadedImg.naturalWidth || loadedImg.width;
    const h = loadedImg.naturalHeight || loadedImg.height;
    if (w <= 0 || h <= 0) return;

    canvas.width = w;
    canvas.height = h;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }
    if (!ctx) return;

    renderObfuscatedCanvas(ctx, loadedImg, w, h, regions, watermark);

    // Draw interactive region outlines and resize handles on preview only (not baked into export)
    const strokePx = Math.max(2, Math.round(Math.max(w, h) / 350));
    const handleSize = Math.max(8, Math.round(Math.max(w, h) / 90));

    for (const r of regions) {
      const isSelected = r.id === selectedRegionId;
      ctx.save();
      ctx.strokeStyle = '#EA580C';
      ctx.lineWidth = isSelected ? strokePx + 1 : strokePx;
      if (!isSelected) {
        ctx.setLineDash([6, 4]);
      }
      ctx.strokeRect(r.x * w, r.y * h, r.w * w, r.h * h);
      ctx.restore();

      if (isSelected) {
        const handles = getRegionHandles(r);
        ctx.save();
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#EA580C';
        ctx.lineWidth = strokePx;
        for (const pt of Object.values(handles)) {
          ctx.fillRect(
            pt.x * w - handleSize / 2,
            pt.y * h - handleSize / 2,
            handleSize,
            handleSize,
          );
          ctx.strokeRect(
            pt.x * w - handleSize / 2,
            pt.y * h - handleSize / 2,
            handleSize,
            handleSize,
          );
        }
        ctx.restore();
      }
    }

    // Draw active drag selection outline on preview only (not baked into export)
    if (draftRect && draftRect.w > 0.002 && draftRect.h > 0.002) {
      ctx.save();
      ctx.strokeStyle = '#EA580C';
      ctx.fillStyle = 'rgba(234, 88, 12, 0.18)';
      ctx.lineWidth = strokePx;
      ctx.setLineDash([8, 6]);
      ctx.fillRect(draftRect.x * w, draftRect.y * h, draftRect.w * w, draftRect.h * h);
      ctx.strokeRect(draftRect.x * w, draftRect.y * h, draftRect.w * w, draftRect.h * h);
      ctx.restore();
    }
  }, [loadedImg, regions, selectedRegionId, watermark, draftRect]);

  const getNormalizedPoint = (e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!loadedImg) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const pt = getNormalizedPoint(e);
    const hit = hitTestRegion(pt, regions, selectedRegionId);

    if (hit.mode === 'resize') {
      const target = regions.find((r) => r.id === hit.regionId);
      if (target) {
        setSelectedRegionId(target.id);
        setHoverCursor(cursorForHandle(hit.handle));
        interactionRef.current = {
          mode: 'resize',
          regionId: target.id,
          handle: hit.handle,
          startPt: pt,
          initialRect: { x: target.x, y: target.y, w: target.w, h: target.h },
        };
        return;
      }
    }

    if (hit.mode === 'move') {
      const target = regions.find((r) => r.id === hit.regionId);
      if (target) {
        setSelectedRegionId(target.id);
        setHoverCursor('move');
        interactionRef.current = {
          mode: 'move',
          regionId: target.id,
          startPt: pt,
          initialRect: { x: target.x, y: target.y, w: target.w, h: target.h },
        };
        return;
      }
    }

    setSelectedRegionId(null);
    setHoverCursor('crosshair');
    interactionRef.current = { mode: 'create', startPt: pt };
    setDraftRect({ x: pt.x, y: pt.y, w: 0, h: 0 });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const interaction = interactionRef.current;
    const pt = getNormalizedPoint(e);

    if (!interaction) {
      const hit = hitTestRegion(pt, regions, selectedRegionId);
      if (hit.mode === 'resize') {
        setHoverCursor(cursorForHandle(hit.handle));
      } else if (hit.mode === 'move') {
        setHoverCursor('move');
      } else {
        setHoverCursor('crosshair');
      }
      return;
    }

    const dx = pt.x - interaction.startPt.x;
    const dy = pt.y - interaction.startPt.y;

    if (interaction.mode === 'move') {
      const nextRect = moveRect(interaction.initialRect, dx, dy);
      setRegions((prev) =>
        prev.map((r) => (r.id === interaction.regionId ? { ...r, ...nextRect } : r)),
      );
      return;
    }

    if (interaction.mode === 'resize') {
      const nextRect = resizeRect(interaction.initialRect, interaction.handle, dx, dy);
      setRegions((prev) =>
        prev.map((r) => (r.id === interaction.regionId ? { ...r, ...nextRect } : r)),
      );
      return;
    }

    setDraftRect(normalizeRect(interaction.startPt.x, interaction.startPt.y, pt.x, pt.y));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const interaction = interactionRef.current;
    if (!interaction) return;
    interactionRef.current = null;
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
    }
    if (interaction.mode === 'create') {
      const pt = getNormalizedPoint(e);
      const rect = normalizeRect(interaction.startPt.x, interaction.startPt.y, pt.x, pt.y);
      setDraftRect(null);
      if (rect.w >= 0.01 && rect.h >= 0.01) {
        const newId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        setRegions((prev) => [
          ...prev,
          {
            id: newId,
            ...rect,
            style: activeStyle,
            strength: activeStyle === 'pixelate' ? pixelSize : blurStrength,
          },
        ]);
        setSelectedRegionId(newId);
      } else {
        setSelectedRegionId(null);
      }
    }
  };

  const handleStyleChange = (style: RedactionStyle) => {
    setActiveStyle(style);
    if (selectedRegionId) {
      const strength = style === 'pixelate' ? pixelSize : blurStrength;
      setRegions((prev) =>
        prev.map((r) => (r.id === selectedRegionId ? { ...r, style, strength } : r)),
      );
    }
  };

  const handlePixelSizeChange = (val: number) => {
    setPixelSize(val);
    if (selectedRegionId) {
      setRegions((prev) =>
        prev.map((r) =>
          r.id === selectedRegionId && r.style === 'pixelate' ? { ...r, strength: val } : r,
        ),
      );
    }
  };

  const handleBlurStrengthChange = (val: number) => {
    setBlurStrength(val);
    if (selectedRegionId) {
      setRegions((prev) =>
        prev.map((r) =>
          r.id === selectedRegionId && r.style === 'blur' ? { ...r, strength: val } : r,
        ),
      );
    }
  };

  const renderCleanExportBytes = useCallback(async (): Promise<{
    bytes: Uint8Array;
    filename: string;
    mimeType: string;
  } | null> => {
    if (!loadedImg) return null;
    const w = loadedImg.naturalWidth || loadedImg.width;
    const h = loadedImg.naturalHeight || loadedImg.height;
    const outCanvas = document.createElement('canvas');
    outCanvas.width = w;
    outCanvas.height = h;
    const ctx = outCanvas.getContext('2d');
    if (!ctx) throw new Error(t('imgObfuscate.errors.canvasUnavailable'));
    if (exportFormat === 'jpeg') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
    }
    renderObfuscatedCanvas(ctx, loadedImg, w, h, regions, watermark);

    const mimeType = exportFormat === 'jpeg' ? 'image/jpeg' : 'image/png';
    const blob = await new Promise<Blob | null>((resolve) =>
      outCanvas.toBlob(resolve, mimeType, exportFormat === 'jpeg' ? 0.92 : undefined),
    );
    if (!blob) throw new Error(t('imgObfuscate.errors.encodeFailed'));
    const stem = file?.name.replace(/^.*[\\/]/, '').replace(/\.[^./\\]+$/, '') || 'id-document';
    const ext = exportFormat === 'jpeg' ? 'jpg' : 'png';
    return {
      bytes: new Uint8Array(await blob.arrayBuffer()),
      filename: `${stem}_obfuscated.${ext}`,
      mimeType,
    };
  }, [loadedImg, regions, watermark, exportFormat, file]);

  useWorkflowStepOutput('img-obfuscate', async () => {
    const out = await renderCleanExportBytes();
    if (!out) return null;
    return {
      kind: 'file',
      dataType: 'image',
      file: {
        name: out.filename,
        size: out.bytes.byteLength,
        type: out.mimeType,
        bytes: out.bytes,
      },
    };
  });

  const handleExport = async (mode: 'save' | 'share') => {
    setExporting(true);
    setError(null);
    try {
      const out = await renderCleanExportBytes();
      if (!out) return;
      if (mode === 'share') {
        await shareFile(out.bytes, out.filename, out.mimeType);
      } else {
        await saveFile(out.bytes, out.filename, out.mimeType);
      }
    } catch (err) {
      setError(err);
    } finally {
      setExporting(false);
    }
  };

  const watermarkPresets = [
    {
      label: t('imgObfuscate.presets.bankLabel'),
      build: () => t('imgObfuscate.presets.bankText', { date: todayIso() }),
    },
    {
      label: t('imgObfuscate.presets.rentalLabel'),
      build: () => t('imgObfuscate.presets.rentalText', { date: todayIso() }),
    },
    {
      label: t('imgObfuscate.presets.hrLabel'),
      build: () => t('imgObfuscate.presets.hrText', { date: todayIso() }),
    },
    {
      label: t('imgObfuscate.presets.copyOnlyLabel'),
      build: () => t('imgObfuscate.presets.copyOnlyText', { date: todayIso() }),
    },
  ];

  const imgWidth = loadedImg ? loadedImg.naturalWidth || loadedImg.width : 0;
  const imgHeight = loadedImg ? loadedImg.naturalHeight || loadedImg.height : 0;

  return (
    <ToolShell
      tool={TOOL}
      layout="stacked"
      cliCommand={TOOL.cliTemplate()}
      inputPanel={
        <>
          <OptionGroup
            title={t('imgObfuscate.source.title')}
            info={t('imgObfuscate.source.info')}
          >
            <FileDropzone
              accept="image/*,.heic,.heif,.jxl"
              label={t('imgObfuscate.source.dropzone')}
              file={file}
              onFile={(loaded) => {
                setFile(loaded);
                setRegions([]);
                setSelectedRegionId(null);
                setError(null);
              }}
              onClear={() => {
                setFile(null);
                setLoadedImg(null);
                setRegions([]);
                setSelectedRegionId(null);
                setError(null);
              }}
            />
          </OptionGroup>

          <OptionGroup
            title={t('imgObfuscate.watermark.title')}
            description={t('imgObfuscate.watermark.description')}
          >
            <ToggleField
              label={t('imgObfuscate.watermark.enable')}
              checked={watermark.enabled}
              onChange={(enabled) => setWatermark((w) => ({ ...w, enabled }))}
            />

            {watermark.enabled && (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {watermarkPresets.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        setWatermark((w) => ({ ...w, text: preset.build(), enabled: true }))
                      }
                      className="min-h-8 rounded-lg border border-border-default bg-surface-subtle px-2.5 text-xs font-medium text-text-primary hover:border-accent"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <input
                  type="text"
                  aria-label={t('imgObfuscate.watermark.customTextAria')}
                  value={watermark.text}
                  onChange={(e) => setWatermark((w) => ({ ...w, text: e.target.value }))}
                  placeholder={t('imgObfuscate.watermark.customTextPlaceholder')}
                  className="min-h-11 w-full rounded-xl border border-border-default bg-surface-subtle px-3 text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
                />

                <SegmentedControl
                  label={t('imgObfuscate.watermark.patternLabel')}
                  options={[
                    { value: 'tiled', label: t('imgObfuscate.watermark.patternTiled') },
                    { value: 'center', label: t('imgObfuscate.watermark.patternCenter') },
                  ]}
                  value={watermark.mode}
                  onChange={(mode) => setWatermark((w) => ({ ...w, mode }))}
                />

                <SliderField
                  label={t('imgObfuscate.watermark.opacity')}
                  value={Math.round(watermark.opacity * 100)}
                  min={5}
                  max={75}
                  step={1}
                  defaultValue={24}
                  unit="%"
                  onChange={(pct) => setWatermark((w) => ({ ...w, opacity: pct / 100 }))}
                />

                <SliderField
                  label={t('imgObfuscate.watermark.textSize')}
                  value={watermark.fontSize}
                  min={14}
                  max={72}
                  step={2}
                  defaultValue={30}
                  unit="px"
                  onChange={(fontSize) => setWatermark((w) => ({ ...w, fontSize }))}
                />

                <SliderField
                  label={t('imgObfuscate.watermark.angle')}
                  value={watermark.angleDeg}
                  min={-60}
                  max={60}
                  step={5}
                  defaultValue={-30}
                  unit="°"
                  onChange={(angleDeg) => setWatermark((w) => ({ ...w, angleDeg }))}
                />

                {watermark.mode === 'tiled' && (
                  <SliderField
                    label={t('imgObfuscate.watermark.tileSpacing')}
                    value={watermark.spacing}
                    min={1}
                    max={3.5}
                    step={0.25}
                    defaultValue={1.6}
                    unit="×"
                    onChange={(spacing) => setWatermark((w) => ({ ...w, spacing }))}
                  />
                )}

                <div className="flex items-center gap-3">
                  <input
                    type="color"
                    aria-label={t('imgObfuscate.watermark.colorAria')}
                    value={watermark.color}
                    onChange={(e) =>
                      setWatermark((w) => ({ ...w, color: e.target.value.toUpperCase() }))
                    }
                    className="h-10 w-12 cursor-pointer rounded-xl border border-border-default bg-surface-subtle p-1"
                  />
                  <input
                    type="text"
                    aria-label={t('imgObfuscate.watermark.hexColorAria')}
                    value={watermark.color}
                    onChange={(e) => setWatermark((w) => ({ ...w, color: e.target.value }))}
                    className="min-h-10 flex-1 rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-xs text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
                  />
                </div>
              </>
            )}
          </OptionGroup>

          {loadedImg && (
            <OptionGroup
              title={t('imgObfuscate.preview.title')}
              description={t('imgObfuscate.preview.description')}
            >
              <div
                data-testid="img-obfuscate-preview-shell"
                className={
                  fullscreen
                    ? 'fixed inset-0 z-40 flex flex-col bg-surface-canvas pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]'
                    : 'flex flex-col gap-2'
                }
              >
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 ${
                    fullscreen
                      ? 'shrink-0 border-b border-border-default bg-surface-card px-3 py-2'
                      : 'justify-end'
                  }`}
                >
                  {fullscreen && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          ['pixelate', t('imgObfuscate.styles.pixelate')],
                          ['blur', t('imgObfuscate.styles.blur')],
                          ['solid', t('imgObfuscate.styles.solid')],
                        ] as const
                      ).map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={activeStyle === value}
                          onClick={() => handleStyleChange(value)}
                          className={`inline-flex min-h-8 items-center rounded-lg border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                            activeStyle === value
                              ? 'border-accent/50 bg-accent-soft text-accent'
                              : 'border-border-default bg-surface-subtle text-text-primary hover:border-border-strong'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                      {regions.length > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setRegions((prev) => {
                                const removed = prev[prev.length - 1];
                                if (removed && removed.id === selectedRegionId) {
                                  setSelectedRegionId(null);
                                }
                                return prev.slice(0, -1);
                              });
                            }}
                            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border-default bg-surface-subtle px-2.5 text-xs font-medium text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                          >
                            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                            {t('imgObfuscate.actions.undo')}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRegions([]);
                              setSelectedRegionId(null);
                            }}
                            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border-default bg-surface-subtle px-2.5 text-xs font-medium text-text-muted hover:text-status-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                          >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            {t('imgObfuscate.actions.clearAll')}
                          </button>
                        </>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={toggleFullscreen}
                    aria-label={
                      fullscreen
                        ? t('imgObfuscate.preview.exitFullscreen')
                        : t('imgObfuscate.preview.fullscreen')
                    }
                    aria-pressed={fullscreen}
                    title={
                      fullscreen
                        ? t('imgObfuscate.preview.exitFullscreen')
                        : t('imgObfuscate.preview.enterFullscreen')
                    }
                    className={`inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      fullscreen
                        ? 'border-accent/50 bg-accent-soft text-accent'
                        : 'border-border-default bg-surface-subtle text-text-primary hover:border-border-strong'
                    }`}
                  >
                    {fullscreen ? (
                      <>
                        <Minimize className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('imgObfuscate.preview.exitFullscreen')}</span>
                      </>
                    ) : (
                      <>
                        <Maximize className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('imgObfuscate.preview.fullscreen')}</span>
                      </>
                    )}
                  </button>
                </div>

                <div
                  className={
                    fullscreen
                      ? 'flex flex-1 min-h-0 items-center justify-center overflow-auto bg-surface-subtle/50 p-2'
                      : 'flex items-center justify-center overflow-hidden rounded-xl border border-border-default bg-surface-subtle/50 p-2'
                  }
                >
                  <canvas
                    ref={canvasRef}
                    role="img"
                    aria-label={t('imgObfuscate.preview.canvasAria')}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    style={{ cursor: hoverCursor }}
                    className={`touch-none rounded-lg shadow-xs ${
                      fullscreen ? 'max-h-full max-w-full' : 'max-h-[65vh] max-w-full'
                    }`}
                  />
                </div>
              </div>
            </OptionGroup>
          )}

          <OptionGroup
            title={t('imgObfuscate.redaction.title')}
            description={t('imgObfuscate.redaction.description')}
          >
            {regions.length > 0 && (
              <div className="flex flex-col gap-2 pb-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-text-muted">
                    {t('imgObfuscate.redaction.areasHeading', { count: regions.length })}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setRegions((prev) => {
                          const removed = prev[prev.length - 1];
                          if (removed && removed.id === selectedRegionId) {
                            setSelectedRegionId(null);
                          }
                          return prev.slice(0, -1);
                        });
                      }}
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border-default bg-surface-subtle px-2.5 text-xs font-medium text-text-primary hover:border-border-strong"
                    >
                      <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('imgObfuscate.actions.undo')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRegions([]);
                        setSelectedRegionId(null);
                      }}
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border-default bg-surface-subtle px-2.5 text-xs font-medium text-text-muted hover:text-status-danger"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('imgObfuscate.actions.clearAll')}
                    </button>
                  </div>
                </div>
                <ul className="max-h-36 overflow-auto flex flex-col gap-1 font-mono text-[11px]">
                  {regions.map((r, idx) => (
                    <li
                      key={r.id}
                      className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 ${
                        r.id === selectedRegionId
                          ? 'border-accent bg-accent-soft/40'
                          : 'border-border-default bg-surface-subtle'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedRegionId(r.id);
                          setActiveStyle(r.style);
                          if (r.style === 'pixelate') setPixelSize(r.strength);
                          else if (r.style === 'blur') setBlurStrength(r.strength);
                        }}
                        className="flex-1 text-left text-text-primary"
                      >
                        #{idx + 1} · {r.style} ({Math.round(r.w * 100)}%×{Math.round(r.h * 100)}%)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (r.id === selectedRegionId) setSelectedRegionId(null);
                          setRegions((prev) => prev.filter((item) => item.id !== r.id));
                        }}
                        aria-label={t('imgObfuscate.redaction.removeAreaAria', { index: idx + 1 })}
                        className="text-text-muted hover:text-status-danger"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <SegmentedControl
              label={t('imgObfuscate.redaction.styleLabel')}
              options={[
                { value: 'pixelate', label: t('imgObfuscate.styles.pixelate') },
                { value: 'blur', label: t('imgObfuscate.styles.blur') },
                { value: 'solid', label: t('imgObfuscate.styles.solid') },
              ]}
              value={activeStyle}
              onChange={handleStyleChange}
            />

            {activeStyle === 'pixelate' && (
              <SliderField
                label={t('imgObfuscate.redaction.mosaicBlockSize')}
                value={pixelSize}
                min={6}
                max={36}
                step={2}
                defaultValue={16}
                unit="px"
                onChange={handlePixelSizeChange}
              />
            )}

            {activeStyle === 'blur' && (
              <SliderField
                label={t('imgObfuscate.redaction.blurStrength')}
                value={blurStrength}
                min={6}
                max={42}
                step={2}
                defaultValue={18}
                unit="px"
                onChange={handleBlurStrengthChange}
              />
            )}
          </OptionGroup>

          <OptionGroup title={t('imgObfuscate.export.title')}>
            <SegmentedControl
              label={t('imgObfuscate.export.outputFormat')}
              options={[
                { value: 'png', label: t('imgObfuscate.export.pngLossless') },
                { value: 'jpeg', label: t('imgObfuscate.export.jpgCompact') },
              ]}
              value={exportFormat}
              onChange={setExportFormat}
            />
          </OptionGroup>
        </>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />

          {loadedImg && (
            <>
              <ResultStatBar
                items={[
                  { label: t('imgObfuscate.stats.dimensions'), value: `${imgWidth}×${imgHeight}` },
                  {
                    label: t('imgObfuscate.stats.redactedAreas'),
                    value: String(regions.length),
                    tone: regions.length > 0 ? 'success' : 'default',
                  },
                  {
                    label: t('imgObfuscate.stats.watermark'),
                    value:
                      watermark.enabled && watermark.text.trim()
                        ? t('imgObfuscate.stats.watermarkActive')
                        : t('imgObfuscate.stats.watermarkOff'),
                  },
                  {
                    label: t('imgObfuscate.stats.metadata'),
                    value: t('imgObfuscate.stats.exifStripped'),
                    tone: 'success',
                  },
                ]}
              />

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  aria-label={
                    exporting
                      ? t('imgObfuscate.export.exporting')
                      : t('imgObfuscate.export.saveFormat', {
                          format: exportFormat.toUpperCase(),
                        })
                  }
                  title={
                    exporting
                      ? t('imgObfuscate.export.exporting')
                      : t('imgObfuscate.export.saveFormat', {
                          format: exportFormat.toUpperCase(),
                        })
                  }
                  disabled={exporting}
                  onClick={() => void handleExport('save')}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl bg-accent text-accent-foreground hover:opacity-90 disabled:opacity-50"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={t('imgObfuscate.export.share')}
                  title={t('imgObfuscate.export.share')}
                  disabled={exporting}
                  onClick={() => void handleExport('share')}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-border-default bg-surface-card text-text-primary hover:border-border-strong disabled:opacity-50"
                >
                  <Share2 className="h-4 w-4 text-accent" aria-hidden="true" />
                </button>
                <OpenWithToolMenu
                  sourceToolId="img-obfuscate"
                  dataType="image"
                  getBinary={renderCleanExportBytes}
                  disabled={exporting}
                />
              </div>

              <div className="flex items-start gap-2 rounded-xl border border-border-default bg-surface-subtle/60 px-3.5 py-2.5 text-xs text-text-muted">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                <span>
                  <Trans
                    ns="tools-image"
                    i18nKey="imgObfuscate.output.securityTip"
                    components={{
                      pixelate: <strong />,
                      solid: <strong />,
                    }}
                  />
                </span>
              </div>
            </>
          )}
        </>
      }
    />
  );
}
