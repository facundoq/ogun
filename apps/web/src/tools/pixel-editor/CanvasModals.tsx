import { Download, FilePlus2, FolderOpen, Save, Share2, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CANVAS_PRESETS,
  type AnchorPosition,
  type CanvasBackground,
  type ResizeInterpolation,
} from './types';

export type ActiveModal = 'new' | 'resize-image' | 'resize-canvas' | 'export' | null;

const ANCHORS: readonly AnchorPosition[] = [
  'top-left',
  'top-center',
  'top-right',
  'middle-left',
  'center',
  'middle-right',
  'bottom-left',
  'bottom-center',
  'bottom-right',
];

interface CanvasModalsProps {
  modal: ActiveModal;
  width: number;
  height: number;
  onClose: () => void;
  onCreateNew: (w: number, h: number, bg: CanvasBackground, customColor: string) => void;
  onResizeImage: (w: number, h: number, interp: ResizeInterpolation) => void;
  onResizeCanvas: (w: number, h: number, anchor: AnchorPosition) => void;
  onExportImage: (format: 'png' | 'jpeg' | 'webp', quality: number, share: boolean) => Promise<void>;
  onSaveProject: () => void;
  onLoadProjectFile: (file: File) => void;
}

export function CanvasModals({
  modal,
  width,
  height,
  onClose,
  onCreateNew,
  onResizeImage,
  onResizeCanvas,
  onExportImage,
  onSaveProject,
  onLoadProjectFile,
}: CanvasModalsProps) {
  const { t } = useTranslation('tools-image');
  const [newW, setNewW] = useState(width);
  const [newH, setNewH] = useState(height);
  const [newBg, setNewBg] = useState<CanvasBackground>('white');
  const [customBg, setCustomBg] = useState('#18181B');

  const [resW, setResW] = useState(width);
  const [resH, setResH] = useState(height);
  const [lockAspect, setLockAspect] = useState(true);
  const [interp, setInterp] = useState<ResizeInterpolation>('smooth');
  const [anchor, setAnchor] = useState<AnchorPosition>('center');

  const [exportFmt, setExportFmt] = useState<'png' | 'jpeg' | 'webp'>('png');
  const [exportQuality, setExportQuality] = useState(92);
  const [exporting, setExporting] = useState(false);

  if (!modal) return null;

  const clampDim = (v: number) => Math.max(4, Math.min(4096, Math.round(v) || 1));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={
        modal === 'new'
          ? t('pixelEditor.modals.ariaNew')
          : modal === 'resize-image'
            ? t('pixelEditor.modals.ariaResizeImage')
            : modal === 'resize-canvas'
              ? t('pixelEditor.modals.ariaResizeCanvas')
              : t('pixelEditor.modals.ariaExport')
      }
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-border-strong bg-surface-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border-default px-4 py-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-text-primary">
            {modal === 'new' && (
              <>
                <FilePlus2 className="h-4 w-4 text-accent" />
                {t('pixelEditor.modals.titleNew')}
              </>
            )}
            {modal === 'resize-image' && t('pixelEditor.modals.titleResizeImage')}
            {modal === 'resize-canvas' && t('pixelEditor.modals.titleResizeCanvas')}
            {modal === 'export' && (
              <>
                <Download className="h-4 w-4 text-accent" />
                {t('pixelEditor.modals.titleExport')}
              </>
            )}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('pixelEditor.modals.closeAria')}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-text-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col gap-4 p-4">
          {modal === 'new' && (
            <>
              <div className="flex flex-wrap gap-1.5">
                {CANVAS_PRESETS.map((p) => (
                  <button
                    key={p.labelKey}
                    type="button"
                    onClick={() => {
                      setNewW(p.width);
                      setNewH(p.height);
                    }}
                    className="rounded-lg border border-border-default bg-surface-subtle px-2.5 py-1 text-[11px] font-medium text-text-primary hover:border-accent"
                  >
                    {t(p.labelKey)}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1 text-xs text-text-muted">
                  {t('pixelEditor.modals.widthPx')}
                  <input
                    type="number"
                    min={4}
                    max={4096}
                    value={newW}
                    onChange={(e) => setNewW(Number(e.target.value))}
                    className="min-h-9 rounded-lg border border-border-default bg-surface-subtle px-3 font-mono text-sm text-text-primary"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs text-text-muted">
                  {t('pixelEditor.modals.heightPx')}
                  <input
                    type="number"
                    min={4}
                    max={4096}
                    value={newH}
                    onChange={(e) => setNewH(Number(e.target.value))}
                    className="min-h-9 rounded-lg border border-border-default bg-surface-subtle px-3 font-mono text-sm text-text-primary"
                  />
                </label>
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-xs text-text-muted">{t('pixelEditor.modals.background')}</span>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['white', 'transparent', 'black', 'custom'] as const).map((bg) => (
                    <button
                      key={bg}
                      type="button"
                      onClick={() => setNewBg(bg)}
                      className={`min-h-9 rounded-lg border text-xs font-medium capitalize ${
                        newBg === bg
                          ? 'border-accent bg-accent-soft text-accent'
                          : 'border-border-default bg-surface-subtle text-text-primary'
                      }`}
                    >
                      {t(`pixelEditor.backgrounds.${bg}`)}
                    </button>
                  ))}
                </div>
                {newBg === 'custom' && (
                  <input
                    type="color"
                    aria-label={t('pixelEditor.modals.customBgAria')}
                    value={customBg}
                    onChange={(e) => setCustomBg(e.target.value)}
                    className="mt-1 h-9 w-24 cursor-pointer rounded border border-border-default bg-transparent"
                  />
                )}
              </div>
            </>
          )}

          {(modal === 'resize-image' || modal === 'resize-canvas') && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1 text-xs text-text-muted">
                  {t('pixelEditor.modals.widthPx')}
                  <input
                    type="number"
                    min={4}
                    max={4096}
                    value={resW}
                    onChange={(e) => {
                      const nextW = Number(e.target.value);
                      setResW(nextW);
                      if (modal === 'resize-image' && lockAspect && width > 0) {
                        setResH(Math.max(4, Math.round((nextW * height) / width)));
                      }
                    }}
                    className="min-h-9 rounded-lg border border-border-default bg-surface-subtle px-3 font-mono text-sm text-text-primary"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs text-text-muted">
                  {t('pixelEditor.modals.heightPx')}
                  <input
                    type="number"
                    min={4}
                    max={4096}
                    value={resH}
                    onChange={(e) => {
                      const nextH = Number(e.target.value);
                      setResH(nextH);
                      if (modal === 'resize-image' && lockAspect && height > 0) {
                        setResW(Math.max(4, Math.round((nextH * width) / height)));
                      }
                    }}
                    className="min-h-9 rounded-lg border border-border-default bg-surface-subtle px-3 font-mono text-sm text-text-primary"
                  />
                </label>
              </div>

              {modal === 'resize-image' ? (
                <>
                  <label className="inline-flex items-center gap-2 text-xs text-text-primary">
                    <input
                      type="checkbox"
                      checked={lockAspect}
                      onChange={(e) => setLockAspect(e.target.checked)}
                      className="accent-accent"
                    />
                    {t('pixelEditor.modals.lockAspectRatio')}
                  </label>
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs text-text-muted">{t('pixelEditor.modals.resampling')}</span>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setInterp('smooth')}
                        className={`min-h-9 rounded-lg border text-xs font-medium ${
                          interp === 'smooth'
                            ? 'border-accent bg-accent-soft text-accent'
                            : 'border-border-default bg-surface-subtle text-text-primary'
                        }`}
                      >
                        {t('pixelEditor.modals.smoothBilinear')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setInterp('pixelated')}
                        className={`min-h-9 rounded-lg border text-xs font-medium ${
                          interp === 'pixelated'
                            ? 'border-accent bg-accent-soft text-accent'
                            : 'border-border-default bg-surface-subtle text-text-primary'
                        }`}
                      >
                        {t('pixelEditor.modals.nearestNeighbor')}
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs text-text-muted">{t('pixelEditor.modals.anchorPosition')}</span>
                  <div className="grid w-36 grid-cols-3 gap-1.5">
                    {ANCHORS.map((a) => (
                      <button
                        key={a}
                        type="button"
                        onClick={() => setAnchor(a)}
                        aria-label={t('pixelEditor.modals.anchorAria', { anchor: a })}
                        className={`h-9 rounded-lg border text-[10px] font-mono ${
                          anchor === a
                            ? 'border-accent bg-accent text-accent-foreground'
                            : 'border-border-default bg-surface-subtle text-text-muted hover:border-border-strong'
                        }`}
                      >
                        •
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {modal === 'export' && (
            <>
              <div className="flex flex-col gap-1.5">
                <span className="text-xs text-text-muted">{t('pixelEditor.modals.imageFormat')}</span>
                <div className="grid grid-cols-3 gap-2">
                  {(['png', 'jpeg', 'webp'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setExportFmt(fmt)}
                      className={`min-h-9 rounded-lg border text-xs font-semibold uppercase ${
                        exportFmt === fmt
                          ? 'border-accent bg-accent-soft text-accent'
                          : 'border-border-default bg-surface-subtle text-text-primary'
                      }`}
                    >
                      {fmt}
                    </button>
                  ))}
                </div>
              </div>

              {exportFmt !== 'png' && (
                <label className="flex items-center gap-3 text-xs text-text-primary">
                  <span className="text-text-muted">{t('pixelEditor.modals.quality')}</span>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    value={exportQuality}
                    onChange={(e) => setExportQuality(Number(e.target.value))}
                    className="flex-1 accent-accent"
                  />
                  <span className="w-10 text-right font-mono">{exportQuality}%</span>
                </label>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={exporting}
                  onClick={async () => {
                    setExporting(true);
                    try {
                      await onExportImage(exportFmt, exportQuality / 100, false);
                      onClose();
                    } finally {
                      setExporting(false);
                    }
                  }}
                  aria-label={t('pixelEditor.modals.saveFormat', { format: exportFmt.toUpperCase() })}
                  title={t('pixelEditor.modals.saveFormat', { format: exportFmt.toUpperCase() })}
                  className="inline-flex min-h-10 items-center justify-center rounded-xl bg-accent px-4 text-accent-foreground hover:opacity-90 disabled:opacity-50"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={t('pixelEditor.modals.share')}
                  title={t('pixelEditor.modals.share')}
                  disabled={exporting}
                  onClick={async () => {
                    setExporting(true);
                    try {
                      await onExportImage(exportFmt, exportQuality / 100, true);
                      onClose();
                    } finally {
                      setExporting(false);
                    }
                  }}
                  className="inline-flex min-h-10 items-center justify-center rounded-xl border border-border-default bg-surface-subtle px-4 text-text-primary hover:border-border-strong disabled:opacity-50"
                >
                  <Share2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="border-t border-border-default pt-3">
                <p className="mb-2 text-xs font-medium text-text-muted">
                  {t('pixelEditor.modals.projectFileHeading')}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onSaveProject();
                      onClose();
                    }}
                    className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl border border-border-default bg-surface-subtle px-3 text-xs font-medium text-text-primary hover:border-border-strong"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {t('pixelEditor.modals.saveLayers')}
                  </button>
                  <label className="inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border-default bg-surface-subtle px-3 text-xs font-medium text-text-primary hover:border-border-strong">
                    <FolderOpen className="h-3.5 w-3.5" />
                    {t('pixelEditor.modals.loadProject')}
                    <input
                      type="file"
                      accept=".json,.ogunpaint.json,application/json"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          onLoadProjectFile(f);
                          onClose();
                        }
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              </div>
            </>
          )}
        </div>

        {modal !== 'export' && (
          <div className="flex items-center justify-end gap-2 border-t border-border-default px-4 py-3">
            <button
              type="button"
              onClick={onClose}
              className="min-h-9 rounded-xl border border-border-default bg-surface-subtle px-4 text-xs font-medium text-text-primary"
            >
              {t('pixelEditor.modals.cancel')}
            </button>
            <button
              type="button"
              onClick={() => {
                if (modal === 'new') {
                  onCreateNew(clampDim(newW), clampDim(newH), newBg, customBg);
                } else if (modal === 'resize-image') {
                  onResizeImage(clampDim(resW), clampDim(resH), interp);
                } else if (modal === 'resize-canvas') {
                  onResizeCanvas(clampDim(resW), clampDim(resH), anchor);
                }
                onClose();
              }}
              className="min-h-9 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-foreground hover:opacity-90"
            >
              {modal === 'new' ? t('pixelEditor.modals.createCanvas') : t('pixelEditor.modals.apply')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
