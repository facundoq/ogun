import { Image as ImageIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  ActionBar,
  AdvancedAccordion,
  ErrorBanner,
  FileDropzone,
  OptionGroup,
  PreviewCanvas,
  ResultStatBar,
  SegmentedControl,
  SliderField,
  ToggleField,
  ToolShell,
  type LoadedFile,
} from '../../components/ui';
import {
  engines,
  type BinaryResult,
  type ColorModels,
  type ImageMetadataReport,
} from '../../engines';
import { getToolById } from '../../registry/tools';

const CONVERT_TOOL = getToolById('img-convert');
const EXIF_TOOL = getToolById('img-exif');
const COLOR_TOOL = getToolById('design-color');
const FAVICON_TOOL = getToolById('design-favicon');

function useBlobUrl(bytes: Uint8Array | null, mimeType: string | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!bytes || !mimeType || mimeType === 'application/zip') {
      setUrl(null);
      return;
    }
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const next = URL.createObjectURL(new Blob([copy.buffer], { type: mimeType }));
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [bytes, mimeType]);
  return url;
}

export function ImgConvertTool() {
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [format, setFormat] = useState<'png' | 'jpeg' | 'webp' | 'gif' | 'bmp' | 'ico'>('webp');
  const [quality, setQuality] = useState(82);
  const [targetWidth, setTargetWidth] = useState(0);
  const [rotateDeg, setRotateDeg] = useState(0);
  const [grayscale, setGrayscale] = useState(false);
  const [watermark, setWatermark] = useState('');
  const [shapeMask, setShapeMask] = useState<'none' | 'circle' | 'rounded' | 'polaroid'>('none');

  const [result, setResult] = useState<BinaryResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [durationMs, setDurationMs] = useState<number | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);

  const beforeUrl = useBlobUrl(file?.bytes ?? null, file?.type ?? null);
  const afterUrl = useBlobUrl(result?.bytes ?? null, result?.mimeType ?? null);

  const handleRun = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    const start = performance.now();
    try {
      const out = await engines.img.processImage(file.bytes, {
        format,
        quality,
        width: targetWidth > 0 ? targetWidth : undefined,
        rotateDeg: rotateDeg || undefined,
        shapeMask: shapeMask === 'none' ? undefined : shapeMask,
        filters: { grayscale },
        watermarkText: watermark.trim() || undefined,
      });
      setResult(out);
      setDurationMs(performance.now() - start);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const outName = `ogun-image.${result?.suggestedExt ?? format}`;
  const actions = (
    <ActionBar
      primaryLabel={`Convert & Export ${format.toUpperCase()}`}
      primaryIcon={<ImageIcon className="h-4 w-4" />}
      onPrimary={() => void handleRun()}
      primaryDisabled={!file}
      primaryBusy={busy}
      binary={result ? { bytes: result.bytes, filename: outName, mimeType: result.mimeType } : null}
    />
  );

  return (
    <ToolShell
      tool={CONVERT_TOOL}
      cliCommand={CONVERT_TOOL.cliTemplate({ format })}
      inputPanel={
        <>
          <OptionGroup title="Source Image">
            <FileDropzone
              accept="image/*"
              label="Drop an image (PNG, JPG, WebP, GIF, BMP)"
              file={file}
              onFile={(loaded) => {
                setFile(loaded);
                setResult(null);
                setError(null);
              }}
              onClear={() => {
                setFile(null);
                setResult(null);
              }}
            />
          </OptionGroup>

          <OptionGroup title="Export & Transform Settings">
            <SegmentedControl
              label="Output Format"
              options={[
                { value: 'webp', label: 'WebP' },
                { value: 'png', label: 'PNG' },
                { value: 'jpeg', label: 'JPG' },
                { value: 'gif', label: 'GIF' },
                { value: 'ico', label: 'ICO' },
              ]}
              value={format}
              onChange={setFormat}
            />
            <SliderField
              label="Quality"
              value={quality}
              min={10}
              max={100}
              defaultValue={82}
              unit="%"
              onChange={setQuality}
            />
            <SliderField
              label="Resize Width (0 = keep)"
              value={targetWidth}
              min={0}
              max={4096}
              step={16}
              defaultValue={0}
              unit="px"
              onChange={setTargetWidth}
            />
            <AdvancedAccordion title="Transform, Framing & Watermark">
              <SliderField
                label="Rotate"
                value={rotateDeg}
                min={0}
                max={270}
                step={90}
                defaultValue={0}
                unit="°"
                onChange={setRotateDeg}
              />
              <SegmentedControl
                label="Shape Mask"
                options={[
                  { value: 'none', label: 'None' },
                  { value: 'rounded', label: 'Rounded' },
                  { value: 'circle', label: 'Circle' },
                  { value: 'polaroid', label: 'Polaroid' },
                ]}
                value={shapeMask}
                onChange={setShapeMask}
              />
              <ToggleField label="Grayscale" checked={grayscale} onChange={setGrayscale} />
              <input
                type="text"
                value={watermark}
                onChange={(e) => setWatermark(e.target.value)}
                placeholder="Optional text watermark..."
                className="min-h-11 rounded-xl border border-border-default bg-surface-card px-3 font-mono text-xs text-text-primary"
              />
            </AdvancedAccordion>
            <div className="hidden lg:block pt-1">{actions}</div>
          </OptionGroup>
        </>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          <PreviewCanvas
            beforeUrl={beforeUrl}
            afterUrl={afterUrl ?? beforeUrl}
            alt={outName}
            emptyState="Drop an image to convert, compress, resize, or apply effects."
          />
          {result && (
            <ResultStatBar
              beforeBytes={file?.size}
              afterBytes={result.bytes.byteLength}
              durationMs={durationMs}
              items={[
                { label: 'Output', value: result.suggestedExt.toUpperCase(), tone: 'success' },
                ...(result.stats.width
                  ? [{ label: 'Dimensions', value: `${result.stats.width}×${result.stats.height}` }]
                  : []),
              ]}
            />
          )}
        </>
      }
      mobileActionBar={actions}
    />
  );
}

