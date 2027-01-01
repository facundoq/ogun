import { Camera, Film, Music } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActionBar,
  BatchInputList,
  ErrorBanner,
  FileDropzone,
  OptionGroup,
  ProgressOverlay,
  ResultStatBar,
  SegmentedControl,
  ToolShell,
  type LoadedFile,
} from '../../components/ui';
import { engines, type BinaryResult } from '../../engines';
import {
  mediaEngine,
  type AudioOutputFormat,
  type VideoOutputFormat,
} from '../../engines/media';
import type { ToolProgress } from '../../engines/types';
import { saveFile, useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';

const AUDIO_TOOL = getToolById('audio-edit');
const FRAMES_TOOL = getToolById('video-frames');
const VIDEO_EDIT_TOOL = getToolById('video-edit');

export function AudioEditTool() {
  const { t } = useTranslation('tools-media');
  const [files, setFiles] = useState<LoadedFile[]>([]);
  const [format, setFormat] = useState<AudioOutputFormat>('mp3');
  const [startSec, setStartSec] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [fadeIn, setFadeIn] = useState(0);
  const [fadeOut, setFadeOut] = useState(0);
  const [normalize, setNormalize] = useState(false);
  const [result, setResult] = useState<BinaryResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ToolProgress | null>(null);
  const [error, setError] = useState<unknown>(null);
  const waveRef = useRef<HTMLCanvasElement | null>(null);

  useToolHandoff('audio-edit', {
    onFiles: (incoming) => {
      if (incoming.length > 0) setFiles((prev) => [...prev, ...incoming]);
    },
  });

  useEffect(() => {
    const first = files[0];
    const canvas = waveRef.current;
    if (!first || !canvas) return;
    let active = true;
    const draw = async () => {
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const copy = new Uint8Array(first.bytes.byteLength);
        copy.set(first.bytes);
        const buf = await ctx.decodeAudioData(copy.buffer);
        await ctx.close();
        if (!active) return;
        const g = canvas.getContext('2d');
        if (!g) return;
        const w = canvas.width;
        const h = canvas.height;
        g.clearRect(0, 0, w, h);
        const data = buf.getChannelData(0);
        const step = Math.max(1, Math.floor(data.length / w));
        g.fillStyle = '#ea580c';
        for (let x = 0; x < w; x++) {
          let peak = 0;
          const base = x * step;
          for (let i = 0; i < step && base + i < data.length; i += Math.max(1, Math.floor(step / 16))) {
            const v = Math.abs(data[base + i]);
            if (v > peak) peak = v;
          }
          const barH = Math.max(2, peak * h * 0.9);
          g.fillRect(x, (h - barH) / 2, 1, barH);
        }
      } catch {
        // Waveform preview is best-effort for codecs unsupported by Web Audio API.
      }
    };
    void draw();
    return () => {
      active = false;
    };
  }, [files]);

  const handleRun = async () => {
    if (files.length === 0) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const out = await mediaEngine.editAudio(
        files.map((f) => ({ bytes: f.bytes, name: f.name })),
        {
          outputFormat: format,
          startSeconds: startSec > 0 ? startSec : undefined,
          durationSeconds: durationSec > 0 ? durationSec : undefined,
          speed,
          fadeInSeconds: fadeIn > 0 ? fadeIn : undefined,
          fadeOutSeconds: fadeOut > 0 ? fadeOut : undefined,
          normalizeLoudness: normalize,
        },
        { onProgress: setProgress },
      );
      setResult(out);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  return (
    <ToolShell
      tool={AUDIO_TOOL}
      inputPanel={
        <OptionGroup
          title={t('mediaAdvanced.audio.title')}
          description={t('mediaAdvanced.audio.description')}
        >
          <FileDropzone
            accept="audio/*,video/*"
            multiple
            label={t('mediaAdvanced.audio.dropLabel')}
            file={files.length === 1 ? files[0] : null}
            onFile={(f) => setFiles((prev) => [...prev, f])}
            onFiles={(incoming) => setFiles((prev) => [...prev, ...incoming])}
            onClear={() => {
              setFiles([]);
              setResult(null);
            }}
          />
          <BatchInputList
            files={files}
            onRemove={(idx) => setFiles((prev) => prev.filter((_, i) => i !== idx))}
            onClearAll={() => {
              setFiles([]);
              setResult(null);
            }}
          />
          <SegmentedControl
            label={t('mediaAdvanced.audio.outputFormat')}
            options={[
              { value: 'mp3', label: 'MP3' },
              { value: 'wav', label: 'WAV' },
              { value: 'ogg', label: 'OGG' },
              { value: 'flac', label: 'FLAC' },
              { value: 'm4a', label: 'M4A' },
            ]}
            value={format}
            onChange={setFormat}
          />
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <label className="flex flex-col gap-1 text-text-muted">{t('mediaAdvanced.audio.startSec')}<input type="number" min={0} step={0.5} value={startSec} onChange={(e) => setStartSec(Math.max(0, Number(e.target.value) || 0))} className="min-h-9 rounded-lg border border-border-default bg-surface-subtle px-2.5 font-mono text-text-primary" /></label>
            <label className="flex flex-col gap-1 text-text-muted">{t('mediaAdvanced.audio.durationSec')}<input type="number" min={0} step={0.5} value={durationSec} onChange={(e) => setDurationSec(Math.max(0, Number(e.target.value) || 0))} className="min-h-9 rounded-lg border border-border-default bg-surface-subtle px-2.5 font-mono text-text-primary" /></label>
            <label className="flex flex-col gap-1 text-text-muted">{t('mediaAdvanced.audio.speed', { speed: speed.toFixed(2) })}<input type="range" min={0.5} max={2} step={0.05} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} /></label>
            <label className="flex flex-col gap-1 text-text-muted">{t('mediaAdvanced.audio.fadeInOut')}
              <div className="flex gap-1.5">
                <input type="number" min={0} step={0.5} aria-label={t('mediaAdvanced.audio.fadeInAria')} value={fadeIn} onChange={(e) => setFadeIn(Math.max(0, Number(e.target.value) || 0))} className="min-h-9 w-1/2 rounded-lg border border-border-default bg-surface-subtle px-2 font-mono text-text-primary" />
                <input type="number" min={0} step={0.5} aria-label={t('mediaAdvanced.audio.fadeOutAria')} value={fadeOut} onChange={(e) => setFadeOut(Math.max(0, Number(e.target.value) || 0))} className="min-h-9 w-1/2 rounded-lg border border-border-default bg-surface-subtle px-2 font-mono text-text-primary" />
              </div>
            </label>
            <label className="col-span-2 flex items-center gap-2 text-text-primary">
              <input type="checkbox" checked={normalize} onChange={(e) => setNormalize(e.target.checked)} />
              {t('mediaAdvanced.audio.normalizeLoudness')}
            </label>
          </div>
        </OptionGroup>
      }
      outputPanel={
        <div className="flex flex-col gap-3">
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          <ProgressOverlay visible={busy} progress={progress} />
          {files.length > 0 && (
            <canvas
              ref={waveRef}
              width={640}
              height={96}
              aria-label={t('mediaAdvanced.audio.waveformAria')}
              className="h-24 w-full rounded-xl border border-border-default bg-surface-subtle"
            />
          )}
          {result && (
            <ResultStatBar
              afterBytes={result.bytes.byteLength}
              items={[{ label: t('mediaAdvanced.audio.format'), value: format.toUpperCase(), tone: 'success' }]}
            />
          )}
          <ActionBar
            primaryLabel={
              files.length > 1
                ? t('mediaAdvanced.audio.mergeExport', { count: files.length })
                : t('mediaAdvanced.audio.processAudio')
            }
            primaryIcon={<Music className="h-4 w-4" />}
            onPrimary={() => void handleRun()}
            primaryDisabled={files.length === 0}
            primaryBusy={busy}
            binary={
              result
                ? { bytes: result.bytes, filename: `edited-audio.${result.suggestedExt}`, mimeType: result.mimeType }
                : null
            }
          />
        </div>
      }
    />
  );
}

