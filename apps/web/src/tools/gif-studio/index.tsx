import { Wand2 } from 'lucide-react';
import { useEffect, useState } from 'react';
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

const PRIMARY_LABELS: Record<StudioMode, string> = {
  transform: 'Apply GIF Edits',
  optimize: 'Optimize Palette',
  frames: 'Process Frames',
  spritesheet: 'Build Sprite Sheet',
  generator: 'Generate GIF',
};

function GifStudioWorkspace({ mode, toolId }: { mode: StudioMode; toolId: string }) {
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
        if (!file) throw new Error('Load a GIF file first.');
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

  const actions = (
    <ActionBar
      verticalOnDesktop
      primaryLabel={PRIMARY_LABELS[mode]}
      primaryIcon={<Wand2 className="h-4 w-4" />}
      onPrimary={() => void handleRun()}
      primaryDisabled={mode !== 'generator' && !file}
      primaryBusy={busy}
    />
  );

  const inputPanel = (
    <>
      {mode !== 'generator' && (
        <OptionGroup title="Source GIF">
          <FileDropzone
            accept="image/gif,.gif"
            label="Drop an animated GIF or browse"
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

      <OptionGroup title="Controls">
        {mode === 'transform' && (
          <>
            <SegmentedControl
              label="Shape Mask / Frame"
              options={[
                { value: 'none', label: 'None' },
                { value: 'circle', label: 'Circle' },
                { value: 'rounded', label: 'Round' },
                { value: 'star', label: 'Star' },
                { value: 'polaroid', label: 'Polaroid' },
              ]}
              value={shapeMask}
              onChange={setShapeMask}
            />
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
            <input
              type="text"
              aria-label="Burn-in caption or watermark text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Burn-in caption / watermark text..."
              className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3.5 font-mono text-xs text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
            <AdvancedAccordion title="Filters, Overlays & Chroma Key">
              <ToggleField label="Flip horizontal" checked={flipH} onChange={setFlipH} />
              <ToggleField label="Grayscale" checked={grayscale} onChange={setGrayscale} />
              <ToggleField label="Invert colors" checked={invert} onChange={setInvert} />
              <ToggleField label="Scrolling marquee caption" checked={marquee} onChange={setMarquee} />
              <ToggleField label="Overlay live timer" checked={showTimer} onChange={setShowTimer} />
              <ToggleField label="Overlay frame counter" checked={showCounter} onChange={setShowCounter} />
              <SliderField
                label="RGB Glitch Shift"
                value={glitchShift}
                min={0}
                max={12}
                defaultValue={0}
                unit="px"
                onChange={setGlitchShift}
              />
              <input
                type="text"
                aria-label="Chroma key hex color"
                value={chromaHex}
                onChange={(e) => setChromaHex(e.target.value)}
                placeholder="Chroma key hex (e.g. #00FF00)"
                className="min-h-11 rounded-xl border border-border-default bg-surface-card px-3 font-mono text-xs text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
            </AdvancedAccordion>
          </>
        )}

        {mode === 'optimize' && (
          <>
            <SegmentedControl
              label="Palette Preset"
              options={[
                { value: 'auto', label: 'Auto' },
                { value: 'gameboy', label: 'GameBoy' },
                { value: 'pico8', label: 'PICO-8' },
                { value: 'cga', label: 'CGA' },
                { value: 'websafe', label: 'WebSafe' },
              ]}
              value={preset}
              onChange={setPreset}
            />
            {preset === 'auto' && (
              <SliderField
                label="Max Palette Colors"
                value={maxColors}
                min={2}
                max={64}
                defaultValue={32}
                onChange={setMaxColors}
              />
            )}
            <ToggleField label="Floyd-Steinberg dithering" checked={dither} onChange={setDither} />
          </>
        )}

        {mode === 'frames' && (
          <>
            <SegmentedControl
              label="Frame Operation"
              options={[
                { value: 'boomerang', label: 'Boomerang' },
                { value: 'decimate', label: 'Decimate' },
                { value: 'zip', label: 'Export PNG ZIP' },
              ]}
              value={frameAction}
              onChange={setFrameAction}
            />
            {frameAction === 'decimate' && (
              <SliderField
                label="Keep Every Nth Frame"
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
            label="Sprite Sheet Columns"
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
              label="Utility GIF Type"
              options={[
                { value: 'gradient', label: 'Gradient' },
                { value: 'solid', label: 'Solid' },
                { value: 'noise', label: 'Noise' },
                { value: 'placeholder', label: 'Placeholder' },
                { value: 'spacer', label: '1×1 Spacer' },
              ]}
              value={genKind}
              onChange={setGenKind}
            />
            {genKind !== 'spacer' && (
              <SliderField
                label="Size"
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
                aria-label="Placeholder text"
                value={genLabel}
                onChange={(e) => setGenLabel(e.target.value)}
                placeholder="Placeholder text"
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
            <OptionGroup title="Extracted Frames Archive Ready">
              <ResultStatBar
                beforeBytes={file?.size}
                afterBytes={result.bytes.byteLength}
                durationMs={durationMs}
                items={[
                  { label: 'File', value: outName, tone: 'success' },
                  { label: 'Format', value: 'ZIP' },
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
                  { label: 'Format', value: result.suggestedExt.toUpperCase() },
                  ...(result.stats.frameCount
                    ? [{ label: 'Frames', value: String(result.stats.frameCount) }]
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
