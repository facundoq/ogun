import { Check, Copy, Image as ImageIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { HexColorPicker } from 'react-colorful';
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
import { copyText } from '../../platform';
import { getToolById } from '../../registry/tools';

const CONVERT_TOOL = getToolById('img-convert');
const COMPRESS_TOOL = getToolById('img-compress');
const EDIT_TOOL = getToolById('img-edit');
const EXIF_TOOL = getToolById('img-exif');
const COLOR_TOOL = getToolById('design-color');
const PALETTE_TOOL = getToolById('design-palette');
const FAVICON_TOOL = getToolById('design-favicon');

function inferImageMimeFromFile(file: LoadedFile | null): string | null {
  if (!file) return null;
  if (file.type && file.type.startsWith('image/')) return file.type;
  const ext = file.name.split('.').pop()?.toLowerCase();
  const map: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    bmp: 'image/bmp',
    svg: 'image/svg+xml',
    ico: 'image/x-icon',
    avif: 'image/avif',
  };
  return (ext && map[ext]) || 'image/png';
}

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

async function compressImageLocally(
  bytes: Uint8Array,
  sourceMime: string | null,
  format: 'webp' | 'jpeg',
  quality: number,
  maxWidth: number,
): Promise<BinaryResult> {
  const targetMime = format === 'webp' ? 'image/webp' : 'image/jpeg';
  const targetExt = format === 'webp' ? 'webp' : 'jpg';

  if (typeof document !== 'undefined' && typeof Image !== 'undefined') {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const srcUrl = URL.createObjectURL(new Blob([copy.buffer], { type: sourceMime ?? 'image/png' }));
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Failed to decode image for compression'));
        el.src = srcUrl;
      });
      const srcW = img.naturalWidth || img.width;
      const srcH = img.naturalHeight || img.height;
      const outW = maxWidth > 0 && srcW > maxWidth ? maxWidth : srcW;
      const outH = Math.max(1, Math.round(srcH * (outW / Math.max(1, srcW))));
      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        if (format === 'jpeg') {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, outW, outH);
        }
        ctx.drawImage(img, 0, 0, outW, outH);
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, targetMime, Math.min(1, Math.max(0.1, quality / 100))),
        );
        if (blob && blob.type === targetMime) {
          const outBytes = new Uint8Array(await blob.arrayBuffer());
          return {
            bytes: outBytes,
            mimeType: targetMime,
            suggestedExt: targetExt,
            stats: {
              inputBytes: bytes.byteLength,
              width: outW,
              height: outH,
            },
          };
        }
      }
    } finally {
      URL.revokeObjectURL(srcUrl);
    }
  }

  return engines.img.processImage(bytes, {
    format,
    quality,
    width: maxWidth > 0 ? maxWidth : undefined,
  });
}

