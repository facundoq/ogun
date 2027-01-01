import { Pipette, X } from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  clientPointToImagePixel,
  extractPixelNeighborhood,
  samplePixelFromImageData,
  type SampledImageBuffer,
  type SampledPixel,
} from './chromaColor';

interface PixelSamplerStageProps {
  imageUrl: string;
  sourcePixels: SampledImageBuffer;
  currentColor: string;
  alt?: string;
  onPickColor: (hex: string) => void;
  onCancel: () => void;
}

const LOUPE_RADIUS = 3;

export function PixelSamplerStage({
  imageUrl,
  sourcePixels,
  currentColor,
  alt,
  onPickColor,
  onCancel,
}: PixelSamplerStageProps) {
  const { t } = useTranslation('tools-image');
  const resolvedAlt = alt ?? t('aiBgRemove.sampler.defaultAlt');
  const imgRef = useRef<HTMLImageElement | null>(null);
  const pointerActiveRef = useRef(false);
  const handledByPointerRef = useRef(false);
  const resetClickGuardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [hovered, setHovered] = useState<SampledPixel | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (resetClickGuardTimerRef.current !== null) {
        clearTimeout(resetClickGuardTimerRef.current);
      }
    };
  }, [onCancel]);

  const loupeGrid = useMemo(() => {
    if (!hovered) return null;
    return extractPixelNeighborhood(sourcePixels, hovered.x, hovered.y, LOUPE_RADIUS);
  }, [sourcePixels, hovered]);

  const sampleAtClientPoint = (clientX: number, clientY: number): SampledPixel | null => {
    const el = imgRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const coords = clientPointToImagePixel(clientX, clientY, rect, {
      width: sourcePixels.width,
      height: sourcePixels.height,
    });
    if (!coords) return null;
    return samplePixelFromImageData(sourcePixels, coords.x, coords.y);
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLImageElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointerActiveRef.current = true;
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointer ids in jsdom
    }
    const sampled = sampleAtClientPoint(e.clientX, e.clientY);
    if (sampled) setHovered(sampled);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLImageElement>) => {
    const sampled = sampleAtClientPoint(e.clientX, e.clientY);
    if (sampled) setHovered(sampled);
  };

  const handlePointerLeave = () => {
    if (!pointerActiveRef.current) {
      setHovered(null);
    }
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLImageElement>) => {
    if (!pointerActiveRef.current) return;
    pointerActiveRef.current = false;
    handledByPointerRef.current = true;
    if (resetClickGuardTimerRef.current !== null) {
      clearTimeout(resetClickGuardTimerRef.current);
    }
    resetClickGuardTimerRef.current = setTimeout(() => {
      handledByPointerRef.current = false;
      resetClickGuardTimerRef.current = null;
    }, 0);
    const sampled = sampleAtClientPoint(e.clientX, e.clientY) ?? hovered;
    if (sampled) {
      onPickColor(sampled.hex);
    }
  };

  const handlePointerCancel = () => {
    pointerActiveRef.current = false;
  };

  const handleClick = (e: ReactMouseEvent<HTMLImageElement>) => {
    if (handledByPointerRef.current) {
      handledByPointerRef.current = false;
      if (resetClickGuardTimerRef.current !== null) {
        clearTimeout(resetClickGuardTimerRef.current);
        resetClickGuardTimerRef.current = null;
      }
      return;
    }
    const sampled = sampleAtClientPoint(e.clientX, e.clientY);
    if (sampled) {
      onPickColor(sampled.hex);
    }
  };

  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border border-accent/60 bg-surface-card">
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border-default bg-surface-subtle/60 px-3.5 py-2.5">
        <div className="inline-flex items-center gap-2 text-xs font-medium text-text-primary">
          <Pipette className="h-4 w-4 shrink-0 text-accent" />
          <span>{t('aiBgRemove.sampler.instructions')}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {hovered && loupeGrid ? (
            <div className="flex items-center gap-2 rounded-xl border border-border-default bg-surface-card px-2 py-1">
              <div
                aria-label={t('aiBgRemove.sampler.loupeAria')}
                className="grid h-14 w-14 shrink-0 grid-cols-7 grid-rows-7 overflow-hidden rounded-md border border-border-strong bg-zinc-900"
              >
                {loupeGrid.flatMap((row, rIdx) =>
                  row.map((cellHex, cIdx) => {
                    const isCenter = rIdx === LOUPE_RADIUS && cIdx === LOUPE_RADIUS;
                    return (
                      <span
                        key={`${rIdx}-${cIdx}`}
                        data-testid={isCenter ? 'loupe-center' : 'loupe-cell'}
                        className={
                          isCenter
                            ? 'relative z-10 ring-2 ring-white outline outline-1 outline-zinc-950'
                            : ''
                        }
                        style={cellHex ? { backgroundColor: cellHex } : undefined}
                      />
                    );
                  }),
                )}
              </div>
              <div className="space-y-0.5 pr-1">
                <div className="flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="h-3.5 w-3.5 rounded-xs border border-border-strong"
                    style={{ backgroundColor: hovered.hex }}
                  />
                  <span className="font-mono text-xs font-semibold text-text-primary">
                    {hovered.hex}
                  </span>
                </div>
                <div className="font-mono text-[11px] tabular-nums text-text-secondary">
                  rgb({hovered.rgb[0]}, {hovered.rgb[1]}, {hovered.rgb[2]})
                </div>
                <div className="font-mono text-[10px] tabular-nums text-text-muted">
                  ({hovered.x}, {hovered.y})
                </div>
              </div>
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-border-default bg-surface-card px-2.5 py-1 text-[11px] text-text-muted">
              <span
                aria-hidden="true"
                className="h-3 w-3 rounded-xs border border-border-strong"
                style={{ backgroundColor: currentColor }}
              />
              <span>{t('aiBgRemove.sampler.currentLabel')}</span>
              <span className="font-mono text-text-primary">{currentColor.toUpperCase()}</span>
            </div>
          )}

          <button
            type="button"
            aria-label={t('aiBgRemove.picker.cancelAria')}
            onClick={onCancel}
            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border-default bg-surface-card px-2.5 text-xs font-medium text-text-primary hover:border-border-strong hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <X className="h-3.5 w-3.5" />
            <span>{t('aiBgRemove.picker.cancel')}</span>
          </button>
        </div>
      </div>

      <div className="ogun-checkerboard relative flex min-h-64 items-center justify-center p-4 sm:min-h-80">
        <div className="relative inline-block max-w-full">
          <img
            ref={imgRef}
            src={imageUrl}
            alt={resolvedAlt}
            aria-label={t('aiBgRemove.sampler.imageAria')}
            draggable={false}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerLeave={handlePointerLeave}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerCancel}
            onClick={handleClick}
            className="block h-auto max-h-96 w-auto max-w-full cursor-crosshair touch-none select-none rounded-lg"
          />
          {hovered && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1.5px_rgba(9,9,11,0.9)]"
              style={{
                left: `${((hovered.x + 0.5) / sourcePixels.width) * 100}%`,
                top: `${((hovered.y + 0.5) / sourcePixels.height) * 100}%`,
                backgroundColor: hovered.hex,
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
