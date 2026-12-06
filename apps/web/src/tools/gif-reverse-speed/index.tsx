import { Play, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  ActionBar,
  AdvancedAccordion,
  ErrorBanner,
  FileDropzone,
  OptionGroup,
  PreviewCanvas,
  ProgressOverlay,
  ResultStatBar,
  SegmentedControl,
  SliderField,
  ToolShell,
  type LoadedFile,
} from '../../components/ui';
import { engines, type BinaryResult, type GifMetadata, type ToolProgress } from '../../engines';
import { getToolById } from '../../registry/tools';
import { createSampleAnimatedGif } from '../gif-inspector/sampleGif';

const REVERSE_TOOL = getToolById('gif-reverse');
const SPEED_TOOL = getToolById('gif-speed');

const SPEED_MODE_OPTIONS = [
  { value: 'factor', label: 'Multiplier' },
  { value: 'fps', label: 'Target FPS' },
] as const;

function GifTimingWorkspace({ operation }: { operation: 'reverse' | 'speed' }) {
  const tool = operation === 'reverse' ? REVERSE_TOOL : SPEED_TOOL;

  const [file, setFile] = useState<LoadedFile | null>(null);
  const [speedMode, setSpeedMode] = useState<'factor' | 'fps'>('factor');
  const [factor, setFactor] = useState(2.0);
  const [targetFps, setTargetFps] = useState(15);
  const [minDelayCs, setMinDelayCs] = useState(2);

  const [beforeUrl, setBeforeUrl] = useState<string | null>(null);
  const [afterUrl, setAfterUrl] = useState<string | null>(null);
  const [result, setResult] = useState<BinaryResult | null>(null);
  const [afterMeta, setAfterMeta] = useState<GifMetadata | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ToolProgress | null>(null);
  const [durationMs, setDurationMs] = useState<number | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!file) {
      setBeforeUrl(null);
      return;
    }
    const copy = new Uint8Array(file.bytes.byteLength);
    copy.set(file.bytes);
    const url = URL.createObjectURL(new Blob([copy.buffer], { type: 'image/gif' }));
    setBeforeUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (!result) {
      setAfterUrl(null);
      return;
    }
    const copy = new Uint8Array(result.bytes.byteLength);
    copy.set(result.bytes);
    const url = URL.createObjectURL(new Blob([copy.buffer], { type: result.mimeType }));
    setAfterUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [result]);

  const handleLoadSample = () => {
    const bytes = createSampleAnimatedGif();
    setFile({
      name: 'sample-ogun.gif',
      size: bytes.byteLength,
      type: 'image/gif',
      bytes,
    });
    setResult(null);
    setAfterMeta(null);
    setError(null);
  };

  const handleRun = async () => {
    if (!file) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setBusy(true);
    setError(null);
    const start = performance.now();
    try {
      const out =
        operation === 'reverse'
          ? await engines.gif.reverse(file.bytes, {
              signal: controller.signal,
              onProgress: setProgress,
            })
          : await engines.gif.changeSpeed(
              file.bytes,
              {
                factor: speedMode === 'factor' ? factor : undefined,
                targetFps: speedMode === 'fps' ? targetFps : undefined,
                minDelayCs,
              },
              {
                signal: controller.signal,
                onProgress: setProgress,
              },
            );
      setResult(out);
      const meta = await engines.gif.analyze(out.bytes);
      setAfterMeta(meta);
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

  const baseName = (file?.name ?? 'animation.gif').replace(/\.gif$/i, '');
  const outName = `${baseName}-${operation === 'reverse' ? 'reversed' : 'speed'}.gif`;

  const cliCommand = tool.cliTemplate({
    file: file?.name ?? 'input.gif',
    output: outName,
    factor: speedMode === 'factor' ? factor : undefined,
    targetFps: speedMode === 'fps' ? targetFps : undefined,
  });

  const actionButtons = (
    <ActionBar
      verticalOnDesktop
      primaryLabel={operation === 'reverse' ? 'Reverse GIF' : 'Apply Speed'}
      primaryIcon={<Play className="h-4 w-4" />}
      onPrimary={() => void handleRun()}
      primaryDisabled={!file}
      primaryBusy={busy}
      binary={
        result
          ? { bytes: result.bytes, filename: outName, mimeType: result.mimeType }
          : null
      }
    />
  );

  const inputPanel = (
    <>
      <OptionGroup title="Source GIF">
        <FileDropzone
          accept="image/gif,.gif"
          label="Drop an animated GIF or browse"
          file={file}
          onFile={(f) => {
            setFile(f);
            setResult(null);
            setAfterMeta(null);
            setError(null);
          }}
          onClear={() => {
            setFile(null);
            setResult(null);
            setAfterMeta(null);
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

      <OptionGroup title={operation === 'reverse' ? 'Reverse Controls' : 'Speed & FPS Controls'}>
        {operation === 'speed' && (
          <>
            <SegmentedControl
              label="Timing Mode"
              options={SPEED_MODE_OPTIONS}
              value={speedMode}
              onChange={setSpeedMode}
            />
            {speedMode === 'factor' ? (
              <SliderField
                label="Speed Factor"
                value={factor}
                min={0.25}
                max={8}
                step={0.25}
                defaultValue={2}
                unit="×"
                onChange={setFactor}
              />
            ) : (
              <SliderField
                label="Target FPS"
                value={targetFps}
                min={1}
                max={50}
                step={1}
                defaultValue={15}
                unit="fps"
                onChange={setTargetFps}
              />
            )}
            <AdvancedAccordion title="Timing Floor">
              <SliderField
                label="Min Frame Delay"
                value={minDelayCs * 10}
                min={10}
                max={100}
                step={10}
                defaultValue={20}
                unit="ms"
                onChange={(ms) => setMinDelayCs(Math.max(1, Math.round(ms / 10)))}
              />
            </AdvancedAccordion>
          </>
        )}

        {operation === 'reverse' && (
          <p className="text-xs text-text-muted">
            Reverses the frame order of your animated GIF while preserving per-frame delays.
          </p>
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
        beforeUrl={beforeUrl}
        afterUrl={afterUrl ?? beforeUrl}
        alt={outName}
        emptyState={
          operation === 'reverse'
            ? 'Drop a GIF (or load the sample GIF) and run Reverse GIF.'
            : 'Drop a GIF (or load the sample GIF) and adjust its speed or target FPS.'
        }
      />

      {result && file && (
        <ResultStatBar
          beforeBytes={file.size}
          afterBytes={result.bytes.byteLength}
          durationMs={durationMs}
          items={[
            ...(afterMeta
              ? [
                  { label: 'Frames', value: String(afterMeta.frameCount) },
                  { label: 'Duration', value: `${afterMeta.totalDurationMs} ms` },
                  { label: 'Avg FPS', value: `${afterMeta.averageFps}` },
                ]
              : []),
          ]}
        />
      )}
    </>
  );

  return (
    <ToolShell
      tool={tool}
      cliCommand={cliCommand}
      inputPanel={inputPanel}
      outputPanel={outputPanel}
      actionBar={actionButtons}
    />
  );
}

export function GifReverseTool() {
  return <GifTimingWorkspace operation="reverse" />;
}

export function GifSpeedTool() {
  return <GifTimingWorkspace operation="speed" />;
}

export default GifReverseTool;