export function VideoFramesTool() {
  const { t } = useTranslation('tools-media');
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [fps, setFps] = useState(0.5);
  const [maxFrames, setMaxFrames] = useState(12);
  const [frameFmt, setFrameFmt] = useState<'png' | 'jpg'>('png');
  const [sheetCols, setSheetCols] = useState(4);
  const [zipResult, setZipResult] = useState<BinaryResult | null>(null);
  const [sheetResult, setSheetResult] = useState<BinaryResult | null>(null);
  const [sheetUrl, setSheetUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ToolProgress | null>(null);
  const [error, setError] = useState<unknown>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const sheetUrlRef = useRef<string | null>(null);

  const clearSheet = () => {
    if (sheetUrlRef.current) {
      URL.revokeObjectURL(sheetUrlRef.current);
      sheetUrlRef.current = null;
    }
    setSheetUrl(null);
    setSheetResult(null);
  };

  useEffect(() => () => {
    if (sheetUrlRef.current) {
      URL.revokeObjectURL(sheetUrlRef.current);
      sheetUrlRef.current = null;
    }
  }, []);

  useToolHandoff('video-frames', {
    onFiles: (files) => {
      if (files[0]) setFile(files[0]);
    },
  });

  useEffect(() => {
    if (!file) {
      setVideoUrl(null);
      return;
    }
    const copy = new Uint8Array(file.bytes.byteLength);
    copy.set(file.bytes);
    const u = URL.createObjectURL(new Blob([copy.buffer], { type: file.type || 'video/mp4' }));
    setVideoUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  const grabCurrentFrame = async () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) {
      setError(new Error(t('mediaAdvanced.frames.waitForFrame')));
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(v, 0, 0);
    const mime = frameFmt === 'jpg' ? 'image/jpeg' : 'image/png';
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, mime, 0.92));
    if (!blob) return;
    await saveFile(new Uint8Array(await blob.arrayBuffer()), `frame.${frameFmt}`, mime);
  };

  const handleExtractBurst = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    setZipResult(null);
    clearSheet();
    try {
      const frames = await mediaEngine.extractVideoFrames(
        file.bytes,
        file.name,
        { fps, maxFrames, format: frameFmt },
        { onProgress: setProgress },
      );
      const zip = await engines.archive.create(
        frames.map((f) => ({ name: f.filename, bytes: f.bytes })),
        'zip',
      );
      setZipResult(zip);

      // Build contact sheet grid canvas
      const imgs: HTMLImageElement[] = [];
      for (const fr of frames) {
        const copy = new Uint8Array(fr.bytes.byteLength);
        copy.set(fr.bytes);
        const u = URL.createObjectURL(new Blob([copy.buffer], { type: fr.mimeType }));
        try {
          const img = await new Promise<HTMLImageElement>((res, rej) => {
            const el = new Image();
            el.onload = () => res(el);
            el.onerror = rej;
            el.src = u;
          });
          imgs.push(img);
        } finally {
          URL.revokeObjectURL(u);
        }
      }
      if (imgs.length > 0) {
        const cols = Math.max(1, Math.min(sheetCols, imgs.length));
        const rows = Math.ceil(imgs.length / cols);
        const tileW = 320;
        const aspect = (imgs[0].naturalHeight || 180) / Math.max(1, imgs[0].naturalWidth || 320);
        const tileH = Math.round(tileW * aspect);
        const canvas = document.createElement('canvas');
        canvas.width = cols * tileW + (cols + 1) * 8;
        canvas.height = rows * tileH + (rows + 1) * 8;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          imgs.forEach((im, idx) => {
            const c = idx % cols;
            const r = Math.floor(idx / cols);
            ctx.drawImage(im, 8 + c * (tileW + 8), 8 + r * (tileH + 8), tileW, tileH);
          });
          const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
          if (blob) {
            setSheetResult({
              bytes: new Uint8Array(await blob.arrayBuffer()),
              mimeType: 'image/png',
              suggestedExt: 'png',
              stats: { frames: imgs.length, cols, rows },
            });
            const u = URL.createObjectURL(blob);
            if (sheetUrlRef.current) URL.revokeObjectURL(sheetUrlRef.current);
            sheetUrlRef.current = u;
            setSheetUrl(u);
          }
        }
      }
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  return (
    <ToolShell
      tool={FRAMES_TOOL}
      inputPanel={
        <OptionGroup
          title={t('mediaAdvanced.frames.title')}
          description={t('mediaAdvanced.frames.description')}
        >
          <FileDropzone
            accept="video/*"
            label={t('mediaAdvanced.frames.dropLabel')}
            file={file}
            onFile={(f) => {
              setFile(f);
              setZipResult(null);
              clearSheet();
            }}
            onClear={() => {
              setFile(null);
              setZipResult(null);
              clearSheet();
            }}
          />
          <SegmentedControl
            label={t('mediaAdvanced.frames.frameFormat')}
            options={[
              { value: 'png', label: 'PNG' },
              { value: 'jpg', label: 'JPG' },
            ]}
            value={frameFmt}
            onChange={setFrameFmt}
          />
          <div className="grid grid-cols-3 gap-2 text-xs">
            <label className="flex flex-col gap-1 text-text-muted">{t('mediaAdvanced.frames.burstFps')}<input type="number" min={0.1} max={10} step={0.1} value={fps} onChange={(e) => setFps(Math.max(0.1, Number(e.target.value) || 0.5))} className="min-h-9 rounded-lg border border-border-default bg-surface-subtle px-2 font-mono text-text-primary" /></label>
            <label className="flex flex-col gap-1 text-text-muted">{t('mediaAdvanced.frames.maxFrames')}<input type="number" min={1} max={60} value={maxFrames} onChange={(e) => setMaxFrames(Math.max(1, Math.min(60, Number(e.target.value) || 12)))} className="min-h-9 rounded-lg border border-border-default bg-surface-subtle px-2 font-mono text-text-primary" /></label>
            <label className="flex flex-col gap-1 text-text-muted">{t('mediaAdvanced.frames.gridCols')}<input type="number" min={1} max={8} value={sheetCols} onChange={(e) => setSheetCols(Math.max(1, Math.min(8, Number(e.target.value) || 4)))} className="min-h-9 rounded-lg border border-border-default bg-surface-subtle px-2 font-mono text-text-primary" /></label>
          </div>
          {videoUrl && (
            <button
              type="button"
              onClick={() => void grabCurrentFrame()}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border-default bg-surface-card px-3 text-xs font-semibold hover:border-accent"
            >
              <Camera className="h-3.5 w-3.5" /> {t('mediaAdvanced.frames.grabFrame', { format: frameFmt.toUpperCase() })}
            </button>
          )}
        </OptionGroup>
      }
      outputPanel={
        <div className="flex flex-col gap-3">
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          <ProgressOverlay visible={busy} progress={progress} />
          {videoUrl && (
            <video ref={videoRef} src={videoUrl} controls className="max-h-72 w-full rounded-xl border border-border-default bg-black" />
          )}
          {sheetUrl && (
            <div className="flex flex-col gap-2 rounded-xl border border-border-default bg-surface-card p-2">
              <img src={sheetUrl} alt={t('mediaAdvanced.frames.contactSheetAlt')} className="max-h-72 w-full object-contain" />
              {sheetResult && (
                <button
                  type="button"
                  onClick={() => void saveFile(sheetResult.bytes, 'contact-sheet.png', 'image/png')}
                  className="self-end rounded-lg border border-border-default px-3 py-1 text-xs font-medium hover:border-accent"
                >
                  {t('mediaAdvanced.frames.downloadContactSheet')}
                </button>
              )}
            </div>
          )}
          <ActionBar
            primaryLabel={t('mediaAdvanced.frames.extractBurst')}
            primaryIcon={<Film className="h-4 w-4" />}
            onPrimary={() => void handleExtractBurst()}
            primaryDisabled={!file}
            primaryBusy={busy}
            binary={
              zipResult
                ? { bytes: zipResult.bytes, filename: 'video-frames.zip', mimeType: 'application/zip' }
                : null
            }
          />
        </div>
      }
    />
  );
}