export function ImgExifTool() {
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [metaReport, setMetaReport] = useState<ImageMetadataReport | null>(null);
  const [result, setResult] = useState<BinaryResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [durationMs, setDurationMs] = useState<number | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);

  const beforeUrl = useBlobUrl(file?.bytes ?? null, file?.type ?? null);
  const afterUrl = useBlobUrl(result?.bytes ?? null, result?.mimeType ?? null);

  const handleFile = async (loaded: LoadedFile) => {
    setFile(loaded);
    setResult(null);
    setError(null);
    try {
      setMetaReport(await engines.img.inspectMetadata(loaded.bytes));
    } catch (err) {
      setError(err);
    }
  };

  const handleStrip = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    const start = performance.now();
    try {
      setResult(await engines.img.stripMetadata(file.bytes));
      setDurationMs(performance.now() - start);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const outName = `clean.${result?.suggestedExt ?? 'png'}`;
  const actions = (
    <ActionBar
      primaryLabel="Strip EXIF Losslessly"
      primaryIcon={<ImageIcon className="h-4 w-4" />}
      onPrimary={() => void handleStrip()}
      primaryDisabled={!file}
      primaryBusy={busy}
      binary={result ? { bytes: result.bytes, filename: outName, mimeType: result.mimeType } : null}
    />
  );

  return (
    <ToolShell
      tool={EXIF_TOOL}
      cliCommand={EXIF_TOOL.cliTemplate()}
      inputPanel={
        <OptionGroup title="Inspect & Clean Image Metadata">
          <FileDropzone
            accept="image/*"
            label="Drop a photo (JPG, PNG, WebP)"
            file={file}
            onFile={(f) => void handleFile(f)}
            onClear={() => {
              setFile(null);
              setMetaReport(null);
              setResult(null);
            }}
          />
          {metaReport && (
            <div className="rounded-xl border border-border-default bg-surface-subtle p-3 text-xs font-mono text-text-muted">
              <p className="font-semibold text-text-primary">
                {metaReport.format} · {metaReport.width}×{metaReport.height} ·{' '}
                {metaReport.metadataChunks.length} metadata chunks detected
              </p>
              {metaReport.metadataChunks.map((c, i) => (
                <p key={i} className="mt-1 text-status-warning">
                  • {c}
                </p>
              ))}
            </div>
          )}
          <div className="hidden lg:block pt-1">{actions}</div>
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          <PreviewCanvas
            beforeUrl={beforeUrl}
            afterUrl={afterUrl ?? beforeUrl}
            alt={outName}
            emptyState="Drop a photo to inspect embedded EXIF tags and strip metadata."
          />
          {result && (
            <ResultStatBar
              beforeBytes={file?.size}
              afterBytes={result.bytes.byteLength}
              durationMs={durationMs}
              items={[{ label: 'Output', value: result.suggestedExt.toUpperCase(), tone: 'success' }]}
            />
          )}
        </>
      }
      mobileActionBar={actions}
    />
  );
}

