import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eraser,
  Eye,
  EyeOff,
  FlipHorizontal,
  FlipVertical,
  ImagePlus,
  Layers,
  Lock,
  Merge,
  Plus,
  RotateCw,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BLEND_MODES, type BlendMode, type Layer } from './types';

interface LayersPanelProps {
  layers: Layer[];
  activeLayerId: string;
  renderVersion: number;
  onSelectLayer: (id: string) => void;
  onAddLayer: () => void;
  onDuplicateLayer: (id: string) => void;
  onDeleteLayer: (id: string) => void;
  onMoveLayer: (id: string, direction: 'up' | 'down') => void;
  onToggleVisibility: (id: string) => void;
  onToggleLock: (id: string) => void;
  onRenameLayer: (id: string, name: string) => void;
  onChangeOpacity: (id: string, opacity: number) => void;
  onChangeBlendMode: (id: string, mode: BlendMode) => void;
  onMergeDown: (id: string) => void;
  onFlattenAll: () => void;
  onClearLayer: (id: string) => void;
  onFlipLayer: (id: string, dir: 'horizontal' | 'vertical') => void;
  onRotateLayer90: (id: string) => void;
  onImportImageAsLayer: (file: File) => void;
  onClose?: () => void;
}

function LayerThumbnail({ layer, version }: { layer: Layer; version: number }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const thumb = ref.current;
    if (!thumb) return;
    const ctx = thumb.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, thumb.width, thumb.height);
    const scale = Math.min(thumb.width / layer.canvas.width, thumb.height / layer.canvas.height);
    const dw = layer.canvas.width * scale;
    const dh = layer.canvas.height * scale;
    const dx = (thumb.width - dw) / 2;
    const dy = (thumb.height - dh) / 2;
    ctx.drawImage(layer.canvas, dx, dy, dw, dh);
  }, [layer, version]);

  return (
    <canvas
      ref={ref}
      width={40}
      height={32}
      className="h-8 w-10 shrink-0 rounded-md bg-[repeating-conic-gradient(#d4d4d8_0%_25%,#ffffff_0%_50%)] bg-[length:8px_8px] dark:bg-[repeating-conic-gradient(#3f3f46_0%_25%,#27272a_0%_50%)]"
    />
  );
}

