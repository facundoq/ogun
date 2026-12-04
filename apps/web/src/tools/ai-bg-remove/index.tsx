import { Eraser } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  ActionBar,
  ErrorBanner,
  FileDropzone,
  OptionGroup,
  PreviewCanvas,
  ResultStatBar,
  SliderField,
  ToggleField,
  ToolShell,
  type LoadedFile,
} from '../../components/ui';
import { engines, type BinaryResult } from '../../engines';
import { getToolById } from '../../registry/tools';

const TOOL = getToolById('ai-bg-remove');

export default function AiBgRemoveTool() {
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [keyColor, setKeyColor] = useState('#00FF00');
  const [tolerance, setTolerance] = useState(55);
  const [cleanEdges, setCleanEdges] = useState(true);
  const [beforeUrl, setBeforeUrl] = useState<string | null>(null);
  const [afterUrl, setAfterUrl] = useState<string | null>(null);
  const [result, setResult] = useState<BinaryResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!file) return setBeforeUrl(null);
    const copy = new Uint8Array(file.bytes.byteLength);
    copy.set(file.bytes);
    const url = URL.createObjectURL(new Blob([copy.buffer], { type: file.type }));
    setBeforeUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (!result) return setAfterUrl(null);
    const copy = new Uint8Array(result.bytes.byteLength);
    copy.set(result.bytes);
    const url = URL.createObjectURL(new Blob([copy.buffer], { type: result.mimeType }));
    setAfterUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [result]);

  const handleRun = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const out = await engines.img.processImage(file.bytes, {
        format: 'png',
        chromaKeyHex: keyColor,
        chromaTolerance: tolerance,
        cleanEdges,
      });
      setResult(out);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const actions = (
    <ActionBar
      primaryLabel="Remove Background (PNG)"
      primaryIcon={<Eraser className="h-4 w-4" />}
      onPrimary={() => void handleRun()}
      primaryDisabled={!file}
      primaryBusy={busy}
      binary={
        result
          ? { bytes: result.bytes, filename: 'ogun-cutout.png', mimeType: 'image/png' }
          : null
      }
    />
  );

  const inputPanel = (
    <OptionGroup
      title="Local Background & Chroma Key Remover"
      description="Zero-upload local cutout with edge cleanup powered by Rust WASM; outputs crisp transparent PNGs."
    >
      <FileDropzone
        accept="image/*"
        label="Drop an image (PNG, JPG, WebP)"
        file={file}
        onFile={(f) => {
          setFile(f);
          setResult(null);
        }}
        onClear={() => {
          setFile(null);
          setResult(null);
        }}
      />
      <div className="flex items-center gap-3">
        <input
          type="color"
          value={keyColor}
          onChange={(e) => setKeyColor(e.target.value)}
          aria-label="Background color to remove"
          className="h-11 w-12 rounded-lg border border-border-default"
        />
        <input
          type="text"
          value={keyColor}
          onChange={(e) => setKeyColor(e.target.value)}
          className="min-h-11 flex-1 rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-sm text-text-primary"
        />
      </div>
      <SliderField label="Color Tolerance" value={tolerance} min={5} max={180} defaultValue={55} onChange={setTolerance} />
      <ToggleField label="Clean jagged alpha edges" checked={cleanEdges} onChange={setCleanEdges} />
      <div className="hidden lg:block">{actions}</div>
    </OptionGroup>
  );

  const outputPanel = (
    <>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      <PreviewCanvas
        beforeUrl={beforeUrl}
        afterUrl={afterUrl ?? beforeUrl}
        alt="Background removal cutout"
        emptyState="Drop an image and choose a background color to remove with transparent checkerboard preview."
      />
      {result && file && (
        <ResultStatBar beforeBytes={file.size} afterBytes={result.bytes.byteLength} />
      )}
    </>
  );

  return (
    <ToolShell
      tool={TOOL}
      cliCommand={TOOL.cliTemplate({ keyColor })}
      inputPanel={inputPanel}
      outputPanel={outputPanel}
      mobileActionBar={actions}
    />
  );
}