export function DesignColorTool() {
  const [hexColor, setHexColor] = useState('#EA580C');
  const [colorModels, setColorModels] = useState<ColorModels | null>(null);
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [palette, setPalette] = useState<ColorModels[]>([]);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    const t = setTimeout(async () => {
      try {
        setColorModels(await engines.img.convertColor(hexColor));
      } catch {
        // ignore partial hex
      }
    }, 80);
    return () => clearTimeout(t);
  }, [hexColor]);

  const handleFile = async (loaded: LoadedFile) => {
    setFile(loaded);
    setError(null);
    try {
      setPalette(await engines.img.extractPalette(loaded.bytes, 6));
    } catch (err) {
      setError(err);
    }
  };

  return (
    <ToolShell
      tool={COLOR_TOOL}
      cliCommand={COLOR_TOOL.cliTemplate({ hexColor })}
      inputPanel={
        <>
          <OptionGroup title="Pick or Enter Color">
            <div className="flex items-center gap-3">
              <input
                type="color"
                value={hexColor}
                onChange={(e) => setHexColor(e.target.value)}
                className="h-11 w-12 rounded-lg border border-border-default"
              />
              <input
                type="text"
                value={hexColor}
                onChange={(e) => setHexColor(e.target.value)}
                className="min-h-11 flex-1 rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-sm text-text-primary"
              />
            </div>
          </OptionGroup>

          <OptionGroup
            title="Extract Dominant Palette from Image"
            description="Optional: drop any photo to pull its top 6 dominant colors."
          >
            <FileDropzone
              accept="image/*"
              label="Drop an image to extract a color palette"
              file={file}
              onFile={(f) => void handleFile(f)}
              onClear={() => {
                setFile(null);
                setPalette([]);
              }}
            />
          </OptionGroup>
        </>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {colorModels && (
            <OptionGroup title="Color Space Conversions">
              <div
                className="h-16 rounded-xl border border-border-default"
                style={{ backgroundColor: colorModels.hex }}
              />
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 font-mono text-xs">
                {[
                  ['HEX', colorModels.hex],
                  ['RGB', `rgb(${colorModels.rgb.join(', ')})`],
                  ['HSL', colorModels.hsl],
                  ['CMYK', colorModels.cmyk],
                  ['OKLCH', colorModels.oklch],
                ].map(([k, v]) => (
                  <div
                    key={k}
                    className="rounded-xl border border-border-default bg-surface-subtle p-2.5"
                  >
                    <dt className="text-text-muted">{k}</dt>
                    <dd className="mt-0.5 font-semibold text-text-primary">{v}</dd>
                  </div>
                ))}
              </dl>
            </OptionGroup>
          )}
          {palette.length > 0 && (
            <OptionGroup title="Extracted Dominant Image Palette">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {palette.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() => setHexColor(c.hex)}
                    className="flex items-center gap-2 rounded-xl border border-border-default bg-surface-subtle p-2 text-left font-mono text-xs hover:border-accent"
                  >
                    <span
                      className="h-7 w-7 shrink-0 rounded-lg border border-border-strong"
                      style={{ backgroundColor: c.hex }}
                    />
                    <span>{c.hex}</span>
                  </button>
                ))}
              </div>
            </OptionGroup>
          )}
        </>
      }
    />
  );
}

export function DesignFaviconTool() {
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [appName, setAppName] = useState('Ogun App');
  const [result, setResult] = useState<BinaryResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [durationMs, setDurationMs] = useState<number | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);

  const beforeUrl = useBlobUrl(file?.bytes ?? null, file?.type ?? null);

  const handleGenerate = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    const start = performance.now();
    try {
      setResult(await engines.img.generateFaviconPack(file.bytes, appName));
      setDurationMs(performance.now() - start);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const actions = (
    <ActionBar
      primaryLabel="Generate Favicon ZIP Pack"
      primaryIcon={<ImageIcon className="h-4 w-4" />}
      onPrimary={() => void handleGenerate()}
      primaryDisabled={!file}
      primaryBusy={busy}
      binary={
        result
          ? { bytes: result.bytes, filename: 'favicon-pack.zip', mimeType: result.mimeType }
          : null
      }
    />
  );

  return (
    <ToolShell
      tool={FAVICON_TOOL}
      cliCommand={FAVICON_TOOL.cliTemplate()}
      inputPanel={
        <OptionGroup title="Source Icon & App Manifest">
          <FileDropzone
            accept="image/*"
            label="Drop a square logo or icon (PNG, JPG, WebP)"
            file={file}
            onFile={(loaded) => {
              setFile(loaded);
              setResult(null);
              setError(null);
            }}
            onClear={() => {
              setFile(null);
              setResult(null);
            }}
          />
          <input
            type="text"
            value={appName}
            onChange={(e) => setAppName(e.target.value)}
            placeholder="App name for site.webmanifest"
            className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3.5 text-sm text-text-primary"
          />
          <div className="hidden lg:block pt-1">{actions}</div>
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          <PreviewCanvas
            beforeUrl={beforeUrl}
            afterUrl={beforeUrl}
            alt="favicon-pack.zip"
            emptyState="Drop a source icon to generate favicon.ico, Apple/Android PNG icons, and site.webmanifest."
          />
          {result && (
            <ResultStatBar
              beforeBytes={file?.size}
              afterBytes={result.bytes.byteLength}
              durationMs={durationMs}
              items={[{ label: 'Output', value: 'ZIP', tone: 'success' }]}
            />
          )}
        </>
      }
      mobileActionBar={actions}
    />
  );
}

export default ImgConvertTool;