export function ImgConvertTool() {
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [format, setFormat] = useState<'webp' | 'png' | 'jpeg' | 'gif' | 'bmp' | 'ico'>('webp');

  const [result, setResult] = useState<BinaryResult | null>(null);
  const [durationMs, setDurationMs] = useState<number | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const runIdRef = useRef(0);

  const beforeUrl = useBlobUrl(file?.bytes ?? null, inferImageMimeFromFile(file));
  const afterUrl = useBlobUrl(result?.bytes ?? null, result?.mimeType ?? null);

  useEffect(() => {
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
        const out = await engines.img.processImage(file.bytes, {
          format,
          quality: 92,
        });
        if (runIdRef.current !== id) return;
        setResult(out);
        setDurationMs(performance.now() - start);
      } catch (err) {
        if (runIdRef.current !== id) return;
        setError(err);
      }
    }, 120);
    return () => clearTimeout(timer);
  }, [file, format]);

  const sourceStem =
    file?.name.replace(/^.*[\\/]/, '').replace(/\.[^./\\]+$/, '') || 'ogun-image';
  const outName = `${sourceStem}.${result?.suggestedExt ?? format}`;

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

          <OptionGroup title="Output Format">
            <SegmentedControl
              label="Target Format"
              options={[
                { value: 'webp', label: 'WebP' },
                { value: 'png', label: 'PNG' },
                { value: 'jpeg', label: 'JPG' },
                { value: 'gif', label: 'GIF' },
                { value: 'bmp', label: 'BMP' },
                { value: 'ico', label: 'ICO' },
              ]}
              value={format}
              onChange={setFormat}
            />
          </OptionGroup>
        </>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {result && (
            <>
              <PreviewCanvas
                beforeUrl={beforeUrl}
                afterUrl={afterUrl}
                alt={outName}
                showMatteToggle={false}
              />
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

export function ImgCompressTool() {
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [format, setFormat] = useState<'webp' | 'jpeg'>('webp');
  const [quality, setQuality] = useState(75);
  const [maxWidth, setMaxWidth] = useState(0);

  const [result, setResult] = useState<BinaryResult | null>(null);
  const [durationMs, setDurationMs] = useState<number | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const runIdRef = useRef(0);

  const sourceMime = inferImageMimeFromFile(file);
  const beforeUrl = useBlobUrl(file?.bytes ?? null, sourceMime);
  const afterUrl = useBlobUrl(result?.bytes ?? null, result?.mimeType ?? null);

  useEffect(() => {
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
        const out = await compressImageLocally(file.bytes, sourceMime, format, quality, maxWidth);
        if (runIdRef.current !== id) return;
        setResult(out);
        setDurationMs(performance.now() - start);
      } catch (err) {
        if (runIdRef.current !== id) return;
        setError(err);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [file, sourceMime, format, quality, maxWidth]);

  const sourceStem =
    file?.name.replace(/^.*[\\/]/, '').replace(/\.[^./\\]+$/, '') || 'ogun-image';
  const outName = `${sourceStem}_compressed.${result?.suggestedExt ?? (format === 'jpeg' ? 'jpg' : format)}`;

  return (
    <ToolShell
      tool={COMPRESS_TOOL}
      cliCommand={COMPRESS_TOOL.cliTemplate({
        format,
        quality,
        width: maxWidth > 0 ? maxWidth : undefined,
      })}
      inputPanel={
        <>
          <OptionGroup title="Source Image">
            <FileDropzone
              accept="image/*"
              label="Drop an image to compress (PNG, JPG, WebP)"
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

          <OptionGroup title="Compression Settings">
            <SegmentedControl
              label="Output Format"
              options={[
                { value: 'webp', label: 'WebP' },
                { value: 'jpeg', label: 'JPG' },
              ]}
              value={format}
              onChange={setFormat}
            />
            <SliderField
              label="Quality"
              value={quality}
              min={10}
              max={95}
              step={1}
              defaultValue={75}
              unit="%"
              onChange={setQuality}
            />
            <SliderField
              label="Max Width (0 = original)"
              value={maxWidth}
              min={0}
              max={3840}
              step={64}
              defaultValue={0}
              unit="px"
              onChange={setMaxWidth}
            />
          </OptionGroup>
        </>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {result && (
            <>
              <PreviewCanvas
                beforeUrl={beforeUrl}
                afterUrl={afterUrl}
                alt={outName}
                showMatteToggle={false}
              />
              <ResultStatBar
                beforeBytes={file?.size}
                afterBytes={result.bytes.byteLength}
                durationMs={durationMs}
                items={[
                  { label: 'Quality', value: `${quality}%` },
                  ...(result.stats.width
                    ? [{ label: 'Dimensions', value: `${result.stats.width}×${result.stats.height}` }]
                    : []),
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

export function ImgEditTool() {
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [format, setFormat] = useState<'png' | 'webp' | 'jpeg'>('png');
  const [targetWidth, setTargetWidth] = useState(0);
  const [rotateDeg, setRotateDeg] = useState<'0' | '90' | '180' | '270'>('0');
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [brightness, setBrightness] = useState(0);
  const [contrast, setContrast] = useState(0);
  const [grayscale, setGrayscale] = useState(false);
  const [invert, setInvert] = useState(false);
  const [sharpen, setSharpen] = useState(false);
  const [shapeMask, setShapeMask] = useState<'none' | 'rounded' | 'circle' | 'polaroid'>('none');
  const [borderPx, setBorderPx] = useState(0);
  const [borderColor, setBorderColor] = useState('#18181B');
  const [watermark, setWatermark] = useState('');

  const [result, setResult] = useState<BinaryResult | null>(null);
  const [durationMs, setDurationMs] = useState<number | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const runIdRef = useRef(0);

  const beforeUrl = useBlobUrl(file?.bytes ?? null, inferImageMimeFromFile(file));
  const afterUrl = useBlobUrl(result?.bytes ?? null, result?.mimeType ?? null);

  useEffect(() => {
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
        const deg = Number(rotateDeg);
        const out = await engines.img.processImage(file.bytes, {
          format,
          quality: 92,
          width: targetWidth > 0 ? targetWidth : undefined,
          rotateDeg: deg > 0 ? deg : undefined,
          flipH,
          flipV,
          shapeMask: shapeMask === 'none' ? undefined : shapeMask,
          borderPx: borderPx > 0 ? borderPx : undefined,
          borderColor: borderPx > 0 ? borderColor : undefined,
          filters: {
            brightness,
            contrast,
            grayscale,
            invert,
            sharpen,
          },
          watermarkText: watermark.trim() || undefined,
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
  }, [
    file,
    format,
    targetWidth,
    rotateDeg,
    flipH,
    flipV,
    brightness,
    contrast,
    grayscale,
    invert,
    sharpen,
    shapeMask,
    borderPx,
    borderColor,
    watermark,
  ]);

  const sourceStem =
    file?.name.replace(/^.*[\\/]/, '').replace(/\.[^./\\]+$/, '') || 'ogun-image';
  const outName = `${sourceStem}_edited.${result?.suggestedExt ?? (format === 'jpeg' ? 'jpg' : format)}`;

  return (
    <ToolShell
      tool={EDIT_TOOL}
      cliCommand={EDIT_TOOL.cliTemplate({
        format,
        width: targetWidth > 0 ? targetWidth : undefined,
        rotateDeg: Number(rotateDeg) > 0 ? Number(rotateDeg) : undefined,
        grayscale: grayscale || undefined,
        watermark: watermark.trim() || undefined,
      })}
      inputPanel={
        <>
          <OptionGroup title="Source Image">
            <FileDropzone
              accept="image/*"
              label="Drop an image to edit (PNG, JPG, WebP, GIF, BMP)"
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

          <OptionGroup title="Transform & Resize">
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
            <SegmentedControl
              label="Rotate"
              options={[
                { value: '0', label: '0°' },
                { value: '90', label: '90°' },
                { value: '180', label: '180°' },
                { value: '270', label: '270°' },
              ]}
              value={rotateDeg}
              onChange={setRotateDeg}
            />
            <ToggleField label="Flip horizontal" checked={flipH} onChange={setFlipH} />
            <ToggleField label="Flip vertical" checked={flipV} onChange={setFlipV} />
          </OptionGroup>

          <OptionGroup title="Adjustments & Filters">
            <SliderField
              label="Brightness"
              value={brightness}
              min={-100}
              max={100}
              step={2}
              defaultValue={0}
              onChange={setBrightness}
            />
            <SliderField
              label="Contrast"
              value={contrast}
              min={-100}
              max={100}
              step={2}
              defaultValue={0}
              onChange={setContrast}
            />
            <ToggleField label="Grayscale" checked={grayscale} onChange={setGrayscale} />
            <ToggleField label="Invert colors" checked={invert} onChange={setInvert} />
            <ToggleField label="Sharpen" checked={sharpen} onChange={setSharpen} />
          </OptionGroup>

          <AdvancedAccordion title="Framing, Watermark & Output Format">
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
            <SliderField
              label="Border Width"
              value={borderPx}
              min={0}
              max={64}
              step={2}
              defaultValue={0}
              unit="px"
              onChange={setBorderPx}
            />
            {borderPx > 0 && (
              <div className="flex items-center gap-3">
                <span className="text-xs font-medium text-text-muted">Border Color</span>
                <input
                  type="color"
                  aria-label="Border color"
                  value={borderColor}
                  onChange={(e) => setBorderColor(e.target.value)}
                  className="h-9 w-12 cursor-pointer rounded-lg border border-border-default bg-surface-card p-0.5"
                />
                <span className="font-mono text-xs text-text-primary">{borderColor}</span>
              </div>
            )}
            <input
              type="text"
              aria-label="Optional text watermark"
              value={watermark}
              onChange={(e) => setWatermark(e.target.value)}
              placeholder="Optional text watermark..."
              className="min-h-11 rounded-xl border border-border-default bg-surface-card px-3 font-mono text-xs text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
            <SegmentedControl
              label="Output Format"
              options={[
                { value: 'png', label: 'PNG' },
                { value: 'webp', label: 'WebP' },
                { value: 'jpeg', label: 'JPG' },
              ]}
              value={format}
              onChange={setFormat}
            />
          </AdvancedAccordion>
        </>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {result && (
            <>
              <PreviewCanvas
                beforeUrl={beforeUrl}
                afterUrl={afterUrl}
                alt={outName}
                showMatteToggle={shapeMask !== 'none'}
              />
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

export function ImgExifTool() {
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [metaReport, setMetaReport] = useState<ImageMetadataReport | null>(null);
  const [result, setResult] = useState<BinaryResult | null>(null);
  const [durationMs, setDurationMs] = useState<number | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);

  const handleFile = async (loaded: LoadedFile) => {
    setFile(loaded);
    setMetaReport(null);
    setResult(null);
    setError(null);
    const start = performance.now();
    try {
      const [meta, stripped] = await Promise.all([
        engines.img.inspectMetadata(loaded.bytes),
        engines.img.stripMetadata(loaded.bytes),
      ]);
      setMetaReport(meta);
      setResult(stripped);
      setDurationMs(performance.now() - start);
    } catch (err) {
      setError(err);
    }
  };

  const sourceStem =
    file?.name.replace(/^.*[\\/]/, '').replace(/\.[^./\\]+$/, '') || 'image';
  const outName = `${sourceStem}_clean.${result?.suggestedExt ?? 'png'}`;

  return (
    <ToolShell
      tool={EXIF_TOOL}
      cliCommand={EXIF_TOOL.cliTemplate()}
      inputPanel={
        <OptionGroup
          title="Inspect & Clean Image Metadata"
          description="Automatically inspects EXIF chunks and produces a clean, metadata-free copy as soon as you drop a photo."
        >
          <FileDropzone
            accept="image/*"
            label="Drop a photo (JPG, PNG, WebP)"
            file={file}
            onFile={(f) => void handleFile(f)}
            onClear={() => {
              setFile(null);
              setMetaReport(null);
              setResult(null);
              setError(null);
            }}
          />
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {metaReport && (
            <OptionGroup title="Metadata Report">
              <div className="rounded-xl border border-border-default bg-surface-subtle p-3.5 text-xs font-mono text-text-muted">
                <p className="font-semibold text-text-primary">
                  {metaReport.format} · {metaReport.width}×{metaReport.height} ·{' '}
                  {metaReport.metadataChunks.length} metadata chunks detected
                </p>
                {metaReport.metadataChunks.length > 0 ? (
                  metaReport.metadataChunks.map((c, i) => (
                    <p key={i} className="mt-1.5 text-status-warning">
                      • {c}
                    </p>
                  ))
                ) : (
                  <p className="mt-1.5 text-status-success">
                    No embedded EXIF/metadata chunks found.
                  </p>
                )}
              </div>
            </OptionGroup>
          )}
          {result && (
            <OptionGroup title="Metadata-Free Output">
              <ResultStatBar
                beforeBytes={file?.size}
                afterBytes={result.bytes.byteLength}
                durationMs={durationMs}
                items={[
                  { label: 'File', value: outName, tone: 'success' },
                  { label: 'Format', value: result.suggestedExt.toUpperCase() },
                ]}
              />
              <ActionBar
                binary={{ bytes: result.bytes, filename: outName, mimeType: result.mimeType }}
              />
            </OptionGroup>
          )}
        </>
      }
    />
  );
}

export function DesignColorTool() {
  const [hexColor, setHexColor] = useState('#EA580C');
  const [colorModels, setColorModels] = useState<ColorModels | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    const t = setTimeout(async () => {
      try {
        setError(null);
        setColorModels(await engines.img.convertColor(hexColor));
      } catch {
        // ignore partial hex while typing
      }
    }, 80);
    return () => clearTimeout(t);
  }, [hexColor]);

  const safeHex = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(hexColor.trim())
    ? hexColor.trim()
    : '#EA580C';

  const handleCopy = async (key: string, value: string) => {
    const ok = await copyText(value);
    if (ok) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
    }
  };

  return (
    <ToolShell
      tool={COLOR_TOOL}
      cliCommand={COLOR_TOOL.cliTemplate({ hexColor })}
      inputPanel={
        <OptionGroup title="Pick or Enter Color">
          <HexColorPicker
            color={safeHex}
            onChange={(next) => setHexColor(next.toUpperCase())}
            style={{ width: '100%', height: '180px' }}
          />
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="h-11 w-11 shrink-0 rounded-xl border border-border-default"
              style={{ backgroundColor: safeHex }}
            />
            <input
              type="text"
              aria-label="Hex color"
              value={hexColor}
              onChange={(e) => setHexColor(e.target.value)}
              className="min-h-11 flex-1 rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
          </div>
        </OptionGroup>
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
                  <button
                    key={k}
                    type="button"
                    onClick={() => void handleCopy(k, v)}
                    title={`Copy ${k}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border-default bg-surface-subtle p-2.5 text-left hover:border-accent"
                  >
                    <div className="min-w-0">
                      <dt className="text-text-muted">{k}</dt>
                      <dd className="mt-0.5 truncate font-semibold text-text-primary">{v}</dd>
                    </div>
                    {copiedKey === k ? (
                      <Check className="h-3.5 w-3.5 shrink-0 text-status-success" />
                    ) : (
                      <Copy className="h-3.5 w-3.5 shrink-0 text-text-muted" />
                    )}
                  </button>
                ))}
              </dl>
            </OptionGroup>
          )}
        </>
      }
    />
  );
}

export function DesignPaletteTool() {
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [count, setCount] = useState(6);
  const [palette, setPalette] = useState<ColorModels[]>([]);
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!file) {
      setPalette([]);
      return;
    }
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        setError(null);
        const extracted = await engines.img.extractPalette(file.bytes, count);
        if (!cancelled) setPalette(extracted);
      } catch (err) {
        if (!cancelled) setError(err);
      }
    }, 80);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [file, count]);

  const handleCopyHex = async (hex: string) => {
    const ok = await copyText(hex);
    if (ok) {
      setCopiedHex(hex);
      setTimeout(() => setCopiedHex(null), 1500);
    }
  };

  return (
    <ToolShell
      tool={PALETTE_TOOL}
      cliCommand={PALETTE_TOOL.cliTemplate({ count })}
      inputPanel={
        <OptionGroup
          title="Source Image"
          description="Drop any image to extract its dominant color swatches locally."
        >
          <FileDropzone
            accept="image/*"
            label="Drop an image to extract a color palette"
            file={file}
            onFile={(f) => {
              setError(null);
              setFile(f);
            }}
            onClear={() => {
              setFile(null);
              setPalette([]);
              setError(null);
            }}
          />
          <SliderField
            label="Palette Size"
            value={count}
            min={2}
            max={12}
            step={1}
            defaultValue={6}
            unit=" colors"
            onChange={setCount}
          />
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {palette.length > 0 && (
            <OptionGroup title={`Extracted Palette (${palette.length} Colors)`}>
              <div className="flex h-12 overflow-hidden rounded-xl border border-border-default">
                {palette.map((c) => (
                  <div
                    key={c.hex}
                    className="flex-1"
                    style={{ backgroundColor: c.hex }}
                    title={c.hex}
                  />
                ))}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {palette.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() => void handleCopyHex(c.hex)}
                    title={`Copy ${c.hex}`}
                    className="flex items-center justify-between gap-2.5 rounded-xl border border-border-default bg-surface-subtle p-2.5 text-left font-mono text-xs hover:border-accent"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="h-9 w-9 shrink-0 rounded-lg border border-border-strong"
                        style={{ backgroundColor: c.hex }}
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-text-primary">{c.hex}</div>
                        <div className="truncate text-[11px] text-text-muted">
                          rgb({c.rgb.join(', ')})
                        </div>
                        <div className="truncate text-[11px] text-text-muted">{c.oklch}</div>
                      </div>
                    </div>
                    {copiedHex === c.hex ? (
                      <Check className="h-3.5 w-3.5 shrink-0 text-status-success" />
                    ) : (
                      <Copy className="h-3.5 w-3.5 shrink-0 text-text-muted" />
                    )}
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
      verticalOnDesktop
      primaryLabel="Generate Favicon ZIP Pack"
      primaryIcon={<ImageIcon className="h-4 w-4" />}
      onPrimary={() => void handleGenerate()}
      primaryDisabled={!file}
      primaryBusy={busy}
    />
  );

  return (
    <ToolShell
      tool={FAVICON_TOOL}
      cliCommand={FAVICON_TOOL.cliTemplate()}
      actionBar={actions}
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
            aria-label="App name for site.webmanifest"
            value={appName}
            onChange={(e) => setAppName(e.target.value)}
            placeholder="App name for site.webmanifest"
            className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3.5 text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
          />
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {result && (
            <OptionGroup title="Favicon Pack Ready">
              <ResultStatBar
                beforeBytes={file?.size}
                afterBytes={result.bytes.byteLength}
                durationMs={durationMs}
                items={[
                  { label: 'File', value: 'favicon-pack.zip', tone: 'success' },
                  { label: 'Output', value: 'ZIP' },
                ]}
              />
              <ActionBar
                binary={{
                  bytes: result.bytes,
                  filename: 'favicon-pack.zip',
                  mimeType: result.mimeType,
                }}
              />
            </OptionGroup>
          )}
        </>
      }
    />
  );
}

export default ImgConvertTool;
