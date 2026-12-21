import { Pipette, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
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
import {
  buildAiBgRemovalOptions,
  HAS_BUNDLED_OFFLINE_ASSETS,
} from '../../platform/modelCache';
import { getToolById } from '../../registry/tools';
import {
  decodeImageUrlToPixels,
  extractCornerColors,
  type SampledImageBuffer,
} from './chromaColor';
import { ChromaColorPicker } from './ChromaColorPicker';
import { PixelSamplerStage } from './PixelSamplerStage';

const TOOL = getToolById('ai-bg-remove');

type BgRemoveMode = 'chroma' | 'ai';

export default function AiBgRemoveTool() {
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [mode, setMode] = useState<BgRemoveMode>('chroma');
  const [keyColor, setKeyColor] = useState('#00FF00');
  const [tolerance, setTolerance] = useState(55);
  const [cleanEdges, setCleanEdges] = useState(true);
  const [beforeUrl, setBeforeUrl] = useState<string | null>(null);
  const [sourcePixels, setSourcePixels] = useState<SampledImageBuffer | null>(null);
  const [pickingPixel, setPickingPixel] = useState(false);
  const [afterUrl, setAfterUrl] = useState<string | null>(null);
  const [result, setResult] = useState<BinaryResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ToolProgress | null>(null);
  const [durationMs, setDurationMs] = useState<number | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const runIdRef = useRef(0);
  const samplerSectionRef = useRef<HTMLDivElement | null>(null);

  useToolHandoff('ai-bg-remove', {
    onFiles: (files) => {
      if (files[0]) {
        setFile(files[0]);
        setResult(null);
        setPickingPixel(false);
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
    if (!beforeUrl) {
      setSourcePixels(null);
      return;
    }
    let cancelled = false;
    void decodeImageUrlToPixels(beforeUrl).then((buffer) => {
      if (!cancelled) {
        setSourcePixels(buffer);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [beforeUrl]);

  const cornerColors = useMemo(
    () => (sourcePixels ? extractCornerColors(sourcePixels) : []),
    [sourcePixels],
  );

  useEffect(() => {
    if (!pickingPixel) return;
    const raf = requestAnimationFrame(() => {
      samplerSectionRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    });
    return () => cancelAnimationFrame(raf);
  }, [pickingPixel]);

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
      const aiOpts = buildAiBgRemovalOptions();
      const outBlob = await removeBackground(inputBlob, {
        ...aiOpts,
        output: { format: 'image/png', quality: 0.95 },
        progress: (key, current, total) => {
          if (runIdRef.current !== id) return;
          const pct = total > 0 ? Math.min(99, Math.round((current / total) * 100)) : 50;
          const stage = key.includes('fetch')
            ? 'Loading self-hosted AI model (cached after first use)...'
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
          mode: aiOpts.model,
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
  const canPickFromImage = Boolean(beforeUrl && sourcePixels);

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
              ? HAS_BUNDLED_OFFLINE_ASSETS
                ? 'Powered by @imgly/background-removal (ONNX Runtime Web ISNet quantized). The model is bundled locally inside this app for 100% offline use with zero third-party CDNs.'
                : 'Powered by @imgly/background-removal (ONNX Runtime Web ISNet quantized). The model is self-hosted by ogun (zero third-party CDNs) and cached locally after first run.'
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
              if (next === 'ai') {
                setPickingPixel(false);
              }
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
              setPickingPixel(false);
            }}
            onClear={() => {
              setFile(null);
              setResult(null);
              setError(null);
              setPickingPixel(false);
            }}
          />

          {mode === 'chroma' ? (
            <>
              <ChromaColorPicker
                value={keyColor}
                onChange={setKeyColor}
                canPickFromImage={canPickFromImage}
                pickingPixel={pickingPixel}
                onTogglePickPixel={() => setPickingPixel((prev) => !prev)}
                cornerColors={cornerColors}
              />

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
          ) : null}
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          <ProgressOverlay visible={busy} progress={progress} />
          {mode === 'chroma' && pickingPixel && beforeUrl && sourcePixels ? (
            <div ref={samplerSectionRef}>
              <PixelSamplerStage
                imageUrl={beforeUrl}
                sourcePixels={sourcePixels}
                currentColor={keyColor}
                alt={outName}
                onPickColor={(hex) => {
                  setKeyColor(hex);
                  setPickingPixel(false);
                }}
                onCancel={() => setPickingPixel(false)}
              />
            </div>
          ) : result ? (
            <>
              {mode === 'chroma' && canPickFromImage && (
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-default bg-surface-card px-3 py-2">
                  <div className="inline-flex items-center gap-2 text-xs text-text-secondary">
                    <span
                      aria-hidden="true"
                      className="h-4 w-4 rounded-sm border border-border-strong"
                      style={{ backgroundColor: keyColor }}
                    />
                    <span>Key color:</span>
                    <span className="font-mono font-medium text-text-primary">
                      {keyColor.toUpperCase()}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPickingPixel(true)}
                    className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-border-default bg-surface-subtle px-2.5 text-xs font-medium text-text-primary transition-colors hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <Pipette className="h-3.5 w-3.5 text-accent" />
                    <span>Pick pixel from image</span>
                  </button>
                </div>
              )}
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
                  ...(mode === 'chroma'
                    ? [{ label: 'Key Color', value: keyColor.toUpperCase() }]
                    : []),
                  { label: 'Output', value: 'PNG (Alpha)' },
                ]}
              />
              <ActionBar
                binary={{ bytes: result.bytes, filename: outName, mimeType: result.mimeType }}
              />
            </>
          ) : null}
        </>
      }
    />
  );
}
