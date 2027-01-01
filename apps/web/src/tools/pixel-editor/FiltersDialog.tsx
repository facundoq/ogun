import type { ParseKeys } from 'i18next';
import { SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { applyPixelFilter } from './pixelOps';
import type { Layer, PixelFilterParams, SelectionMask } from './types';

const FILTER_OPTIONS: readonly {
  value: PixelFilterParams['kind'];
  labelKey: ParseKeys<'tools-image'>;
}[] = [
  { value: 'brightness-contrast', labelKey: 'pixelEditor.filters.options.brightnessContrast' },
  { value: 'hsl', labelKey: 'pixelEditor.filters.options.hsl' },
  { value: 'blur', labelKey: 'pixelEditor.filters.options.blur' },
  { value: 'sharpen', labelKey: 'pixelEditor.filters.options.sharpen' },
  { value: 'pixelate', labelKey: 'pixelEditor.filters.options.pixelate' },
  { value: 'posterize', labelKey: 'pixelEditor.filters.options.posterize' },
  { value: 'threshold', labelKey: 'pixelEditor.filters.options.threshold' },
  { value: 'grayscale', labelKey: 'pixelEditor.filters.options.grayscale' },
  { value: 'sepia', labelKey: 'pixelEditor.filters.options.sepia' },
  { value: 'invert', labelKey: 'pixelEditor.filters.options.invert' },
  { value: 'emboss', labelKey: 'pixelEditor.filters.options.emboss' },
  { value: 'edge-detect', labelKey: 'pixelEditor.filters.options.edgeDetect' },
  { value: 'noise', labelKey: 'pixelEditor.filters.options.noise' },
];

const INITIAL_PARAMS: PixelFilterParams = {
  kind: 'brightness-contrast',
  brightness: 0,
  contrast: 0,
  hue: 0,
  saturation: 0,
  lightness: 0,
  radius: 3,
  blockSize: 8,
  levels: 6,
  threshold: 128,
  amount: 45,
};

interface FiltersDialogProps {
  layer: Layer;
  selection: SelectionMask | null;
  onApply: (filteredPixels: Uint8ClampedArray, label: string) => void;
  onClose: () => void;
}

export function FiltersDialog({ layer, selection, onApply, onClose }: FiltersDialogProps) {
  const { t } = useTranslation('tools-image');
  const [params, setParams] = useState<PixelFilterParams>(INITIAL_PARAMS);
  const previewRef = useRef<HTMLCanvasElement | null>(null);
  const srcPixelsRef = useRef<Uint8ClampedArray | null>(null);

  useEffect(() => {
    const ctx = layer.canvas.getContext('2d');
    if (ctx) {
      srcPixelsRef.current = new Uint8ClampedArray(
        ctx.getImageData(0, 0, layer.canvas.width, layer.canvas.height).data,
      );
    }
  }, [layer]);

  useEffect(() => {
    const preview = previewRef.current;
    const src = srcPixelsRef.current;
    if (!preview || !src) return;
    const w = layer.canvas.width;
    const h = layer.canvas.height;
    const filtered = applyPixelFilter(src, w, h, params, selection?.data ?? null);

    const tmp = document.createElement('canvas');
    tmp.width = w;
    tmp.height = h;
    const tctx = tmp.getContext('2d');
    if (!tctx) return;
    const imgData = tctx.createImageData(w, h);
    imgData.data.set(filtered);
    tctx.putImageData(imgData, 0, 0);

    const pctx = preview.getContext('2d');
    if (!pctx) return;
    pctx.clearRect(0, 0, preview.width, preview.height);
    const scale = Math.min(preview.width / w, preview.height / h);
    const dw = w * scale;
    const dh = h * scale;
    pctx.imageSmoothingEnabled = w >= 128;
    pctx.drawImage(tmp, (preview.width - dw) / 2, (preview.height - dh) / 2, dw, dh);
  }, [layer, params, selection]);

  const handleApply = () => {
    const src = srcPixelsRef.current;
    if (!src) return;
    const filtered = applyPixelFilter(
      src,
      layer.canvas.width,
      layer.canvas.height,
      params,
      selection?.data ?? null,
    );
    const match = FILTER_OPTIONS.find((f) => f.value === params.kind);
    const label = match ? t(match.labelKey) : t('pixelEditor.filters.fallbackLabel');
    onApply(filtered, label);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('pixelEditor.filters.dialogAria')}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border-strong bg-surface-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border-default px-4 py-3">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-accent" />
            <h2 className="text-sm font-semibold text-text-primary">
              {t('pixelEditor.filters.heading', { layerName: layer.name })}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('pixelEditor.filters.closeAria')}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-text-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col gap-4 overflow-y-auto p-4">
          <div className="flex flex-wrap gap-1.5">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setParams((p) => ({ ...p, kind: opt.value }))}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  params.kind === opt.value
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border-default bg-surface-subtle text-text-primary hover:border-border-strong'
                }`}
              >
                {t(opt.labelKey)}
              </button>
            ))}
          </div>

          <div className="flex justify-center rounded-xl border border-border-default bg-[repeating-conic-gradient(#d4d4d8_0%_25%,#ffffff_0%_50%)] bg-[length:14px_14px] p-2 dark:bg-[repeating-conic-gradient(#27272a_0%_25%,#18181b_0%_50%)]">
            <canvas ref={previewRef} width={360} height={200} className="max-h-48 max-w-full rounded" />
          </div>

          {/* Per-filter controls */}
          <div className="flex flex-col gap-3">
            {params.kind === 'brightness-contrast' && (
              <>
                <label className="flex items-center gap-3 text-xs text-text-primary">
                  <span className="w-24 text-text-muted">{t('pixelEditor.filters.brightness')}</span>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    value={params.brightness}
                    onChange={(e) => setParams((p) => ({ ...p, brightness: Number(e.target.value) }))}
                    className="flex-1 accent-accent"
                  />
                  <span className="w-10 text-right font-mono">{params.brightness}</span>
                </label>
                <label className="flex items-center gap-3 text-xs text-text-primary">
                  <span className="w-24 text-text-muted">{t('pixelEditor.filters.contrast')}</span>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    value={params.contrast}
                    onChange={(e) => setParams((p) => ({ ...p, contrast: Number(e.target.value) }))}
                    className="flex-1 accent-accent"
                  />
                  <span className="w-10 text-right font-mono">{params.contrast}</span>
                </label>
              </>
            )}

            {params.kind === 'hsl' && (
              <>
                <label className="flex items-center gap-3 text-xs text-text-primary">
                  <span className="w-24 text-text-muted">{t('pixelEditor.filters.hue')}</span>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    value={params.hue}
                    onChange={(e) => setParams((p) => ({ ...p, hue: Number(e.target.value) }))}
                    className="flex-1 accent-accent"
                  />
                  <span className="w-10 text-right font-mono">{params.hue}°</span>
                </label>
                <label className="flex items-center gap-3 text-xs text-text-primary">
                  <span className="w-24 text-text-muted">{t('pixelEditor.filters.saturation')}</span>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    value={params.saturation}
                    onChange={(e) => setParams((p) => ({ ...p, saturation: Number(e.target.value) }))}
                    className="flex-1 accent-accent"
                  />
                  <span className="w-10 text-right font-mono">{params.saturation}</span>
                </label>
                <label className="flex items-center gap-3 text-xs text-text-primary">
                  <span className="w-24 text-text-muted">{t('pixelEditor.filters.lightness')}</span>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    value={params.lightness}
                    onChange={(e) => setParams((p) => ({ ...p, lightness: Number(e.target.value) }))}
                    className="flex-1 accent-accent"
                  />
                  <span className="w-10 text-right font-mono">{params.lightness}</span>
                </label>
              </>
            )}

            {params.kind === 'blur' && (
              <label className="flex items-center gap-3 text-xs text-text-primary">
                <span className="w-24 text-text-muted">{t('pixelEditor.filters.radius')}</span>
                <input
                  type="range"
                  min={1}
                  max={20}
                  value={params.radius}
                  onChange={(e) => setParams((p) => ({ ...p, radius: Number(e.target.value) }))}
                  className="flex-1 accent-accent"
                />
                <span className="w-10 text-right font-mono">{params.radius}px</span>
              </label>
            )}

            {(params.kind === 'sharpen' || params.kind === 'noise') && (
              <label className="flex items-center gap-3 text-xs text-text-primary">
                <span className="w-24 text-text-muted">{t('pixelEditor.filters.strength')}</span>
                <input
                  type="range"
                  min={5}
                  max={100}
                  value={params.amount}
                  onChange={(e) => setParams((p) => ({ ...p, amount: Number(e.target.value) }))}
                  className="flex-1 accent-accent"
                />
                <span className="w-10 text-right font-mono">{params.amount}%</span>
              </label>
            )}

            {params.kind === 'pixelate' && (
              <label className="flex items-center gap-3 text-xs text-text-primary">
                <span className="w-24 text-text-muted">{t('pixelEditor.filters.blockSize')}</span>
                <input
                  type="range"
                  min={2}
                  max={64}
                  value={params.blockSize}
                  onChange={(e) => setParams((p) => ({ ...p, blockSize: Number(e.target.value) }))}
                  className="flex-1 accent-accent"
                />
                <span className="w-10 text-right font-mono">{params.blockSize}px</span>
              </label>
            )}

            {params.kind === 'posterize' && (
              <label className="flex items-center gap-3 text-xs text-text-primary">
                <span className="w-24 text-text-muted">{t('pixelEditor.filters.colorLevels')}</span>
                <input
                  type="range"
                  min={2}
                  max={16}
                  value={params.levels}
                  onChange={(e) => setParams((p) => ({ ...p, levels: Number(e.target.value) }))}
                  className="flex-1 accent-accent"
                />
                <span className="w-10 text-right font-mono">{params.levels}</span>
              </label>
            )}

            {params.kind === 'threshold' && (
              <label className="flex items-center gap-3 text-xs text-text-primary">
                <span className="w-24 text-text-muted">{t('pixelEditor.filters.threshold')}</span>
                <input
                  type="range"
                  min={0}
                  max={255}
                  value={params.threshold}
                  onChange={(e) => setParams((p) => ({ ...p, threshold: Number(e.target.value) }))}
                  className="flex-1 accent-accent"
                />
                <span className="w-10 text-right font-mono">{params.threshold}</span>
              </label>
            )}

            {selection && (
              <p className="text-[11px] text-text-muted">
                {t('pixelEditor.filters.selectionHint')}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border-default px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-9 rounded-xl border border-border-default bg-surface-subtle px-4 text-xs font-medium text-text-primary hover:border-border-strong"
          >
            {t('pixelEditor.filters.cancel')}
          </button>
          <button
            type="button"
            onClick={handleApply}
            className="min-h-9 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-foreground hover:opacity-90"
          >
            {t('pixelEditor.filters.apply')}
          </button>
        </div>
      </div>
    </div>
  );
}
