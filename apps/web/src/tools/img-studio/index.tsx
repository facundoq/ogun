import { Check, Copy, Image as ImageIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { HexColorPicker } from 'react-colorful';
import { useTranslation } from 'react-i18next';
import {
  ActionBar,
  AdvancedAccordion,
  BatchInputList,
  BatchOutputList,
  deduplicateFilename,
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
  type BatchOutputEntry,
  type LoadedFile,
} from '../../components/ui';
import {
  engines,
  type BinaryResult,
  type ColorModels,
  type ImageMetadataReport,
  type ToolProgress,
} from '../../engines';
import {
  encodeAdvancedImage,
  normalizeImageInput,
  resolveTargetDimensions,
  type ImageResizeOptions,
} from '../../engines/imageCodecs';
import { copyText, useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';

const CONVERT_TOOL = getToolById('img-convert');
const EDIT_TOOL = getToolById('img-edit');
const EXIF_TOOL = getToolById('img-exif');
const COLOR_TOOL = getToolById('design-color');
const PALETTE_TOOL = getToolById('design-palette');
const FAVICON_TOOL = getToolById('design-favicon');

type ConvertFormat = 'webp' | 'avif' | 'jxl' | 'png' | 'jpeg' | 'gif' | 'bmp' | 'ico';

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
    jxl: 'image/jxl',
    heic: 'image/heic',
    heif: 'image/heif',
  };
  return (ext && map[ext]) || 'image/png';
}

function getFileStem(name: string | undefined, fallback = 'ogun-image'): string {
  return name?.replace(/^.*[\\/]/, '').replace(/\.[^./\\]+$/, '') || fallback;
}

