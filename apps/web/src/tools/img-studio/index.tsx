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

const TOOL = getToolById('img-studio');

type ImgTab = 'convert' | 'exif' | 'colors' | 'favicons';

export default function ImgStudioTool() {
  const [tab, setTab] = useState<ImgTab>('convert');
  const [file, setFile] = useState<LoadedFile | null>(null);

  // Convert / Compress / Transform options
  const [format, setFormat] = useState<'png' | 'jpeg' | 'webp' | 'gif' | 'bmp' | 'ico'>('webp');
  const [quality, setQuality] = useState(82);
  const [targetWidth, setTargetWidth] = useState(0);
  const [rotateDeg, setRotateDeg] = useState(0);
  const [grayscale, setGrayscale] = useState(false);
  const [watermark, setWatermark] = useState('');
  const [shapeMask, setShapeMask] = useState<'none' | 'circle' | 'rounded' | 'polaroid'>('none');

  // Colors & Palette
  const [hexColor, setHexColor] = useState('#EA580C');
  const [colorModels, setColorModels] = useState<ColorModels | null>(null);
  const [palette, setPalette] = useState<ColorModels[]>([]);

  // EXIF & Favicons
  const [metaReport, setMetaReport] = useState<ImageMetadataReport | null>(null);
  const [appName, setAppName] = useState('Ogun App');

  const [beforeUrl, setBeforeUrl] = useState<string | null>(null);
  const [afterUrl, setAfterUrl] = useState<string | null>(null);
  const [result, setResult] = useState<BinaryResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [durationMs, setDurationMs] = useState<number | undefined>(undefined);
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
    if (!result || result.mimeType === 'application/zip') return setAfterUrl(null);
    const copy = new Uint8Array(result.bytes.byteLength);
    copy.set(result.bytes);
    const url = URL.createObjectURL(new Blob([copy.buffer], { type: result.mimeType }));
    setAfterUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [result]);

  useEffect(() => {
    if (tab !== 'colors') return;
    const t = setTimeout(async () => {
      try {
        setColorModels(await engines.img.convertColor(hexColor));
      } catch {
        // ignore partial hex
      }
    }, 80);
    return () => clearTimeout(t);
  }, [tab, hexColor]);

  const handleFile = async (loaded: LoadedFile) => {
    setFile(loaded);
    setResult(null);
    setError(null);
    try {
      const [meta, pal] = await Promise.all([
        engines.img.inspectMetadata(loaded.bytes),
        engines.img.extractPalette(loaded.bytes, 6),
      ]);
      setMetaReport(meta);
      setPalette(pal);
    } catch (err) {
      setError(err);
    }
  };

  const handleRun = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    const start = performance.now();
    try {
      let out: BinaryResult;
      if (tab === 'convert') {
        out = await engines.img.processImage(file.bytes, {
          format,
          quality,
          width: targetWidth > 0 ? targetWidth : undefined,
          rotateDeg: rotateDeg || undefined,
          shapeMask: shapeMask === 'none' ? undefined : shapeMask,
          filters: { grayscale },
          watermarkText: watermark.trim() || undefined,
        });
      } else if (tab === 'exif') {
        out = await engines.img.stripMetadata(file.bytes);
      } else {
        out = await engines.img.generateFaviconPack(file.bytes, appName);
      }
      setResult(out);
      setDurationMs(performance.now() - start);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const outName =
    tab === 'favicons'
      ? 'favicon-pack.zip'
      : `ogun-image.${result?.suggestedExt ?? format}`;

  const actions =
    tab === 'colors' ? null : (
      <ActionBar
        primaryLabel={
          tab === 'exif'
            ? 'Strip EXIF Losslessly'
            : tab === 'favicons'
              ? 'Generate Favicon ZIP Pack'
              : `Convert & Export ${format.toUpperCase()}`
        }
        primaryIcon={<ImageIcon className="h-4 w-4" />}
        onPrimary={() => void handleRun()}
        primaryDisabled={!file}
        primaryBusy={busy}
        binary={result ? { bytes: result.bytes, filename: outName, mimeType: result.mimeType } : null}
      />
    );

  const inputPanel = (
    <>
      <OptionGroup title="Image & Graphics Studio">
        <SegmentedControl
          options={[
            { value: 'convert', label: 'Convert/Edit' },
            { value: 'exif', label: 'EXIF Strip' },
            { value: 'colors', label: 'Color/Palette' },
            { value: 'favicons', label: 'Favicons' },
          ]}
          value={tab}
          onChange={setTab}
        />
        <FileDropzone
          accept="image/*"
          label="Drop an image (PNG, JPG, WebP, GIF, BMP)"
          file={file}
          onFile={(f) => void handleFile(f)}
          onClear={() => {
            setFile(null);
            setResult(null);
            setMetaReport(null);
            setPalette([]);
          }}
        />
      </OptionGroup>

      <OptionGroup title="Settings">
        {tab === 'convert' && (
          <>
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
            <SliderField label="Quality" value={quality} min={10} max={100} defaultValue={82} unit="%" onChange={setQuality} />
            <SliderField label="Resize Width (0 = keep)" value={targetWidth} min={0} max={4096} step={16} defaultValue={0} unit="px" onChange={setTargetWidth} />
            <AdvancedAccordion title="Transform, Framing & Watermark">
              <SliderField label="Rotate" value={rotateDeg} min={0} max={270} step={90} defaultValue={0} unit="°" onChange={setRotateDeg} />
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
          </>
        )}

        {tab === 'colors' && (
          <div className="flex items-center gap-3">
            <input type="color" value={hexColor} onChange={(e) => setHexColor(e.target.value)} className="h-11 w-12 rounded-lg border border-border-default" />
            <input
              type="text"
              value={hexColor}
              onChange={(e) => setHexColor(e.target.value)}
              className="min-h-11 flex-1 rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-sm text-text-primary"
            />
          </div>
        )}

        {tab === 'favicons' && (
          <input
            type="text"
            value={appName}
            onChange={(e) => setAppName(e.target.value)}
            placeholder="App name for site.webmanifest"
            className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3.5 text-sm text-text-primary"
          />
        )}

        {tab === 'exif' && metaReport && (
          <div className="text-xs font-mono text-text-muted">
            <p>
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

        {actions && <div className="hidden lg:block pt-1">{actions}</div>}
      </OptionGroup>
    </>
  );

  const outputPanel = (
    <>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      {tab === 'colors' ? (
        <>
          {colorModels && (
            <OptionGroup title="Color Space Conversions">
              <div className="h-16 rounded-xl border border-border-default" style={{ backgroundColor: colorModels.hex }} />
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 font-mono text-xs">
                {[
                  ['HEX', colorModels.hex],
                  ['RGB', `rgb(${colorModels.rgb.join(', ')})`],
                  ['HSL', colorModels.hsl],
                  ['CMYK', colorModels.cmyk],
                  ['OKLCH', colorModels.oklch],
                ].map(([k, v]) => (
                  <div key={k} className="rounded-xl border border-border-default bg-surface-subtle p-2.5">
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
                    className="flex items-center gap-2 rounded-xl border border-border-default bg-surface-subtle p-2 text-left font-mono text-xs"
                  >
                    <span className="h-7 w-7 shrink-0 rounded-lg border border-border-strong" style={{ backgroundColor: c.hex }} />
                    <span>{c.hex}</span>
                  </button>
                ))}
              </div>
            </OptionGroup>
          )}
        </>
      ) : (
        <>
          <PreviewCanvas
            beforeUrl={beforeUrl}
            afterUrl={afterUrl ?? beforeUrl}
            alt={outName}
            emptyState="Drop an image to convert, compress, strip EXIF, or generate a Favicon Pack."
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
      )}
    </>
  );

  return (
    <ToolShell
      tool={TOOL}
      cliCommand={TOOL.cliTemplate({ tab, format, hexColor })}
      inputPanel={inputPanel}
      outputPanel={outputPanel}
      mobileActionBar={actions}
    />
  );
}