export function LayersPanel({
  layers,
  activeLayerId,
  renderVersion,
  onSelectLayer,
  onAddLayer,
  onDuplicateLayer,
  onDeleteLayer,
  onMoveLayer,
  onToggleVisibility,
  onToggleLock,
  onRenameLayer,
  onChangeOpacity,
  onChangeBlendMode,
  onMergeDown,
  onFlattenAll,
  onClearLayer,
  onFlipLayer,
  onRotateLayer90,
  onImportImageAsLayer,
  onClose,
}: LayersPanelProps) {
  const { t } = useTranslation('tools-image');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const importRef = useRef<HTMLInputElement | null>(null);

  const activeLayer = layers.find((l) => l.id === activeLayerId) ?? layers[layers.length - 1];
  const activeIdx = layers.findIndex((l) => l.id === activeLayer?.id);

  // Display top-most layer first (standard paint/Photoshop order)
  const displayLayers = [...layers].reverse();

  return (
    <aside
      aria-label={t('pixelEditor.layers.panelAria')}
      className="flex h-full w-full flex-col bg-surface-card"
    >
      <div className="flex items-center justify-between gap-2 bg-surface-card px-3 py-2.5">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-accent" aria-hidden="true" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-text-primary">
            {t('pixelEditor.layers.heading', { count: layers.length })}
          </h2>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onAddLayer}
            title={t('pixelEditor.layers.newLayerTitle')}
            aria-label={t('pixelEditor.layers.newLayerAria')}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-surface-subtle/70 text-text-primary hover:bg-surface-subtle hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => importRef.current?.click()}
            title={t('pixelEditor.layers.importImageTitle')}
            aria-label={t('pixelEditor.layers.importImageAria')}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-surface-subtle/70 text-text-primary hover:bg-surface-subtle hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <ImagePlus className="h-4 w-4" />
          </button>
          <input
            ref={importRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onImportImageAsLayer(f);
              e.target.value = '';
            }}
          />
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={t('pixelEditor.layers.closePanelAria')}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Active layer blend mode & opacity */}
      {activeLayer && (
        <div className="flex flex-col gap-2.5 bg-surface-subtle/50 p-3">
          <div className="flex items-center gap-2">
            <label htmlFor="pixel-blend-mode" className="text-[11px] font-medium text-text-muted">
              {t('pixelEditor.layers.blend')}
            </label>
            <select
              id="pixel-blend-mode"
              value={activeLayer.blendMode}
              onChange={(e) => onChangeBlendMode(activeLayer.id, e.target.value as BlendMode)}
              className="min-h-8 flex-1 rounded-lg bg-surface-card px-2 text-xs text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {BLEND_MODES.map((m) => (
                <option key={m.value} value={m.value}>
                  {t(m.labelKey)}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="pixel-layer-opacity" className="text-[11px] font-medium text-text-muted">
              {t('pixelEditor.layers.opacity')}
            </label>
            <input
              id="pixel-layer-opacity"
              type="range"
              min={0}
              max={100}
              value={activeLayer.opacity}
              onChange={(e) => onChangeOpacity(activeLayer.id, Number(e.target.value))}
              className="flex-1 accent-accent"
            />
            <span className="w-9 text-right font-mono text-[11px] tabular-nums text-text-primary">
              {activeLayer.opacity}%
            </span>
          </div>

          {/* Quick active layer transform/utility bar */}
          <div className="flex flex-wrap items-center gap-1 pt-0.5">
            <button
              type="button"
              onClick={() => onFlipLayer(activeLayer.id, 'horizontal')}
              disabled={activeLayer.locked}
              title={t('pixelEditor.layers.flipHTitle')}
              aria-label={t('pixelEditor.layers.flipHTitle')}
              className="inline-flex h-7 items-center gap-1 rounded-md bg-surface-card px-2 text-[11px] text-text-primary hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40"
            >
              <FlipHorizontal className="h-3 w-3" />
              {t('pixelEditor.layers.flipH')}
            </button>
            <button
              type="button"
              onClick={() => onFlipLayer(activeLayer.id, 'vertical')}
              disabled={activeLayer.locked}
              title={t('pixelEditor.layers.flipVTitle')}
              aria-label={t('pixelEditor.layers.flipVTitle')}
              className="inline-flex h-7 items-center gap-1 rounded-md bg-surface-card px-2 text-[11px] text-text-primary hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40"
            >
              <FlipVertical className="h-3 w-3" />
              {t('pixelEditor.layers.flipV')}
            </button>
            <button
              type="button"
              onClick={() => onRotateLayer90(activeLayer.id)}
              disabled={activeLayer.locked}
              title={t('pixelEditor.layers.rotate90Title')}
              aria-label={t('pixelEditor.layers.rotate90Aria')}
              className="inline-flex h-7 items-center gap-1 rounded-md bg-surface-card px-2 text-[11px] text-text-primary hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40"
            >
              <RotateCw className="h-3 w-3" />
              {t('pixelEditor.layers.rotate90')}
            </button>
            <button
              type="button"
              onClick={() => onClearLayer(activeLayer.id)}
              disabled={activeLayer.locked}
              title={t('pixelEditor.layers.clearTitle')}
              aria-label={t('pixelEditor.layers.clearAria')}
              className="inline-flex h-7 items-center gap-1 rounded-md bg-surface-card px-2 text-[11px] text-text-muted hover:bg-surface-subtle hover:text-status-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40"
            >
              <Eraser className="h-3 w-3" />
              {t('pixelEditor.layers.clear')}
            </button>
          </div>
        </div>
      )}

      {/* Layer Stack List */}
      <div className="flex-1 overflow-y-auto p-2">
        <ul className="flex flex-col gap-1.5" role="list">
          {displayLayers.map((layer) => {
            const selected = layer.id === activeLayer?.id;
            const realIdx = layers.findIndex((l) => l.id === layer.id);
            const canMoveUp = realIdx < layers.length - 1;
            const canMoveDown = realIdx > 0;

            return (
              <li
                key={layer.id}
                className={`flex items-center gap-2 rounded-lg px-2 py-1.5 transition-colors ${
                  selected
                    ? 'bg-accent-soft/70'
                    : 'bg-surface-subtle/30 hover:bg-surface-subtle/70'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onToggleVisibility(layer.id)}
                  aria-label={
                    layer.visible
                      ? t('pixelEditor.layers.hideLayerAria', { name: layer.name })
                      : t('pixelEditor.layers.showLayerAria', { name: layer.name })
                  }
                  title={
                    layer.visible
                      ? t('pixelEditor.layers.hideLayerTitle')
                      : t('pixelEditor.layers.showLayerTitle')
                  }
                  className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${
                    layer.visible ? 'text-text-primary' : 'text-text-muted/50'
                  } hover:bg-surface-subtle`}
                >
                  {layer.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                </button>

                <button
                  type="button"
                  onClick={() => onSelectLayer(layer.id)}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  <LayerThumbnail layer={layer} version={renderVersion} />
                  <div className="min-w-0 flex-1">
                    {editingId === layer.id ? (
                      <input
                        type="text"
                        value={draftName}
                        autoFocus
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setDraftName(e.target.value)}
                        onBlur={() => {
                          if (draftName.trim()) onRenameLayer(layer.id, draftName.trim());
                          setEditingId(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            if (draftName.trim()) onRenameLayer(layer.id, draftName.trim());
                            setEditingId(null);
                          } else if (e.key === 'Escape') {
                            setEditingId(null);
                          }
                        }}
                        className="w-full rounded bg-surface-card px-1.5 py-0.5 text-xs text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      />
                    ) : (
                      <p
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setEditingId(layer.id);
                          setDraftName(layer.name);
                        }}
                        title={t('pixelEditor.layers.renameTitle')}
                        className="truncate text-xs font-medium text-text-primary"
                      >
                        {layer.name}
                      </p>
                    )}
                    <p className="font-mono text-[10px] text-text-muted">
                      {t(
                        BLEND_MODES.find((b) => b.value === layer.blendMode)?.labelKey ??
                          'pixelEditor.blendModes.normal',
                      )}{' '}
                      · {layer.opacity}%
                    </p>
                  </div>
                </button>

                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => onMoveLayer(layer.id, 'up')}
                    disabled={!canMoveUp}
                    aria-label={t('pixelEditor.layers.moveUpAria', { name: layer.name })}
                    title={t('pixelEditor.layers.moveUpTitle')}
                    className="inline-flex h-6 w-6 items-center justify-center rounded text-text-muted hover:bg-surface-subtle hover:text-text-primary disabled:opacity-30"
                  >
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onMoveLayer(layer.id, 'down')}
                    disabled={!canMoveDown}
                    aria-label={t('pixelEditor.layers.moveDownAria', { name: layer.name })}
                    title={t('pixelEditor.layers.moveDownTitle')}
                    className="inline-flex h-6 w-6 items-center justify-center rounded text-text-muted hover:bg-surface-subtle hover:text-text-primary disabled:opacity-30"
                  >
                    <ArrowDown className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleLock(layer.id)}
                    aria-label={
                      layer.locked
                        ? t('pixelEditor.layers.unlockAria', { name: layer.name })
                        : t('pixelEditor.layers.lockAria', { name: layer.name })
                    }
                    title={
                      layer.locked
                        ? t('pixelEditor.layers.unlockTitle')
                        : t('pixelEditor.layers.lockTitle')
                    }
                    className={`inline-flex h-6 w-6 items-center justify-center rounded ${
                      layer.locked ? 'text-status-warning' : 'text-text-muted'
                    } hover:bg-surface-subtle`}
                  >
                    {layer.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Bottom Layer Actions */}
      {activeLayer && (
        <div className="flex flex-wrap items-center justify-between gap-1.5 bg-surface-subtle/50 p-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onDuplicateLayer(activeLayer.id)}
              title={t('pixelEditor.layers.duplicateTitle')}
              aria-label={t('pixelEditor.layers.duplicateAria')}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-surface-card px-2 text-xs text-text-primary hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onMergeDown(activeLayer.id)}
              disabled={activeIdx <= 0}
              title={t('pixelEditor.layers.mergeDownTitle')}
              aria-label={t('pixelEditor.layers.mergeDownAria')}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-surface-card px-2 text-xs text-text-primary hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40"
            >
              <Merge className="h-3.5 w-3.5" />
              <span>{t('pixelEditor.layers.merge')}</span>
            </button>
            <button
              type="button"
              onClick={onFlattenAll}
              disabled={layers.length <= 1}
              title={t('pixelEditor.layers.flattenTitle')}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-surface-card px-2 text-xs text-text-primary hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40"
            >
              {t('pixelEditor.layers.flatten')}
            </button>
          </div>
          <button
            type="button"
            onClick={() => onDeleteLayer(activeLayer.id)}
            disabled={layers.length <= 1}
            title={t('pixelEditor.layers.deleteTitle')}
            aria-label={t('pixelEditor.layers.deleteAria')}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-surface-card text-text-muted hover:bg-surface-subtle hover:text-status-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </aside>
  );
}
