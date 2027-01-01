import { Pipette } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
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
import { normalizeImageInput } from '../../engines/imageCodecs';
import { useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';
import {
  decodeImageUrlToPixels,
  extractCornerColors,
  type SampledImageBuffer,
} from './chromaColor';
import { ChromaColorPicker } from './ChromaColorPicker';
import { PixelSamplerStage } from './PixelSamplerStage';

const TOOL = getToolById('ai-bg-remove');

export default function AiBgRemoveTool() {
  const { t } = useTranslation('tools-image');
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [keyColor, setKeyColor] = useState('#00FF00');
  const [tolerance, setTolerance] = useState(55);
  const [cleanEdges, setCleanEdges] = useState(true);
  const [beforeUrl, setBeforeUrl] = useState<string | null>(null);
  const [sourcePixels, setSourcePixels] = useState<SampledImageBuffer | null>(null);
  const [pickingPixel, setPickingPixel] = useState(false);
  const [afterUrl, setAfterUrl] = useState<string | null>(null);
  const [result, setResult] = useState<BinaryResult | null>(null);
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
  }, [file, keyColor, tolerance, cleanEdges]);

  const sourceStem =
    file?.name.replace(/^.*[\\/]/, '').replace(/\.[^./\\]+$/, '') || 'ogun-cutout';
  const outName = `${sourceStem}_cutout.png`;
  const canPickFromImage = Boolean(beforeUrl && sourcePixels);

  return (
    <ToolShell
      tool={TOOL}
      cliCommand={TOOL.cliTemplate({ keyColor })}
      inputPanel={
        <OptionGroup
          title={t('aiBgRemove.input.title')}
          description={t('aiBgRemove.input.description')}
          info={t('aiBgRemove.input.info')}
        >
          <FileDropzone
            accept="image/*,.heic,.heif,.jxl"
            label={t('aiBgRemove.input.dropzone')}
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

          <ChromaColorPicker
            value={keyColor}
            onChange={setKeyColor}
            canPickFromImage={canPickFromImage}
            pickingPixel={pickingPixel}
            onTogglePickPixel={() => setPickingPixel((prev) => !prev)}
            cornerColors={cornerColors}
          />

          <SliderField
            label={t('aiBgRemove.input.tolerance')}
            value={tolerance}
            min={5}
            max={180}
            defaultValue={55}
            onChange={setTolerance}
          />

          <ToggleField
            label={t('aiBgRemove.input.cleanEdges')}
            checked={cleanEdges}
            onChange={setCleanEdges}
          />
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {pickingPixel && beforeUrl && sourcePixels ? (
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
              {canPickFromImage && (
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-default bg-surface-card px-3 py-2">
                  <div className="inline-flex items-center gap-2 text-xs text-text-secondary">
                    <span
                      aria-hidden="true"
                      className="h-4 w-4 rounded-sm border border-border-strong"
                      style={{ backgroundColor: keyColor }}
                    />
                    <span>{t('aiBgRemove.output.keyColorPrefix')}</span>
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
                    <span>{t('aiBgRemove.output.pickFromImage')}</span>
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
                    label: t('aiBgRemove.stats.engine'),
                    value: t('aiBgRemove.stats.engineValue'),
                    tone: 'success',
                  },
                  { label: t('aiBgRemove.stats.keyColor'), value: keyColor.toUpperCase() },
                  {
                    label: t('aiBgRemove.stats.output'),
                    value: t('aiBgRemove.stats.outputValue'),
                  },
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
