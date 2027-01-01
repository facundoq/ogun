import { Wand2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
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
  ToggleField,
  ToolShell,
  type LoadedFile,
} from '../../components/ui';
import { engines, type BinaryResult, type ToolProgress } from '../../engines';
import { useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';

type StudioMode = 'transform' | 'optimize' | 'frames' | 'spritesheet' | 'generator';

function GifStudioWorkspace({ mode, toolId }: { mode: StudioMode; toolId: string }) {
  const { t } = useTranslation('tools-media');
  const tool = getToolById(toolId);

  const [file, setFile] = useState<LoadedFile | null>(null);

  // Transform / Filter / Overlay / Chroma options
  const [rotateDeg, setRotateDeg] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [shapeMask, setShapeMask] = useState<
    'none' | 'circle' | 'rounded' | 'star' | 'wavy' | 'polaroid'
  >('none');
  const [grayscale, setGrayscale] = useState(false);
  const [invert, setInvert] = useState(false);
  const [glitchShift, setGlitchShift] = useState(0);
  const [caption, setCaption] = useState('');
  const [marquee, setMarquee] = useState(false);
  const [showTimer, setShowTimer] = useState(false);
  const [showCounter, setShowCounter] = useState(false);
  const [chromaHex, setChromaHex] = useState('');

  // Optimize / Palette options
  const [maxColors, setMaxColors] = useState(32);
  const [dither, setDither] = useState(true);
  const [preset, setPreset] = useState<'auto' | 'gameboy' | 'pico8' | 'cga' | 'websafe'>('auto');

  // Frames / Spritesheet options
  const [frameAction, setFrameAction] = useState<'boomerang' | 'decimate' | 'zip'>('boomerang');
  const [step, setStep] = useState(2);
  const [sheetCols, setSheetCols] = useState(3);

  // Utility Generator options
  const [genKind, setGenKind] = useState<'gradient' | 'solid' | 'noise' | 'placeholder' | 'spacer'>(
    'gradient',
  );
  const [genWidth, setGenWidth] = useState(128);
  const [genLabel, setGenLabel] = useState('ogun');

  const [beforeUrl, setBeforeUrl] = useState<string | null>(null);
  const [afterUrl, setAfterUrl] = useState<string | null>(null);
  const [result, setResult] = useState<BinaryResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ToolProgress | null>(null);
  const [durationMs, setDurationMs] = useState<number | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);

  useToolHandoff(toolId, {
    onFiles: (files) => {
      if (files[0]) {
        setFile(files[0]);
        setResult(null);
      }
    },
  });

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

  const handleRun = async () => {
    setBusy(true);
    setError(null);
    const start = performance.now();
    try {
      let out: BinaryResult;
      if (mode === 'generator') {
        out = await engines.gif.generateUtility(
          {
            kind: genKind,
            width: genWidth,
            height: genWidth,
            frames: 8,
            delayCs: 10,
            colorA: '#EA580C',
            colorB: '#0F172A',
            label: genLabel,
          },
          { onProgress: setProgress },
        );
      } else {
        if (!file) throw new Error(t('gifStudio.loadGifFirst'));
        if (mode === 'transform') {
          out = await engines.gif.processStudio(
            file.bytes,
            {
              rotateDeg: rotateDeg || undefined,
              flipH,
              shapeMask: shapeMask === 'none' ? undefined : shapeMask,
              chromaKeyHex: chromaHex.trim() || undefined,
              filters: { grayscale, invert, glitchShift },
              caption: caption.trim() || undefined,
              marquee,
              showTimer,
              showFrameCounter: showCounter,
              textScale: 1,
            },
            { onProgress: setProgress },
          );
        } else if (mode === 'optimize') {
          out = await engines.gif.optimizePalette(
            file.bytes,
            {
              maxColors,
              dither,
              preset: preset === 'auto' ? undefined : preset,
            },
            { onProgress: setProgress },
          );
        } else if (mode === 'frames') {
          if (frameAction === 'boomerang') {
            out = await engines.gif.boomerang(file.bytes, { onProgress: setProgress });
          } else if (frameAction === 'zip') {
            out = await engines.gif.extractFramesZip(file.bytes, { onProgress: setProgress });
          } else {
            out = await engines.gif.editFrames(file.bytes, { step }, { onProgress: setProgress });
          }
        } else {
          out = await engines.gif.toSpritesheet(file.bytes, sheetCols, { onProgress: setProgress });
        }
      }
      setResult(out);
      setDurationMs(performance.now() - start);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const outName = `ogun-gif-${mode}.${result?.suggestedExt ?? 'gif'}`;

  const primaryLabel = t(`gifStudio.primary.${mode}`);

  const actions = (
    <ActionBar
      verticalOnDesktop
      primaryLabel={primaryLabel}
      primaryIcon={<Wand2 className="h-4 w-4" />}
      onPrimary={() => void handleRun()}
      primaryDisabled={mode !== 'generator' && !file}
      primaryBusy={busy}
    />
  );

  const inputPanel = (
    <>
      {mode !== 'generator' && (
        <OptionGroup title={t('gifStudio.sourceGif')}>
          <FileDropzone
            accept="image/gif,.gif"
            label={t('gifStudio.dropLabel')}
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
        </OptionGroup>
      )}

      <OptionGroup title={t('gifStudio.controls')}>
        {mode === 'transform' && (
          <>
            <SegmentedControl
              label={t('gifStudio.shapeMaskLabel')}
              options={[
                { value: 'none', label: t('gifStudio.shapeMask.none') },
                { value: 'circle', label: t('gifStudio.shapeMask.circle') },
                { value: 'rounded', label: t('gifStudio.shapeMask.rounded') },
                { value: 'star', label: t('gifStudio.shapeMask.star') },
                { value: 'polaroid', label: t('gifStudio.shapeMask.polaroid') },
              ]}
              value={shapeMask}
              onChange={setShapeMask}
            />
            <SliderField
              label={t('gifStudio.rotate')}
              value={rotateDeg}
              min={0}
              max={270}
              step={90}
              defaultValue={0}
              unit="°"
              onChange={setRotateDeg}
            />
            <input
              type="text"
              aria-label={t('gifStudio.captionAria')}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder={t('gifStudio.captionPlaceholder')}
              className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3.5 font-mono text-xs text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
            <AdvancedAccordion title={t('gifStudio.filtersAccordion')}>
              <ToggleField label={t('gifStudio.flipHorizontal')} checked={flipH} onChange={setFlipH} />
              <ToggleField label={t('gifStudio.grayscale')} checked={grayscale} onChange={setGrayscale} />
              <ToggleField label={t('gifStudio.invertColors')} checked={invert} onChange={setInvert} />
              <ToggleField label={t('gifStudio.marquee')} checked={marquee} onChange={setMarquee} />
              <ToggleField label={t('gifStudio.showTimer')} checked={showTimer} onChange={setShowTimer} />
              <ToggleField label={t('gifStudio.showFrameCounter')} checked={showCounter} onChange={setShowCounter} />
              <SliderField
                label={t('gifStudio.rgbGlitchShift')}
                value={glitchShift}
                min={0}
                max={12}
                defaultValue={0}
                unit="px"
                onChange={setGlitchShift}
              />
              <input
                type="text"
                aria-label={t('gifStudio.chromaKeyAria')}
                value={chromaHex}
                onChange={(e) => setChromaHex(e.target.value)}
                placeholder={t('gifStudio.chromaKeyPlaceholder')}
                className="min-h-11 rounded-xl border border-border-default bg-surface-card px-3 font-mono text-xs text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
            </AdvancedAccordion>
          </>
        )}

        {mode === 'optimize' && (
          <>
            <SegmentedControl
              label={t('gifStudio.palettePresetLabel')}
              options={[
                { value: 'auto', label: t('gifStudio.preset.auto') },
                { value: 'gameboy', label: t('gifStudio.preset.gameboy') },
                { value: 'pico8', label: t('gifStudio.preset.pico8') },
                { value: 'cga', label: t('gifStudio.preset.cga') },
                { value: 'websafe', label: t('gifStudio.preset.websafe') },
              ]}
              value={preset}
              onChange={setPreset}
            />
            {preset === 'auto' && (
              <SliderField
                label={t('gifStudio.maxPaletteColors')}
                value={maxColors}
                min={2}
                max={64}
                defaultValue={32}
                onChange={setMaxColors}
              />
            )}
            <ToggleField label={t('gifStudio.dithering')} checked={dither} onChange={setDither} />
          </>
        )}

        {mode === 'frames' && (
          <>
            <SegmentedControl
              label={t('gifStudio.frameOperationLabel')}
              options={[
                { value: 'boomerang', label: t('gifStudio.frameOp.boomerang') },
                { value: 'decimate', label: t('gifStudio.frameOp.decimate') },
                { value: 'zip', label: t('gifStudio.frameOp.zip') },
              ]}
              value={frameAction}
              onChange={setFrameAction}
            />
            {frameAction === 'decimate' && (
              <SliderField
                label={t('gifStudio.keepEveryNthFrame')}
                value={step}
                min={2}
                max={10}
                defaultValue={2}
                onChange={setStep}
              />
            )}
          </>
        )}

        {mode === 'spritesheet' && (
          <SliderField
            label={t('gifStudio.spriteSheetColumns')}
            value={sheetCols}
            min={1}
            max={12}
            defaultValue={3}
            onChange={setSheetCols}
          />
        )}

        {mode === 'generator' && (
          <>
            <SegmentedControl
              label={t('gifStudio.utilityTypeLabel')}
              options={[
                { value: 'gradient', label: t('gifStudio.genKind.gradient') },
                { value: 'solid', label: t('gifStudio.genKind.solid') },
                { value: 'noise', label: t('gifStudio.genKind.noise') },
                { value: 'placeholder', label: t('gifStudio.genKind.placeholder') },
                { value: 'spacer', label: t('gifStudio.genKind.spacer') },
              ]}
              value={genKind}
              onChange={setGenKind}
            />
            {genKind !== 'spacer' && (
              <SliderField
                label={t('gifStudio.size')}
                value={genWidth}
                min={16}
                max={512}
                step={16}
                defaultValue={128}
                unit="px"
                onChange={setGenWidth}
              />
            )}
            {genKind === 'placeholder' && (
              <input
                type="text"
                aria-label={t('gifStudio.placeholderAria')}
                value={genLabel}
                onChange={(e) => setGenLabel(e.target.value)}
                placeholder={t('gifStudio.placeholderInput')}
                className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-xs text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
            )}
          </>
        )}

      </OptionGroup>
    </>
  );

  const outputPanel = (
    <>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      <ProgressOverlay visible={busy} progress={progress} />
      {result && (
        <>
          {result.mimeType === 'application/zip' ? (
            <OptionGroup title={t('gifStudio.archiveReady')}>
              <ResultStatBar
                beforeBytes={file?.size}
                afterBytes={result.bytes.byteLength}
                durationMs={durationMs}
                items={[
                  { label: t('gifStudio.statFile'), value: outName, tone: 'success' },
                  { label: t('gifStudio.statFormat'), value: 'ZIP' },
                ]}
              />
              <ActionBar
                binary={{ bytes: result.bytes, filename: outName, mimeType: result.mimeType }}
              />
            </OptionGroup>
          ) : (
            <>
              <PreviewCanvas
                beforeUrl={mode === 'transform' || mode === 'optimize' ? beforeUrl : undefined}
                afterUrl={afterUrl}
                alt={outName}
                showMatteToggle={
                  (mode === 'transform' && (shapeMask !== 'none' || Boolean(chromaHex.trim()))) ||
                  (mode === 'generator' && genKind === 'spacer')
                }
              />
              <ResultStatBar
                beforeBytes={file?.size}
                afterBytes={result.bytes.byteLength}
                durationMs={durationMs}
                items={[
                  { label: t('gifStudio.statFormat'), value: result.suggestedExt.toUpperCase() },
                  ...(result.stats.frameCount
                    ? [{ label: t('gifStudio.statFrames'), value: String(result.stats.frameCount) }]
                    : []),
                ]}
              />
              <ActionBar
                binary={{ bytes: result.bytes, filename: outName, mimeType: result.mimeType }}
              />
            </>
          )}
        </>
      )}
    </>
  );

  return (
    <ToolShell
      tool={tool}
      cliCommand={tool.cliTemplate({
        op: frameAction === 'zip' ? 'extract' : 'boomerang',
        columns: sheetCols,
      })}
      inputPanel={inputPanel}
      outputPanel={outputPanel}
      actionBar={actions}
    />
  );
}

export function GifEditTool() {
  return <GifStudioWorkspace mode="transform" toolId="gif-edit" />;
}

export function GifOptimizeTool() {
  return <GifStudioWorkspace mode="optimize" toolId="gif-optimize" />;
}

export function GifFramesTool() {
  return <GifStudioWorkspace mode="frames" toolId="gif-frames" />;
}

export function GifSpritesheetTool() {
  return <GifStudioWorkspace mode="spritesheet" toolId="gif-spritesheet" />;
}

export function GifCreateTool() {
  return <GifStudioWorkspace mode="generator" toolId="gif-create" />;
}

export default GifEditTool;