function useBlobUrl(bytes: Uint8Array | null, mimeType: string | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (
      !bytes ||
      !mimeType ||
      mimeType === 'application/zip' ||
      mimeType === 'image/heic' ||
      mimeType === 'image/heif' ||
      mimeType === 'image/jxl'
    ) {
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

type ConvertResizeMode = 'original' | 'maxWidth' | 'scale' | 'resolution';

interface ConvertSingleOptions extends ImageResizeOptions {
  quality: number;
  pngCompression: number;
}

async function convertSingleImage(
  file: LoadedFile,
  format: ConvertFormat,
  opts: ConvertSingleOptions,
): Promise<BinaryResult> {
  const sourceMime = inferImageMimeFromFile(file);
  const resizeOpts: ImageResizeOptions = {
    maxWidth: opts.maxWidth,
    width: opts.width,
    height: opts.height,
    scaleFactor: opts.scaleFactor,
  };
  if (format === 'avif' || format === 'jxl') {
    return encodeAdvancedImage(file.bytes, file.name, sourceMime, format, {
      quality: opts.quality,
      ...resizeOpts,
    });
  }
  if (format === 'jpeg') {
    try {
      return await encodeAdvancedImage(file.bytes, file.name, sourceMime, 'mozjpeg', {
        quality: opts.quality,
        ...resizeOpts,
      });
    } catch {
      // Fall back to Rust WASM JPEG encoder if MozJPEG WASM fails to initialize
    }
  }
  if (format === 'png' && opts.pngCompression > 0) {
    try {
      return await encodeAdvancedImage(file.bytes, file.name, sourceMime, 'oxipng', {
        oxipngLevel: opts.pngCompression,
        ...resizeOpts,
      });
    } catch {
      // Fall back to Rust WASM PNG encoder if OxiPNG WASM fails to initialize
    }
  }
  if (format === 'webp') {
    try {
      return await encodeAdvancedImage(file.bytes, file.name, sourceMime, 'webp', {
        quality: opts.quality,
        ...resizeOpts,
      });
    } catch {
      // Fall back to Rust WASM WebP encoder
    }
  }

  const normalized = await normalizeImageInput(file.bytes, file.name, file.type);
  let targetW = opts.width;
  let targetH = opts.height;
  const needsScale = opts.scaleFactor && Math.abs(opts.scaleFactor - 1) > 1e-4;
  const needsMaxWidth = !targetW && !targetH && opts.maxWidth && opts.maxWidth > 0;
  if (needsScale || needsMaxWidth) {
    const meta = await engines.img.inspectMetadata(normalized.bytes);
    const dims = resolveTargetDimensions(meta.width, meta.height, resizeOpts);
    targetW = dims.width;
    targetH = dims.height;
  }
  return engines.img.processImage(normalized.bytes, {
    format,
    quality: opts.quality,
    width: targetW,
    height: targetH,
    preserveAspect: !(targetW && targetH),
  });
}

export function ImgConvertTool() {
  const { t } = useTranslation('tools-image');
  const [files, setFiles] = useState<LoadedFile[]>([]);
  const [format, setFormat] = useState<ConvertFormat>('webp');
  const [quality, setQuality] = useState(85);
  const [pngCompression, setPngCompression] = useState(2);
  const [resizeMode, setResizeMode] = useState<ConvertResizeMode>('original');
  const [maxWidth, setMaxWidth] = useState(0);
  const [scaleFactor, setScaleFactor] = useState(1);
  const [targetWidth, setTargetWidth] = useState('');
  const [targetHeight, setTargetHeight] = useState('');
  const [lockAspect, setLockAspect] = useState(true);
  const [sourceDims, setSourceDims] = useState<{ width: number; height: number } | null>(null);

  const [result, setResult] = useState<BinaryResult | null>(null);
  const [batchItems, setBatchItems] = useState<BatchOutputEntry[]>([]);
  const [batchZip, setBatchZip] = useState<BinaryResult | null>(null);
  const [progress, setProgress] = useState<ToolProgress | null>(null);
  const [durationMs, setDurationMs] = useState<number | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const runIdRef = useRef(0);

  useToolHandoff('img-convert', {
    onFiles: (incoming) => {
      if (incoming.length > 0) {
        setFiles(incoming);
        setResult(null);
        setBatchItems([]);
        setBatchZip(null);
      }
    },
  });

  const singleFile = files.length === 1 ? files[0] : null;
  const isBatch = files.length > 1;
  const beforeUrl = useBlobUrl(singleFile?.bytes ?? null, inferImageMimeFromFile(singleFile));
  const afterUrl = useBlobUrl(result?.bytes ?? null, result?.mimeType ?? null);

  // Inspect dimensions when a single source image is loaded to support aspect-locked resolution inputs
  useEffect(() => {
    if (!singleFile) {
      setSourceDims(null);
      return;
    }
    let cancelled = false;
    void normalizeImageInput(singleFile.bytes, singleFile.name, singleFile.type)
      .then((norm) => engines.img.inspectMetadata(norm.bytes))
      .then((meta) => {
        if (!cancelled) {
          setSourceDims({ width: meta.width, height: meta.height });
        }
      })
      .catch(() => {
        if (!cancelled) setSourceDims(null);
      });
    return () => {
      cancelled = true;
    };
  }, [singleFile]);

  const parsedW = Number.parseInt(targetWidth, 10);
  const parsedH = Number.parseInt(targetHeight, 10);
  const effectiveW =
    resizeMode === 'resolution' && Number.isFinite(parsedW) && parsedW > 0 ? parsedW : undefined;
  const effectiveH =
    resizeMode === 'resolution' && Number.isFinite(parsedH) && parsedH > 0 ? parsedH : undefined;
  const effectiveMaxWidth = resizeMode === 'maxWidth' && maxWidth > 0 ? maxWidth : undefined;
  const effectiveScale = resizeMode === 'scale' ? scaleFactor : undefined;

  useEffect(() => {
    const id = ++runIdRef.current;
    if (files.length === 0) {
      setResult(null);
      setBatchItems([]);
      setBatchZip(null);
      setProgress(null);
      setError(null);
      return;
    }

    const convertOpts: ConvertSingleOptions = {
      quality,
      pngCompression,
      maxWidth: effectiveMaxWidth,
      scaleFactor: effectiveScale,
      width: effectiveW,
      height: effectiveH,
    };

    const timer = setTimeout(async () => {
      const start = performance.now();
      setError(null);
      try {
        if (files.length === 1) {
          setBatchItems([]);
          setBatchZip(null);
          if (format === 'avif' || format === 'jxl' || format === 'jpeg') {
            setProgress({
              current: 1,
              total: 1,
              stage: t('imgStudio.convert.encodingStage', {
                codec: format === 'jpeg' ? 'MozJPEG' : format.toUpperCase(),
              }),
            });
          }
          const out = await convertSingleImage(files[0], format, convertOpts);
          if (runIdRef.current !== id) return;
          setResult(out);
          setDurationMs(performance.now() - start);
        } else {
          setResult(null);
          const usedNames = new Set<string>();
          const outputs: BatchOutputEntry[] = [];
          for (let i = 0; i < files.length; i++) {
            if (runIdRef.current !== id) return;
            const f = files[i];
            setProgress({
              current: i + 1,
              total: files.length,
              stage: t('imgStudio.convert.convertingStage', {
                current: i + 1,
                total: files.length,
                name: f.name,
              }),
            });
            const out = await convertSingleImage(f, format, convertOpts);
            const ext = out.suggestedExt || (format === 'jpeg' ? 'jpg' : format);
            const filename = deduplicateFilename(`${getFileStem(f.name)}.${ext}`, usedNames);
            outputs.push({
              filename,
              mimeType: out.mimeType,
              beforeBytes: f.size,
              bytes: out.bytes,
            });
          }
          if (runIdRef.current !== id) return;
          setProgress({
            current: files.length,
            total: files.length,
            stage: t('imgStudio.convert.packingZipStage'),
          });
          const zip = await engines.archive.create(
            outputs.map((o) => ({ name: o.filename, bytes: o.bytes })),
            'zip',
          );
          if (runIdRef.current !== id) return;
          setBatchItems(outputs);
          setBatchZip(zip);
          setDurationMs(performance.now() - start);
        }
      } catch (err) {
        if (runIdRef.current !== id) return;
        setError(err);
      } finally {
        if (runIdRef.current === id) setProgress(null);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [files, format, quality, pngCompression, effectiveMaxWidth, effectiveScale, effectiveW, effectiveH]);

  const supportsQuality =
    format === 'webp' || format === 'jpeg' || format === 'avif' || format === 'jxl';

  const handleWidthChange = (raw: string) => {
    setTargetWidth(raw);
    const w = Number.parseInt(raw, 10);
    if (lockAspect && sourceDims && Number.isFinite(w) && w > 0) {
      setTargetHeight(String(Math.max(1, Math.round((w * sourceDims.height) / sourceDims.width))));
    } else if (!raw.trim() && lockAspect) {
      setTargetHeight('');
    }
  };

  const handleHeightChange = (raw: string) => {
    setTargetHeight(raw);
    const h = Number.parseInt(raw, 10);
    if (lockAspect && sourceDims && Number.isFinite(h) && h > 0) {
      setTargetWidth(String(Math.max(1, Math.round((h * sourceDims.width) / sourceDims.height))));
    } else if (!raw.trim() && lockAspect) {
      setTargetWidth('');
    }
  };

  const outName = `${getFileStem(singleFile?.name)}.${result?.suggestedExt ?? (format === 'jpeg' ? 'jpg' : format)}`;
  const batchBeforeBytes = files.reduce((s, f) => s + f.size, 0);
  const batchAfterBytes = batchItems.reduce((s, o) => s + o.bytes.byteLength, 0);

  return (
    <ToolShell
      tool={CONVERT_TOOL}
      cliCommand={CONVERT_TOOL.cliTemplate({
        format,
        quality: supportsQuality ? quality : undefined,
        width: effectiveMaxWidth ?? effectiveW,
      })}
      inputPanel={
        <>
          <OptionGroup
            title={t('imgStudio.convert.sourceTitle')}
            info={t('imgStudio.convert.sourceInfo')}
          >
            <FileDropzone
              accept="image/*,.heic,.heif,.jxl,.avif"
              multiple
              label={t('imgStudio.convert.dropzone')}
              file={singleFile}
              onFile={(loaded) => {
                setFiles([loaded]);
                setResult(null);
                setBatchItems([]);
                setBatchZip(null);
                setError(null);
              }}
              onFiles={(loaded) => {
                setFiles(loaded);
                setResult(null);
                setBatchItems([]);
                setBatchZip(null);
                setError(null);
              }}
              onClear={() => {
                setFiles([]);
                setResult(null);
                setBatchItems([]);
                setBatchZip(null);
              }}
            />
            <BatchInputList
              files={files}
              onRemove={(idx) => setFiles((prev) => prev.filter((_, i) => i !== idx))}
              onClearAll={() => setFiles([])}
            />
          </OptionGroup>

          <OptionGroup title={t('imgStudio.convert.formatTitle')}>
            <SegmentedControl
              label={t('imgStudio.convert.targetFormat')}
              options={[
                { value: 'webp', label: 'WebP' },
                { value: 'avif', label: 'AVIF' },
                { value: 'jxl', label: 'JXL' },
                { value: 'png', label: 'PNG' },
                { value: 'jpeg', label: 'JPG' },
                { value: 'gif', label: 'GIF' },
                { value: 'bmp', label: 'BMP' },
                { value: 'ico', label: 'ICO' },
              ]}
              value={format}
              onChange={setFormat}
            />

            {supportsQuality && (
              <SliderField
                label={t('imgStudio.convert.qualityLabel', {
                  format: format === 'jpeg' ? 'JPEG' : format.toUpperCase(),
                })}
                value={quality}
                min={10}
                max={100}
                defaultValue={85}
                unit="%"
                onChange={setQuality}
              />
            )}

            {format === 'png' && (
              <SliderField
                label={t('imgStudio.convert.pngCompression')}
                value={pngCompression}
                min={0}
                max={6}
                step={1}
                defaultValue={2}
                onChange={setPngCompression}
              />
            )}
          </OptionGroup>

          <OptionGroup
            title={t('imgStudio.convert.resizeTitle')}
            description={
              sourceDims
                ? t('imgStudio.convert.sourceResolution', {
                    width: sourceDims.width,
                    height: sourceDims.height,
                  })
                : t('imgStudio.convert.resizeDescription')
            }
          >
            <SegmentedControl
              label={t('imgStudio.convert.resizeMode')}
              options={[
                { value: 'original', label: t('imgStudio.convert.resizeOriginal') },
                { value: 'maxWidth', label: t('imgStudio.convert.resizeMaxWidth') },
                { value: 'scale', label: t('imgStudio.convert.resizeScale') },
                { value: 'resolution', label: t('imgStudio.convert.resizeResolution') },
              ]}
              value={resizeMode}
              onChange={(next) => {
                setResizeMode(next);
                if (next === 'resolution' && sourceDims && !targetWidth && !targetHeight) {
                  setTargetWidth(String(sourceDims.width));
                  setTargetHeight(String(sourceDims.height));
                }
              }}
            />

            {resizeMode === 'maxWidth' && (
              <SliderField
                label={t('imgStudio.convert.maxWidth')}
                value={maxWidth}
                min={0}
                max={3840}
                step={64}
                defaultValue={0}
                unit="px"
                onChange={setMaxWidth}
              />
            )}

            {resizeMode === 'scale' && (
              <>
                <SliderField
                  label={t('imgStudio.convert.scaleFactor')}
                  value={scaleFactor}
                  min={0.25}
                  max={4}
                  step={0.25}
                  defaultValue={1}
                  unit="×"
                  onChange={setScaleFactor}
                />
                <div className="flex flex-wrap gap-1.5">
                  {[0.25, 0.5, 0.75, 1.5, 2, 3].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setScaleFactor(preset)}
                      className={`min-h-8 rounded-lg border px-2.5 font-mono text-xs font-medium transition-colors ${
                        scaleFactor === preset
                          ? 'border-accent bg-accent-soft text-accent'
                          : 'border-border-default bg-surface-subtle text-text-muted hover:text-text-primary'
                      }`}
                    >
                      {preset}×
                    </button>
                  ))}
                </div>
              </>
            )}

            {resizeMode === 'resolution' && (
              <>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="img-convert-width"
                      className="text-xs font-semibold text-text-muted"
                    >
                      {t('imgStudio.convert.widthLabel')}
                    </label>
                    <input
                      id="img-convert-width"
                      type="number"
                      min={1}
                      max={16384}
                      value={targetWidth}
                      onChange={(e) => handleWidthChange(e.target.value)}
                      placeholder={
                        sourceDims
                          ? String(sourceDims.width)
                          : t('imgStudio.convert.autoPlaceholder')
                      }
                      className="min-h-10 rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-sm tabular-nums text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="img-convert-height"
                      className="text-xs font-semibold text-text-muted"
                    >
                      {t('imgStudio.convert.heightLabel')}
                    </label>
                    <input
                      id="img-convert-height"
                      type="number"
                      min={1}
                      max={16384}
                      value={targetHeight}
                      onChange={(e) => handleHeightChange(e.target.value)}
                      placeholder={
                        sourceDims
                          ? String(sourceDims.height)
                          : t('imgStudio.convert.autoPlaceholder')
                      }
                      className="min-h-10 rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-sm tabular-nums text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
                    />
                  </div>
                </div>
                <ToggleField
                  label={t('imgStudio.convert.lockAspect')}
                  checked={lockAspect}
                  onChange={setLockAspect}
                />
              </>
            )}
          </OptionGroup>
        </>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          <ProgressOverlay visible={progress !== null} progress={progress} />

          {!isBatch && result && (
            <>
              {afterUrl && (
                <PreviewCanvas
                  beforeUrl={beforeUrl}
                  afterUrl={afterUrl}
                  alt={outName}
                  showMatteToggle={false}
                />
              )}
              <ResultStatBar
                beforeBytes={singleFile?.size}
                afterBytes={result.bytes.byteLength}
                durationMs={durationMs}
                items={[
                  {
                    label: t('imgStudio.convert.statOutput'),
                    value: result.suggestedExt.toUpperCase(),
                    tone: 'success',
                  },
                  ...(result.stats.width
                    ? [
                        {
                          label: t('imgStudio.convert.statDimensions'),
                          value: `${result.stats.width}×${result.stats.height}`,
                        },
                      ]
                    : []),
                ]}
              />
              <ActionBar
                binary={{ bytes: result.bytes, filename: outName, mimeType: result.mimeType }}
              />
            </>
          )}

          {isBatch && batchZip && (
            <OptionGroup title={t('imgStudio.convert.batchTitle', { count: batchItems.length })}>
              <ResultStatBar
                beforeBytes={batchBeforeBytes}
                afterBytes={batchAfterBytes}
                durationMs={durationMs}
                items={[
                  {
                    label: t('imgStudio.convert.statFiles'),
                    value: String(batchItems.length),
                    tone: 'success',
                  },
                  { label: t('imgStudio.convert.statFormat'), value: format.toUpperCase() },
                ]}
              />
              <BatchOutputList items={batchItems} />
              <ActionBar
                binary={{
                  bytes: batchZip.bytes,
                  filename: `ogun-converted-${format}.zip`,
                  mimeType: batchZip.mimeType,
                }}
              />
            </OptionGroup>
          )}
        </>
      }
    />
  );
}

export function ImgEditTool() {
  const { t } = useTranslation('tools-image');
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

  useToolHandoff('img-edit', {
    onFiles: (incoming) => {
      if (incoming[0]) {
        setFile(incoming[0]);
        setResult(null);
      }
    },
  });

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
        const normalized = await normalizeImageInput(file.bytes, file.name, file.type);
        const deg = Number(rotateDeg);
        const out = await engines.img.processImage(normalized.bytes, {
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

  const outName = `${getFileStem(file?.name)}_edited.${result?.suggestedExt ?? (format === 'jpeg' ? 'jpg' : format)}`;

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
          <OptionGroup title={t('imgStudio.edit.sourceTitle')}>
            <FileDropzone
              accept="image/*,.heic,.heif,.jxl"
              label={t('imgStudio.edit.dropzone')}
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

          <OptionGroup title={t('imgStudio.edit.transformTitle')}>
            <SliderField
              label={t('imgStudio.edit.resizeWidth')}
              value={targetWidth}
              min={0}
              max={4096}
              step={16}
              defaultValue={0}
              unit="px"
              onChange={setTargetWidth}
            />
            <SegmentedControl
              label={t('imgStudio.edit.rotate')}
              options={[
                { value: '0', label: '0°' },
                { value: '90', label: '90°' },
                { value: '180', label: '180°' },
                { value: '270', label: '270°' },
              ]}
              value={rotateDeg}
              onChange={setRotateDeg}
            />
            <ToggleField label={t('imgStudio.edit.flipH')} checked={flipH} onChange={setFlipH} />
            <ToggleField label={t('imgStudio.edit.flipV')} checked={flipV} onChange={setFlipV} />
          </OptionGroup>

          <OptionGroup title={t('imgStudio.edit.filtersTitle')}>
            <SliderField
              label={t('imgStudio.edit.brightness')}
              value={brightness}
              min={-100}
              max={100}
              step={2}
              defaultValue={0}
              onChange={setBrightness}
            />
            <SliderField
              label={t('imgStudio.edit.contrast')}
              value={contrast}
              min={-100}
              max={100}
              step={2}
              defaultValue={0}
              onChange={setContrast}
            />
            <ToggleField
              label={t('imgStudio.edit.grayscale')}
              checked={grayscale}
              onChange={setGrayscale}
            />
            <ToggleField label={t('imgStudio.edit.invert')} checked={invert} onChange={setInvert} />
            <ToggleField
              label={t('imgStudio.edit.sharpen')}
              checked={sharpen}
              onChange={setSharpen}
            />
          </OptionGroup>

          <AdvancedAccordion title={t('imgStudio.edit.framingTitle')}>
            <SegmentedControl
              label={t('imgStudio.edit.shapeMask')}
              options={[
                { value: 'none', label: t('imgStudio.edit.shapeNone') },
                { value: 'rounded', label: t('imgStudio.edit.shapeRounded') },
                { value: 'circle', label: t('imgStudio.edit.shapeCircle') },
                { value: 'polaroid', label: t('imgStudio.edit.shapePolaroid') },
              ]}
              value={shapeMask}
              onChange={setShapeMask}
            />
            <SliderField
              label={t('imgStudio.edit.borderWidth')}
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
                <span className="text-xs font-medium text-text-muted">
                  {t('imgStudio.edit.borderColor')}
                </span>
                <input
                  type="color"
                  aria-label={t('imgStudio.edit.borderColorAria')}
                  value={borderColor}
                  onChange={(e) => setBorderColor(e.target.value)}
                  className="h-9 w-12 cursor-pointer rounded-lg border border-border-default bg-surface-card p-0.5"
                />
                <span className="font-mono text-xs text-text-primary">{borderColor}</span>
              </div>
            )}
            <input
              type="text"
              aria-label={t('imgStudio.edit.watermarkAria')}
              value={watermark}
              onChange={(e) => setWatermark(e.target.value)}
              placeholder={t('imgStudio.edit.watermarkPlaceholder')}
              className="min-h-11 rounded-xl border border-border-default bg-surface-card px-3 font-mono text-xs text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
            <SegmentedControl
              label={t('imgStudio.edit.outputFormat')}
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
                  {
                    label: t('imgStudio.edit.statOutput'),
                    value: result.suggestedExt.toUpperCase(),
                    tone: 'success',
                  },
                  ...(result.stats.width
                    ? [
                        {
                          label: t('imgStudio.edit.statDimensions'),
                          value: `${result.stats.width}×${result.stats.height}`,
                        },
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
      }
    />
  );
}

export function ImgExifTool() {
  const { t } = useTranslation('tools-image');
  const [files, setFiles] = useState<LoadedFile[]>([]);
  const [metaReport, setMetaReport] = useState<ImageMetadataReport | null>(null);
  const [result, setResult] = useState<BinaryResult | null>(null);
  const [batchItems, setBatchItems] = useState<BatchOutputEntry[]>([]);
  const [batchZip, setBatchZip] = useState<BinaryResult | null>(null);
  const [progress, setProgress] = useState<ToolProgress | null>(null);
  const [durationMs, setDurationMs] = useState<number | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const runIdRef = useRef(0);

  const processFiles = async (loadedList: LoadedFile[]) => {
    const id = ++runIdRef.current;
    setFiles(loadedList);
    setMetaReport(null);
    setResult(null);
    setBatchItems([]);
    setBatchZip(null);
    setError(null);
    if (loadedList.length === 0) return;

    const start = performance.now();
    try {
      if (loadedList.length === 1) {
        const f = loadedList[0];
        const normalized = await normalizeImageInput(f.bytes, f.name, f.type);
        const [meta, stripped] = await Promise.all([
          engines.img.inspectMetadata(normalized.bytes),
          engines.img.stripMetadata(normalized.bytes),
        ]);
        if (runIdRef.current !== id) return;
        setMetaReport(meta);
        setResult(stripped);
        setDurationMs(performance.now() - start);
      } else {
        const usedNames = new Set<string>();
        const outputs: BatchOutputEntry[] = [];
        for (let i = 0; i < loadedList.length; i++) {
          if (runIdRef.current !== id) return;
          const f = loadedList[i];
          setProgress({
            current: i + 1,
            total: loadedList.length,
            stage: t('imgStudio.exif.strippingStage', {
              current: i + 1,
              total: loadedList.length,
              name: f.name,
            }),
          });
          const normalized = await normalizeImageInput(f.bytes, f.name, f.type);
          const [meta, stripped] = await Promise.all([
            engines.img.inspectMetadata(normalized.bytes),
            engines.img.stripMetadata(normalized.bytes),
          ]);
          const filename = deduplicateFilename(
            `${getFileStem(f.name, 'image')}_clean.${stripped.suggestedExt || 'png'}`,
            usedNames,
          );
          outputs.push({
            filename,
            mimeType: stripped.mimeType,
            beforeBytes: f.size,
            bytes: stripped.bytes,
            note: t('imgStudio.exif.chunksRemoved', { count: meta.metadataChunks.length }),
          });
        }
        if (runIdRef.current !== id) return;
        setProgress({
          current: loadedList.length,
          total: loadedList.length,
          stage: t('imgStudio.exif.packingZipStage'),
        });
        const zip = await engines.archive.create(
          outputs.map((o) => ({ name: o.filename, bytes: o.bytes })),
          'zip',
        );
        if (runIdRef.current !== id) return;
        setBatchItems(outputs);
        setBatchZip(zip);
        setDurationMs(performance.now() - start);
      }
    } catch (err) {
      if (runIdRef.current !== id) return;
      setError(err);
    } finally {
      if (runIdRef.current === id) setProgress(null);
    }
  };

  useToolHandoff('img-exif', {
    onFiles: (incoming) => {
      if (incoming.length > 0) void processFiles(incoming);
    },
  });

  const singleFile = files.length === 1 ? files[0] : null;
  const isBatch = files.length > 1;
  const outName = `${getFileStem(singleFile?.name, 'image')}_clean.${result?.suggestedExt ?? 'png'}`;
  const batchBeforeBytes = files.reduce((s, f) => s + f.size, 0);
  const batchAfterBytes = batchItems.reduce((s, o) => s + o.bytes.byteLength, 0);

  return (
    <ToolShell
      tool={EXIF_TOOL}
      cliCommand={EXIF_TOOL.cliTemplate()}
      inputPanel={
        <OptionGroup
          title={t('imgStudio.exif.title')}
          description={t('imgStudio.exif.description')}
        >
          <FileDropzone
            accept="image/*,.heic,.heif,.jxl"
            multiple
            label={t('imgStudio.exif.dropzone')}
            file={singleFile}
            onFile={(f) => void processFiles([f])}
            onFiles={(list) => void processFiles(list)}
            onClear={() => {
              setFiles([]);
              setMetaReport(null);
              setResult(null);
              setBatchItems([]);
              setBatchZip(null);
              setError(null);
            }}
          />
          <BatchInputList
            files={files}
            onRemove={(idx) => void processFiles(files.filter((_, i) => i !== idx))}
            onClearAll={() => void processFiles([])}
          />
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          <ProgressOverlay visible={progress !== null} progress={progress} />

          {!isBatch && metaReport && (
            <OptionGroup title={t('imgStudio.exif.reportTitle')}>
              <div className="rounded-xl border border-border-default bg-surface-subtle p-3.5 text-xs font-mono text-text-muted">
                <p className="font-semibold text-text-primary">
                  {t('imgStudio.exif.reportSummary', {
                    format: metaReport.format,
                    width: metaReport.width,
                    height: metaReport.height,
                    count: metaReport.metadataChunks.length,
                  })}
                </p>
                {metaReport.metadataChunks.length > 0 ? (
                  metaReport.metadataChunks.map((c, i) => (
                    <p key={i} className="mt-1.5 text-status-warning">
                      • {c}
                    </p>
                  ))
                ) : (
                  <p className="mt-1.5 text-status-success">{t('imgStudio.exif.noChunks')}</p>
                )}
              </div>
            </OptionGroup>
          )}
          {!isBatch && result && (
            <OptionGroup title={t('imgStudio.exif.outputTitle')}>
              <ResultStatBar
                beforeBytes={singleFile?.size}
                afterBytes={result.bytes.byteLength}
                durationMs={durationMs}
                items={[
                  { label: t('imgStudio.exif.statFile'), value: outName, tone: 'success' },
                  {
                    label: t('imgStudio.exif.statFormat'),
                    value: result.suggestedExt.toUpperCase(),
                  },
                ]}
              />
              <ActionBar
                binary={{ bytes: result.bytes, filename: outName, mimeType: result.mimeType }}
              />
            </OptionGroup>
          )}

          {isBatch && batchZip && (
            <OptionGroup title={t('imgStudio.exif.batchTitle', { count: batchItems.length })}>
              <ResultStatBar
                beforeBytes={batchBeforeBytes}
                afterBytes={batchAfterBytes}
                durationMs={durationMs}
                items={[
                  {
                    label: t('imgStudio.exif.statCleaned'),
                    value: t('imgStudio.exif.statCleanedValue', { count: batchItems.length }),
                    tone: 'success',
                  },
                  { label: t('imgStudio.exif.statOutput'), value: 'ZIP' },
                ]}
              />
              <BatchOutputList items={batchItems} />
              <ActionBar
                binary={{
                  bytes: batchZip.bytes,
                  filename: 'ogun-exif-cleaned.zip',
                  mimeType: batchZip.mimeType,
                }}
              />
            </OptionGroup>
          )}
        </>
      }
    />
  );
}

export function DesignColorTool() {
  const { t } = useTranslation('tools-image');
  const [hexColor, setHexColor] = useState('#EA580C');
  const [colorModels, setColorModels] = useState<ColorModels | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  useToolHandoff('design-color', {
    onText: (incoming) => {
      const t = incoming.trim();
      if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(t)) {
        setHexColor(t.toUpperCase());
      }
    },
  });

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
        <OptionGroup title={t('imgStudio.color.inputTitle')}>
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
              aria-label={t('imgStudio.color.hexAria')}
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
            <OptionGroup title={t('imgStudio.color.outputTitle')}>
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
                    title={t('imgStudio.color.copyTitle', { model: k })}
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
  const { t } = useTranslation('tools-image');
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [count, setCount] = useState(6);
  const [palette, setPalette] = useState<ColorModels[]>([]);
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  useToolHandoff('design-palette', {
    onFiles: (incoming) => {
      if (incoming[0]) setFile(incoming[0]);
    },
  });

  useEffect(() => {
    if (!file) {
      setPalette([]);
      return;
    }
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        setError(null);
        const normalized = await normalizeImageInput(file.bytes, file.name, file.type);
        const extracted = await engines.img.extractPalette(normalized.bytes, count);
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
          title={t('imgStudio.palette.sourceTitle')}
          description={t('imgStudio.palette.description')}
        >
          <FileDropzone
            accept="image/*,.heic,.heif,.jxl"
            label={t('imgStudio.palette.dropzone')}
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
            label={t('imgStudio.palette.sizeLabel')}
            value={count}
            min={2}
            max={12}
            step={1}
            defaultValue={6}
            unit={t('imgStudio.palette.sizeUnit')}
            onChange={setCount}
          />
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {palette.length > 0 && (
            <OptionGroup title={t('imgStudio.palette.outputTitle', { count: palette.length })}>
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
                    title={t('imgStudio.palette.copyHex', { hex: c.hex })}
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
  const { t } = useTranslation('tools-image');
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [appName, setAppName] = useState('ogun App');
  const [result, setResult] = useState<BinaryResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [durationMs, setDurationMs] = useState<number | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);

  useToolHandoff('design-favicon', {
    onFiles: (incoming) => {
      if (incoming[0]) {
        setFile(incoming[0]);
        setResult(null);
      }
    },
  });

  const handleGenerate = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    const start = performance.now();
    try {
      const normalized = await normalizeImageInput(file.bytes, file.name, file.type);
      setResult(await engines.img.generateFaviconPack(normalized.bytes, appName));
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
      primaryLabel={t('imgStudio.favicon.generateAction')}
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
        <OptionGroup title={t('imgStudio.favicon.inputTitle')}>
          <FileDropzone
            accept="image/*,.heic,.heif,.jxl"
            label={t('imgStudio.favicon.dropzone')}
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
            aria-label={t('imgStudio.favicon.appNameAria')}
            value={appName}
            onChange={(e) => setAppName(e.target.value)}
            placeholder={t('imgStudio.favicon.appNamePlaceholder')}
            className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3.5 text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
          />
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {result && (
            <OptionGroup title={t('imgStudio.favicon.outputTitle')}>
              <ResultStatBar
                beforeBytes={file?.size}
                afterBytes={result.bytes.byteLength}
                durationMs={durationMs}
                items={[
                  {
                    label: t('imgStudio.favicon.statFile'),
                    value: 'favicon-pack.zip',
                    tone: 'success',
                  },
                  { label: t('imgStudio.favicon.statOutput'), value: 'ZIP' },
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