export function VideoEditTool() {
  const { t } = useTranslation('tools-media');
  const [files, setFiles] = useState<LoadedFile[]>([]);
  const [outputFormat, setOutputFormat] = useState<Exclude<VideoOutputFormat, 'gif'>>('mp4');
  const [speed, setSpeed] = useState(1);
  const [reverse, setReverse] = useState(false);
  const [rotate, setRotate] = useState<'none' | '90cw' | '90ccw' | '180' | 'hflip' | 'vflip'>('none');
  const [removeAudio, setRemoveAudio] = useState(false);
  const [result, setResult] = useState<BinaryResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ToolProgress | null>(null);
  const [error, setError] = useState<unknown>(null);

  useToolHandoff('video-edit', {
    onFiles: (incoming) => {
      if (incoming.length > 0) setFiles((prev) => [...prev, ...incoming]);
    },
  });

  const handleRun = async () => {
    if (files.length === 0) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const out = await mediaEngine.editVideo(
        files.map((f) => ({ bytes: f.bytes, name: f.name })),
        { outputFormat, speed, reverse, rotate, removeAudio },
        { onProgress: setProgress },
      );
      setResult(out);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  return (
    <ToolShell
      tool={VIDEO_EDIT_TOOL}
      inputPanel={
        <OptionGroup
          title={t('mediaAdvanced.video.title')}
          description={t('mediaAdvanced.video.description')}
        >
          <FileDropzone
            accept="video/*"
            multiple
            label={t('mediaAdvanced.video.dropLabel')}
            file={files.length === 1 ? files[0] : null}
            onFile={(f) => setFiles((prev) => [...prev, f])}
            onFiles={(incoming) => setFiles((prev) => [...prev, ...incoming])}
            onClear={() => {
              setFiles([]);
              setResult(null);
            }}
          />
          <BatchInputList
            files={files}
            onRemove={(idx) => setFiles((prev) => prev.filter((_, i) => i !== idx))}
            onClearAll={() => {
              setFiles([]);
              setResult(null);
            }}
          />
          <SegmentedControl
            label={t('mediaAdvanced.video.outputContainer')}
            options={[
              { value: 'mp4', label: 'MP4' },
              { value: 'webm', label: 'WebM' },
              { value: 'mov', label: 'MOV' },
              { value: 'mkv', label: 'MKV' },
            ]}
            value={outputFormat}
            onChange={setOutputFormat}
          />
          <SegmentedControl
            label={t('mediaAdvanced.video.rotateFlip')}
            options={[
              { value: 'none', label: t('mediaAdvanced.video.rotateNone') },
              { value: '90cw', label: t('mediaAdvanced.video.rotate90cw') },
              { value: '90ccw', label: t('mediaAdvanced.video.rotate90ccw') },
              { value: '180', label: '180°' },
              { value: 'hflip', label: t('mediaAdvanced.video.flipH') },
              { value: 'vflip', label: t('mediaAdvanced.video.flipV') },
            ]}
            value={rotate}
            onChange={setRotate}
          />
          <label className="flex flex-col gap-1 text-xs font-medium text-text-muted">
            {t('mediaAdvanced.video.playbackSpeed', { speed: speed.toFixed(2) })}
            <input type="range" min={0.25} max={4} step={0.25} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} />
          </label>
          <div className="flex flex-wrap gap-4 text-xs text-text-primary">
            <label className="flex items-center gap-2"><input type="checkbox" checked={reverse} onChange={(e) => setReverse(e.target.checked)} /> {t('mediaAdvanced.video.reverse')}</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={removeAudio} onChange={(e) => setRemoveAudio(e.target.checked)} /> {t('mediaAdvanced.video.muteAudio')}</label>
          </div>
        </OptionGroup>
      }
      outputPanel={
        <div className="flex flex-col gap-3">
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          <ProgressOverlay visible={busy} progress={progress} />
          {result && (
            <ResultStatBar
              afterBytes={result.bytes.byteLength}
              items={[
                { label: t('mediaAdvanced.video.clips'), value: String(result.stats.clipCount ?? files.length) },
                { label: t('mediaAdvanced.video.format'), value: outputFormat.toUpperCase(), tone: 'success' },
              ]}
            />
          )}
          <ActionBar
            primaryLabel={
              files.length > 1
                ? t('mediaAdvanced.video.mergeExport', { count: files.length })
                : t('mediaAdvanced.video.applyEdit')
            }
            primaryIcon={<Film className="h-4 w-4" />}
            onPrimary={() => void handleRun()}
            primaryDisabled={files.length === 0}
            primaryBusy={busy}
            binary={
              result
                ? { bytes: result.bytes, filename: `edited-video.${result.suggestedExt}`, mimeType: result.mimeType }
                : null
            }
          />
        </div>
      }
    />
  );
}
