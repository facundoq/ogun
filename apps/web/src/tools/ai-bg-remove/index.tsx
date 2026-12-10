import { Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  ActionBar,
  ErrorBanner,
  FileDropzone,
  OptionGroup,
  PreviewCanvas,
  ProgressOverlay,
  ResultStatBar,
  SegmentedControl,
  SliderField,
  ToggleField,
  ToolShell,
  type LoadedFile,
} from '../../components/ui';
import { engines, type BinaryResult, type ToolProgress } from '../../engines';
import { normalizeImageInput } from '../../engines/imageCodecs';
import { useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';

const TOOL = getToolById('ai-bg-remove');

type BgRemoveMode = 'chroma' | 'ai';
type AiModelQuality = 'isnet_quint8' | 'isnet_fp16';

export default function AiBgRemoveTool() {
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [mode, setMode] = useState<BgRemoveMode>('chroma');
  const [aiModel, setAiModel] = useState<AiModelQuality>('isnet_quint8');
  const [keyColor, setKeyColor] = useState('#00FF00');
  const [tolerance, setTolerance] = useState(55);
  const [cleanEdges, setCleanEdges] = useState(true);
  const [beforeUrl, setBeforeUrl] = useState<string | null>(null);
  const [afterUrl, setAfterUrl] = useState<string | null>(null);
  const [result, setResult] = useState<BinaryResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ToolProgress | null>(null);
  const [durationMs, setDurationMs] = useState<number | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const runIdRef = useRef(0);

  useToolHandoff('ai-bg-remove', {
    onFiles: (files) => {
      if (files[0]) {
        setFile(files[0]);
        setResult(null);
      }
    },
  });

  useEffect(() => {
    if (!file) {
      setBeforeUrl(null);
      return;
    }
    let cancelled = false;
    let url: string | null = null;
    void normalizeImageInput(file.bytes, file.name, file.type)
      .then((norm) => {
        if (cancelled) return;
        const copy = new Uint8Array(norm.bytes.byteLength);
        copy.set(norm.bytes);
        url = URL.createObjectURL(new Blob([copy.buffer], { type: norm.mimeType }));
        setBeforeUrl(url);
      })
      .catch(() => {
        if (cancelled) return;
        const copy = new Uint8Array(file.bytes.byteLength);
        copy.set(file.bytes);
        url = URL.createObjectURL(new Blob([copy.buffer], { type: file.type || 'image/png' }));
        setBeforeUrl(url);
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file]);

  useEffect(() => {
    if (!result) return setAfterUrl(null);
    const copy = new Uint8Array(result.bytes.byteLength);
    copy.set(result.bytes);
    const url = URL.createObjectURL(new Blob([copy.buffer], { type: result.mimeType }));
    setAfterUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [result]);

  // Live instant execution in Chroma Key mode
  useEffect(() => {
    if (mode !== 'chroma') return;
    const id = ++runIdRef.current;
    if (!file) {
      setResult(null);
      setError(null);
      return;
    }
    const timer = setTimeout(async () => {
      const start = performance.now();
      try {
        setError(null);
        const normalized = await normalizeImageInput(file.bytes, file.name, file.type);
        const out = await engines.img.processImage(normalized.bytes, {
          format: 'png',
          chromaKeyHex: keyColor,
          chromaTolerance: tolerance,
          cleanEdges,
        });
        if (runIdRef.current !== id) return;
        setResult(out);
        setDurationMs(performance.now() - start);
      } catch (err) {
        if (runIdRef.current !== id) return;
        setError(err);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [mode, file, keyColor, tolerance, cleanEdges]);

  const handleRunNeuralAi = async () => {
    if (!file) return;
    const id = ++runIdRef.current;
    setBusy(true);
    setError(null);
    setProgress({ current: 5, total: 100, stage: 'Loading local ONNX background model...' });
    const start = performance.now();
    try {
      const normalized = await normalizeImageInput(file.bytes, file.name, file.type);
      const copy = new Uint8Array(normalized.bytes.byteLength);
      copy.set(normalized.bytes);
      const inputBlob = new Blob([copy.buffer], { type: normalized.mimeType });

      const { removeBackground } = await import('@imgly/background-removal');
      const outBlob = await removeBackground(inputBlob, {
        model: aiModel,
        output: { format: 'image/png', quality: 0.95 },
        progress: (key, current, total) => {
          if (runIdRef.current !== id) return;
          const pct = total > 0 ? Math.min(99, Math.round((current / total) * 100)) : 50;
          const stage = key.includes('fetch')
            ? 'Downloading local AI model (cached after first use)...'
            : 'Running local neural subject segmentation...';
          setProgress({ current: pct, total: 100, stage });
        },
      });
      if (runIdRef.current !== id) return;
      const outBytes = new Uint8Array(await outBlob.arrayBuffer());
      setResult({
        bytes: outBytes,
        mimeType: 'image/png',
        suggestedExt: 'png',
        stats: {
          inputBytes: file.size,
          mode: aiModel,
        },
      });
      setDurationMs(performance.now() - start);
    } catch (err) {
      if (runIdRef.current !== id) return;
      setError(err);
    } finally {
      if (runIdRef.current === id) {
        setBusy(false);
        setProgress(null);
      }
    }
  };

  const sourceStem =
    file?.name.replace(/^.*[\\/]/, '').replace(/\.[^./\\]+$/, '') || 'ogun-cutout';
  const outName = `${sourceStem}_cutout.png`;

  const actionBar =
    mode === 'ai' ? (
      <ActionBar
        verticalOnDesktop
        primaryLabel="Remove Background (AI)"
        primaryIcon={<Sparkles className="h-4 w-4" />}
        onPrimary={() => void handleRunNeuralAi()}
        primaryDisabled={!file}
        primaryBusy={busy}
      />
    ) : undefined;

  return (
    <ToolShell
      tool={TOOL}
      cliCommand={mode === 'chroma' ? TOOL.cliTemplate({ keyColor }) : undefined}
      actionBar={actionBar}
      inputPanel={
        <OptionGroup
          title="Background & Chroma Key Remover"
          description={
            mode === 'ai'
              ? 'Segments people, products, and objects from any photo locally using an on-device neural network.'
              : 'Removes solid or green/blue-screen backgrounds live as you pick a color and tune tolerance.'
          }
          info={
            mode === 'ai'
              ? 'Powered by @imgly/background-removal (ONNX Runtime Web ISNet). The model (~40 MB quantized) downloads once on first run and caches locally in your browser — images never leave your device.'
              : 'Runs instantaneously in Rust WASM with zero downloads. Supports PNG, JPG, WebP, HEIC/HEIF, and JXL inputs.'
          }
        >
          <SegmentedControl
            label="Removal Engine"
            options={[
              { value: 'chroma', label: 'Chroma Key (Instant)' },
              { value: 'ai', label: 'AI Neural (Any Photo)' },
            ]}
            value={mode}
            onChange={(next) => {
              setMode(next);
              setResult(null);
              setError(null);
            }}
          />

          <FileDropzone
            accept="image/*,.heic,.heif,.jxl"
            label="Drop an image (PNG, JPG, WebP, HEIC, JXL)"
            file={file}
            onFile={(f) => {
              setFile(f);
              setResult(null);
              setError(null);
            }}
            onClear={() => {
              setFile(null);
              setResult(null);
              setError(null);
            }}
          />

          {mode === 'chroma' ? (
            <>
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  aria-label="Key background color"
                  value={keyColor}
                  onChange={(e) => setKeyColor(e.target.value.toUpperCase())}
                  className="h-11 w-14 cursor-pointer rounded-xl border border-border-default bg-surface-subtle p-1"
                />
                <input
                  type="text"
                  aria-label="Key background hex"
                  value={keyColor}
                  onChange={(e) => setKeyColor(e.target.value)}
                  className="min-h-11 flex-1 rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
                />
              </div>

              <SliderField
                label="Color Tolerance"
                value={tolerance}
                min={5}
                max={180}
                defaultValue={55}
                onChange={setTolerance}
              />

              <ToggleField
                label="Feather & clean alpha edges"
                checked={cleanEdges}
                onChange={setCleanEdges}
              />
            </>
          ) : (
            <SegmentedControl
              label="Neural Model"
              options={[
                { value: 'isnet_quint8', label: 'Fast (Quantized)' },
                { value: 'isnet_fp16', label: 'High Quality (FP16)' },
              ]}
              value={aiModel}
              onChange={setAiModel}
            />
          )}
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          <ProgressOverlay visible={busy} progress={progress} />
          {result && (
            <>
              <PreviewCanvas beforeUrl={beforeUrl} afterUrl={afterUrl} alt={outName} />
              <ResultStatBar
                beforeBytes={file?.size}
                afterBytes={result.bytes.byteLength}
                durationMs={durationMs}
                items={[
                  {
                    label: 'Engine',
                    value: mode === 'ai' ? 'AI Neural' : 'Chroma Key',
                    tone: 'success',
                  },
                  { label: 'Output', value: 'PNG (Alpha)' },
                ]}
              />
              <ActionBar
                binary={{ bytes: result.bytes, filename: outName, mimeType: result.mimeType }}
              />
            </>
          )}
        </>
      }
    />
  );
}
