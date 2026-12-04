import { Check, Sparkles } from 'lucide-react';
import { useRef, useState } from 'react';
import {
  AdvancedAccordion,
  ErrorBanner,
  FileDropzone,
  OptionGroup,
  PreviewCanvas,
  ProgressOverlay,
  ResultStatBar,
  SliderField,
  ToggleField,
  ToolShell,
  type LoadedFile,
} from '../../components/ui';
import { engines, type DecodedGif, type ToolProgress } from '../../engines';
import { copyText, formatBytes } from '../../platform';
import { getToolById } from '../../registry/tools';
import { createSampleAnimatedGif } from './sampleGif';

const TOOL = getToolById('gif-inspector');

export default function GifInspectorTool() {
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [decoded, setDecoded] = useState<DecodedGif | null>(null);
  const [activeFrame, setActiveFrame] = useState(0);
  const [overrideFps, setOverrideFps] = useState(false);
  const [customFps, setCustomFps] = useState(10);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ToolProgress | null>(null);
  const [durationMs, setDurationMs] = useState<number | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const [copiedColor, setCopiedColor] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const inspectFile = async (loaded: LoadedFile) => {
    setFile(loaded);
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setBusy(true);
    setError(null);
    const start = performance.now();
    try {
      const res = await engines.gif.decodeFrames(loaded.bytes, {
        signal: controller.signal,
        onProgress: setProgress,
      });
      setDecoded(res);
      setActiveFrame(0);
      setDurationMs(performance.now() - start);
    } catch (err) {
      if ((err as { code?: string })?.code !== 'Cancelled') {
        setError(err);
      }
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const handleLoadSample = () => {
    const bytes = createSampleAnimatedGif();
    void inspectFile({
      name: 'sample-ogun.gif',
      size: bytes.byteLength,
      type: 'image/gif',
      bytes,
    });
  };

  const handleCopyHex = async (hex: string) => {
    const ok = await copyText(hex);
    if (ok) {
      setCopiedColor(hex);
      setTimeout(() => setCopiedColor(null), 1500);
    }
  };

  const meta = decoded?.metadata;
  const currentFrameInfo = meta?.frames[activeFrame];

  const inputPanel = (
    <>
      <OptionGroup title="Source GIF">
        <FileDropzone
          accept="image/gif,.gif"
          label="Drop an animated GIF or browse"
          hint="Inspect dimensions, delays, FPS, transparency, and color palettes offline."
          file={file}
          onFile={(f) => void inspectFile(f)}
          onClear={() => {
            setFile(null);
            setDecoded(null);
            setError(null);
          }}
        />
        {!file && (
          <button
            type="button"
            onClick={handleLoadSample}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border-default bg-surface-subtle px-4 text-sm font-medium text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Sparkles className="h-4 w-4 text-accent" />
            Load Sample Animated GIF
          </button>
        )}
      </OptionGroup>

      <OptionGroup title="Playback Options">
        <ToggleField
          label="Custom playback FPS"
          description="Override embedded per-frame GIF timing during inspection"
          checked={overrideFps}
          onChange={setOverrideFps}
        />
        {overrideFps && (
          <SliderField
            label="Playback FPS"
            value={customFps}
            min={1}
            max={60}
            defaultValue={10}
            unit="fps"
            onChange={setCustomFps}
          />
        )}

        {meta && (
          <AdvancedAccordion title="Metadata Details" defaultOpen>
            <dl className="grid grid-cols-2 gap-2.5 font-mono text-xs tabular-nums">
              <div className="rounded-lg bg-surface-card p-2.5 border border-border-default">
                <dt className="text-text-muted">Dimensions</dt>
                <dd className="mt-0.5 font-semibold text-text-primary">
                  {meta.width} × {meta.height}
                </dd>
              </div>
              <div className="rounded-lg bg-surface-card p-2.5 border border-border-default">
                <dt className="text-text-muted">File Size</dt>
                <dd className="mt-0.5 font-semibold text-text-primary">
                  {formatBytes(meta.fileSize)}
                </dd>
              </div>
              <div className="rounded-lg bg-surface-card p-2.5 border border-border-default">
                <dt className="text-text-muted">Duration</dt>
                <dd className="mt-0.5 font-semibold text-text-primary">
                  {meta.totalDurationMs} ms
                </dd>
              </div>
              <div className="rounded-lg bg-surface-card p-2.5 border border-border-default">
                <dt className="text-text-muted">Average FPS</dt>
                <dd className="mt-0.5 font-semibold text-text-primary">
                  {meta.averageFps.toFixed(2)} fps
                </dd>
              </div>
              <div className="rounded-lg bg-surface-card p-2.5 border border-border-default">
                <dt className="text-text-muted">Loop Mode</dt>
                <dd className="mt-0.5 font-semibold text-text-primary">
                  {meta.repeat.mode === 'infinite'
                    ? 'Infinite'
                    : `${meta.repeat.count}×`}
                </dd>
              </div>
              <div className="rounded-lg bg-surface-card p-2.5 border border-border-default">
                <dt className="text-text-muted">Transparency</dt>
                <dd className="mt-0.5 font-semibold text-text-primary">
                  {meta.hasTransparency ? 'Yes' : 'No'}
                </dd>
              </div>
            </dl>
          </AdvancedAccordion>
        )}
      </OptionGroup>
    </>
  );

  const outputPanel = (
    <>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      <ProgressOverlay
        visible={busy}
        progress={progress}
        onCancel={() => abortRef.current?.abort()}
      />

      <PreviewCanvas
        frames={decoded?.frames}
        activeFrameIndex={activeFrame}
        onFrameChange={setActiveFrame}
        playbackFps={overrideFps ? customFps : null}
        alt={file?.name ?? 'GIF preview'}
        emptyState="Drop a GIF file (or load the sample GIF) to inspect frames."
      />

      {meta && (
        <ResultStatBar
          durationMs={durationMs}
          items={[
            { label: 'Frames', value: String(meta.frameCount) },
            { label: 'Avg FPS', value: `${meta.averageFps}` },
            ...(currentFrameInfo
              ? [
                  { label: 'Frame Delay', value: `${currentFrameInfo.delayMs} ms` },
                  { label: 'Disposal', value: currentFrameInfo.disposal },
                ]
              : []),
          ]}
        />
      )}

      {meta && meta.globalPalette.length > 0 && (
        <section className="rounded-2xl border border-border-default bg-surface-card p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
              Global Palette ({meta.globalPalette.length} colors)
            </h2>
            <span className="text-xs text-text-muted">Click any swatch to copy HEX</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {meta.globalPalette.slice(0, 64).map((hex, i) => (
              <button
                key={`${hex}-${i}`}
                type="button"
                onClick={() => void handleCopyHex(hex)}
                title={`Copy ${hex}`}
                className="group inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border-default bg-surface-subtle px-2 py-1 font-mono text-[11px] text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <span
                  className="h-4 w-4 rounded border border-border-strong"
                  style={{ backgroundColor: hex }}
                  aria-hidden="true"
                />
                <span>{copiedColor === hex ? <Check className="h-3.5 w-3.5 text-status-success" /> : hex}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  );

  return (
    <ToolShell
      tool={TOOL}
      cliCommand={TOOL.cliTemplate({ file: file?.name ?? 'input.gif' })}
      inputPanel={inputPanel}
      outputPanel={outputPanel}
    />
  );
}
