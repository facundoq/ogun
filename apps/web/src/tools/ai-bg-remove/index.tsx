import { useEffect, useRef, useState } from 'react';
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
  const [error, setError] = useState<unknown>(null);
  const runIdRef = useRef(0);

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

  useEffect(() => {
    const id = ++runIdRef.current;
    if (!file) {
      setResult(null);
      setError(null);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        setError(null);
        const out = await engines.img.processImage(file.bytes, {
          format: 'png',
          chromaKeyHex: keyColor,
          chromaTolerance: tolerance,
          cleanEdges,
        });
        if (runIdRef.current !== id) return;
        setResult(out);
      } catch (err) {
        if (runIdRef.current !== id) return;
        setError(err);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [file, keyColor, tolerance, cleanEdges]);

  return (
    <ToolShell
      tool={TOOL}
      cliCommand={TOOL.cliTemplate({ keyColor })}
      inputPanel={
        <OptionGroup
          title="Background & Chroma Key Remover"
          description="Removes solid or green/blue-screen backgrounds live as you pick a color and tune tolerance."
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
              aria-label="Background hex color"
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
            label="Clean jagged alpha edges"
            checked={cleanEdges}
            onChange={setCleanEdges}
          />
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {result && file && (
            <>
              <PreviewCanvas
                beforeUrl={beforeUrl}
                afterUrl={afterUrl}
                alt="Background removal cutout"
              />
              <ResultStatBar beforeBytes={file.size} afterBytes={result.bytes.byteLength} />
              <ActionBar
                binary={{
                  bytes: result.bytes,
                  filename: 'ogun-cutout.png',
                  mimeType: 'image/png',
                }}
              />
            </>
          )}
        </>
      }
    />
  );
}
