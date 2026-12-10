import { Play } from 'lucide-react';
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
import { useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';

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

  const [afterUrl, setAfterUrl] = useState<string | null>(null);
  const [result, setResult] = useState<BinaryResult | null>(null);
  const [afterMeta, setAfterMeta] = useState<GifMetadata | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ToolProgress | null>(null);
  const [durationMs, setDurationMs] = useState<number | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const abortRef = useRef<AbortController | null>(null);
  const runIdRef = useRef(0);

  useToolHandoff(tool.id, {
    onFiles: (files) => {
      if (files[0]) {
        setFile(files[0]);
        setResult(null);
      }
    },
  });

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

  useEffect(() => {
    if (operation !== 'speed') return;
    const id = ++runIdRef.current;
    if (!file) {
      abortRef.current?.abort();
      setResult(null);
      setAfterMeta(null);
      setError(null);
      return;
    }

    const timer = setTimeout(async () => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setBusy(true);
      setError(null);
      const start = performance.now();
      try {
        const out = await engines.gif.changeSpeed(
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
        if (runIdRef.current !== id) return;
        const meta = await engines.gif.analyze(out.bytes);
        if (runIdRef.current !== id) return;
        setResult(out);
        setAfterMeta(meta);
        setDurationMs(performance.now() - start);
      } catch (err) {
        if (runIdRef.current !== id) return;
        if ((err as { code?: string })?.code !== 'Cancelled') {
          setError(err);
        }
      } finally {
        if (runIdRef.current === id) {
          setBusy(false);
          setProgress(null);
        }
      }
    }, 120);

    return () => clearTimeout(timer);
  }, [operation, file, speedMode, factor, targetFps, minDelayCs]);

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

  const actionButtons =
    operation === 'reverse' ? (
      <ActionBar
        verticalOnDesktop
        primaryLabel="Reverse GIF"
        primaryIcon={<Play className="h-4 w-4" />}
        onPrimary={() => void handleRun()}
        primaryDisabled={!file}
        primaryBusy={busy}
      />
    ) : undefined;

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

      {result && file && (
        <>
          <PreviewCanvas afterUrl={afterUrl} alt={outName} showMatteToggle={false} />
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
          <ActionBar
            binary={{ bytes: result.bytes, filename: outName, mimeType: result.mimeType }}
          />
        </>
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
