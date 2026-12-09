import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { DecodedGifFrame } from '../../engines/types';
import { usePrefersReducedMotion } from './ThemeContext';

type MatteMode = 'checker' | 'light' | 'dark';

interface PreviewCanvasProps {
  /** Static or animated image object URL (e.g., GIF/PNG output) */
  afterUrl?: string | null;
  /** Optional original image URL for Before/After comparison */
  beforeUrl?: string | null;
  /** Optional decoded RGBA frames for frame-accurate scrubber & playback */
  frames?: DecodedGifFrame[] | null;
  /** External controlled frame index */
  activeFrameIndex?: number;
  onFrameChange?: (index: number) => void;
  /** Optional custom FPS override during frame playback */
  playbackFps?: number | null;
  alt?: string;
  emptyState?: ReactNode;
  /** Show Checker / Light / Dark background matte buttons (default true; disable for opaque image workflows) */
  showMatteToggle?: boolean;
}

export function PreviewCanvas({
  afterUrl,
  beforeUrl,
  frames,
  activeFrameIndex,
  onFrameChange,
  playbackFps = null,
  alt = 'Preview',
  emptyState,
  showMatteToggle = true,
}: PreviewCanvasProps) {
  const reducedMotion = usePrefersReducedMotion();
  const [matte, setMatte] = useState<MatteMode>('checker');
  const [viewMode, setViewMode] = useState<'after' | 'before'>('after');
  const [internalFrame, setInternalFrame] = useState(0);
  const [playing, setPlaying] = useState(!reducedMotion);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const frameIdx = activeFrameIndex ?? internalFrame;
  const setFrameIdx = (next: number) => {
    if (onFrameChange) {
      onFrameChange(next);
    } else {
      setInternalFrame(next);
    }
  };

  useEffect(() => {
    setPlaying(!reducedMotion);
  }, [reducedMotion]);

  useEffect(() => {
    if (!frames || frames.length === 0) return;
    if (frameIdx >= frames.length) {
      setFrameIdx(0);
    }
  }, [frames, frameIdx]);

  // Draw current decoded frame onto canvas
  useEffect(() => {
    if (!frames || frames.length === 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const frame = frames[Math.min(frameIdx, frames.length - 1)];
    if (!frame) return;

    canvas.width = frame.width;
    canvas.height = frame.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rgbaCopy = new Uint8ClampedArray(frame.rgba.length);
    rgbaCopy.set(frame.rgba);
    const imgData = new ImageData(rgbaCopy, frame.width, frame.height);
    ctx.clearRect(0, 0, frame.width, frame.height);
    ctx.putImageData(imgData, 0, 0);
  }, [frames, frameIdx]);

  // Frame-accurate timer playback
  useEffect(() => {
    if (!playing || !frames || frames.length <= 1) return;
    const current = frames[Math.min(frameIdx, frames.length - 1)];
    const delayMs =
      playbackFps && playbackFps > 0
        ? Math.max(16, Math.round(1000 / playbackFps))
        : Math.max(20, (current?.delayCs || 10) * 10);

    const timer = setTimeout(() => {
      setFrameIdx((frameIdx + 1) % frames.length);
    }, delayMs);
    return () => clearTimeout(timer);
  }, [playing, frames, frameIdx, playbackFps]);

  const matteClass = !showMatteToggle
    ? 'bg-surface-subtle'
    : matte === 'checker'
      ? 'ogun-checkerboard'
      : matte === 'light'
        ? 'bg-white'
        : 'bg-zinc-950';

  const hasFrames = Boolean(frames && frames.length > 0);
  const canCompare = Boolean(beforeUrl && afterUrl && beforeUrl !== afterUrl && !hasFrames);
  const displayUrl = viewMode === 'before' && beforeUrl ? beforeUrl : afterUrl;
  const hasMedia = hasFrames || Boolean(displayUrl);
  const showToolbar = showMatteToggle || canCompare;

  if (!hasMedia && !emptyState) {
    return null;
  }

  return (
    <div className="flex flex-col rounded-2xl border border-border-default bg-surface-card overflow-hidden">
      {/* Top Toolbar */}
      {showToolbar && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-default px-3.5 py-2">
          {showMatteToggle ? (
            <div className="inline-flex items-center gap-1 rounded-lg bg-surface-subtle p-0.5">
              {(['checker', 'light', 'dark'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMatte(m)}
                  aria-pressed={matte === m}
                  className={`min-h-8 rounded-md px-2.5 text-xs font-medium capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    matte === m
                      ? 'bg-surface-card text-text-primary shadow-sm'
                      : 'text-text-muted hover:text-text-primary'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          ) : (
            <span className="text-xs text-text-muted">Click image to compare Before / After</span>
          )}

          {canCompare && (
            <div className="inline-flex items-center gap-1 rounded-lg bg-surface-subtle p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('before')}
                aria-pressed={viewMode === 'before'}
                className={`min-h-8 rounded-md px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  viewMode === 'before'
                    ? 'bg-surface-card text-accent shadow-sm'
                    : 'text-text-muted hover:text-text-primary'
                }`}
              >
                Before
              </button>
              <button
                type="button"
                onClick={() => setViewMode('after')}
                aria-pressed={viewMode === 'after'}
                className={`min-h-8 rounded-md px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  viewMode === 'after'
                    ? 'bg-surface-card text-accent shadow-sm'
                    : 'text-text-muted hover:text-text-primary'
                }`}
              >
                After
              </button>
            </div>
          )}
        </div>
      )}

      {/* Stage */}
      <div
        className={`relative flex min-h-64 sm:min-h-80 items-center justify-center p-4 ${matteClass}`}
      >
        {!hasMedia ? (
          <div className="text-center text-sm text-text-muted">
            {emptyState ?? 'Load a file to preview output here.'}
          </div>
        ) : hasFrames ? (
          <canvas
            ref={canvasRef}
            aria-label={alt}
            className="max-h-96 max-w-full rounded-lg border border-border-default/60 object-contain [image-rendering:pixelated]"
            style={{ width: 'auto', height: 'auto' }}
          />
        ) : canCompare ? (
          <button
            type="button"
            onClick={() => setViewMode((v) => (v === 'after' ? 'before' : 'after'))}
            aria-label={`Showing ${viewMode}. Click to switch to ${viewMode === 'after' ? 'before' : 'after'}.`}
            title={`Showing ${viewMode} — click to toggle Before / After`}
            className="group relative inline-flex max-w-full cursor-pointer items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <img
              src={displayUrl ?? undefined}
              alt={alt}
              className="max-h-96 max-w-full rounded-lg object-contain"
            />
            <span className="pointer-events-none absolute bottom-2 right-2 rounded-md bg-zinc-950/75 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs">
              {viewMode === 'before' ? 'Before' : 'After'}
            </span>
          </button>
        ) : (
          <img
            src={displayUrl ?? undefined}
            alt={alt}
            className="max-h-96 max-w-full rounded-lg object-contain"
          />
        )}
      </div>

      {/* Frame Transport Scrubber */}
      {hasFrames && frames && (
        <div className="flex flex-wrap items-center gap-2 border-t border-border-default bg-surface-card px-3.5 py-2.5">
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            aria-label={playing ? 'Pause animation' : 'Play animation'}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-border-default bg-surface-subtle text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setFrameIdx((frameIdx - 1 + frames.length) % frames.length);
            }}
            aria-label="Previous frame"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-border-default bg-surface-card text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <input
            type="range"
            aria-label="Frame scrubber"
            min={0}
            max={Math.max(0, frames.length - 1)}
            value={Math.min(frameIdx, frames.length - 1)}
            onChange={(e) => {
              setPlaying(false);
              setFrameIdx(Number(e.target.value));
            }}
            className="h-2 flex-1 min-w-28 cursor-pointer appearance-none rounded-full bg-surface-subtle accent-accent"
          />

          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setFrameIdx((frameIdx + 1) % frames.length);
            }}
            aria-label="Next frame"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-border-default bg-surface-card text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          <span className="font-mono text-xs tabular-nums text-text-muted">
            Frame {Math.min(frameIdx + 1, frames.length)}/{frames.length}
          </span>
        </div>
      )}
    </div>
  );
}
