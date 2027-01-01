import { Film, Music } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActionBar,
  ErrorBanner,
  FileDropzone,
  OptionGroup,
  ProgressOverlay,
  ResultStatBar,
  SegmentedControl,
  SliderField,
  ToggleField,
  ToolShell,
  type LoadedFile,
} from '../../components/ui';
import {
  COMPATIBLE_VIDEO_CODECS,
  mediaEngine,
  NATIVE_COMPATIBLE_VIDEO_CODECS,
  type AudioOutputFormat,
  type OgunDesktopCapabilities,
  type VideoCodec,
  type VideoOutputFormat,
} from '../../engines/media';
import type { BinaryResult, ToolProgress } from '../../engines/types';
import { useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';
import { VideoConvertPreview, VideoCropPreview } from './VideoCropPreview';

type MediaMode = 'convert' | 'resize' | 'trim' | 'audio';
type ResolutionPreset = 'original' | '1080' | '720' | '480' | '360' | 'custom';

const VIDEO_CODEC_LABELS: Record<VideoCodec, string> = {
  auto: 'Auto',
  libx264: 'H.264 (x264)',
  libx265: 'H.265 (x265)',
  libvpx: 'VP8',
  'libvpx-vp9': 'VP9',
  libsvtav1: 'AV1 (SVT)',
  mpeg4: 'MPEG-4',
  copy: 'Copy',
};

function MediaOperationTool({ mode, toolId }: { mode: MediaMode; toolId: string }) {
  const { t } = useTranslation('tools-media');
  const tool = getToolById(toolId);

  const [file, setFile] = useState<LoadedFile | null>(null);
  const [videoFmt, setVideoFmt] = useState<VideoOutputFormat>('mp4');
  const [videoCodec, setVideoCodec] = useState<VideoCodec>('auto');
  const [audioFmt, setAudioFmt] = useState<AudioOutputFormat>('mp3');
  const [resolutionPreset, setResolutionPreset] = useState<ResolutionPreset>('original');
  const [customWidth, setCustomWidth] = useState('1280');
  const [customHeight, setCustomHeight] = useState('');
  const [removeAudio, setRemoveAudio] = useState(false);
  const [aspectPreset, setAspectPreset] = useState<'original' | '16:9' | '1:1' | '9:16'>('9:16');
  const [scaleWidth, setScaleWidth] = useState(1280);
  const [startSec, setStartSec] = useState(0);
  const [durSec, setDurSec] = useState(10);
  const [targetMb, setTargetMb] = useState(8);

  const [result, setResult] = useState<BinaryResult | null>(null);
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ToolProgress | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [desktopCaps, setDesktopCaps] = useState<OgunDesktopCapabilities | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    void mediaEngine.getDesktopCapabilities().then(setDesktopCaps);
  }, []);

  useToolHandoff(toolId, {
    onFiles: (files) => {
      if (files[0]) {
        setFile(files[0]);
        setResult(null);
      }
    },
  });

  useEffect(() => {
    if (!result) {
      setResultUrl(null);
      return;
    }
    const copy = new Uint8Array(result.bytes.byteLength);
    copy.set(result.bytes);
    const url = URL.createObjectURL(new Blob([copy.buffer], { type: result.mimeType }));
    setResultUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [result]);

  const parsedCustomWidth = Number.parseInt(customWidth, 10);
  const parsedCustomHeight = Number.parseInt(customHeight, 10);
  const effectiveCustomW =
    resolutionPreset === 'custom' && Number.isFinite(parsedCustomWidth) && parsedCustomWidth > 0
      ? parsedCustomWidth
      : undefined;
  const effectiveCustomH =
    resolutionPreset === 'custom' && Number.isFinite(parsedCustomHeight) && parsedCustomHeight > 0
      ? parsedCustomHeight
      : undefined;
  const isResizing =
    mode === 'convert' &&
    ((resolutionPreset !== 'original' && resolutionPreset !== 'custom') ||
      Boolean(effectiveCustomW || effectiveCustomH));

  const codecMatrix = desktopCaps?.nativeFfmpeg
    ? NATIVE_COMPATIBLE_VIDEO_CODECS
    : COMPATIBLE_VIDEO_CODECS;
  const availableCodecs = codecMatrix[videoFmt].filter(
    (c) => !(c === 'copy' && isResizing),
  );
  const effectiveCodec: VideoCodec = availableCodecs.includes(videoCodec) ? videoCodec : 'auto';

  const handleVideoFmtChange = (next: VideoOutputFormat) => {
    setVideoFmt(next);
    if (!codecMatrix[next].includes(videoCodec)) {
      setVideoCodec('auto');
    }
  };

  const handleResolutionChange = (next: ResolutionPreset) => {
    setResolutionPreset(next);
    if (next !== 'original' && videoCodec === 'copy') {
      setVideoCodec('auto');
    }
  };

  const handleRun = async () => {
    if (!file) return;
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;

    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const out =
        mode === 'audio'
          ? await mediaEngine.extractAudio(file.bytes, file.name, audioFmt, {
              signal: ac.signal,
              onProgress: setProgress,
            })
          : await mediaEngine.convertVideo(
              file.bytes,
              file.name,
              {
                outputFormat: videoFmt,
                videoCodec: mode === 'convert' ? effectiveCodec : undefined,
                aspectPreset: mode === 'resize' ? aspectPreset : 'original',
                scaleWidth: mode === 'resize' ? scaleWidth : undefined,
                customWidth: mode === 'convert' ? effectiveCustomW : undefined,
                customHeight: mode === 'convert' ? effectiveCustomH : undefined,
                maxHeight:
                  mode === 'convert' &&
                  resolutionPreset !== 'original' &&
                  resolutionPreset !== 'custom'
                    ? Number(resolutionPreset)
                    : undefined,
                removeAudio: mode === 'convert' ? removeAudio : undefined,
                startSeconds: mode === 'trim' ? startSec : undefined,
                durationSeconds: mode === 'trim' ? durSec : undefined,
                targetSizeMb: mode === 'trim' ? targetMb : undefined,
              },
              { signal: ac.signal, onProgress: setProgress },
            );
      setResult(out);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const sourceStem =
    file?.name.replace(/^.*[\\/]/, '').replace(/\.[^./\\]+$/, '') || 'ogun-media';
  const outName = `${sourceStem}.${result?.suggestedExt ?? (mode === 'audio' ? audioFmt : videoFmt)}`;

  const primaryLabel =
    mode === 'audio'
      ? t('videoAudioStudio.primary.extract', { format: audioFmt.toUpperCase() })
      : mode === 'resize'
        ? t('videoAudioStudio.primary.cropExport', { format: videoFmt.toUpperCase() })
        : mode === 'trim'
          ? t('videoAudioStudio.primary.trimCompress', { format: videoFmt.toUpperCase() })
          : t('videoAudioStudio.primary.convert', { format: videoFmt.toUpperCase() });

  const getCodecLabel = (codec: VideoCodec) => {
    if (codec === 'auto') return t('videoAudioStudio.codec.auto');
    if (codec === 'copy') return t('videoAudioStudio.codec.copy');
    return VIDEO_CODEC_LABELS[codec];
  };

  const actions = (
    <ActionBar
      verticalOnDesktop
      primaryLabel={primaryLabel}
      primaryIcon={mode === 'audio' ? <Music className="h-4 w-4" /> : <Film className="h-4 w-4" />}
      onPrimary={() => void handleRun()}
      primaryDisabled={!file}
      primaryBusy={busy}
    />
  );

  const inputPanel = (
    <>
      <OptionGroup
        title={mode === 'audio' ? t('videoAudioStudio.sourceMedia') : t('videoAudioStudio.sourceVideo')}
        info={
          desktopCaps?.nativeFfmpeg
            ? t('videoAudioStudio.engineInfo.native', {
                version: desktopCaps.ffmpegVersion ?? t('videoAudioStudio.engineInfo.systemFfmpeg'),
              })
            : t('videoAudioStudio.engineInfo.wasm', {
                runtime: mediaEngine.isMultiThreaded()
                  ? t('videoAudioStudio.engineInfo.multiThreaded')
                  : t('videoAudioStudio.engineInfo.singleThreaded'),
                availability: mediaEngine.isBundledOffline()
                  ? t('videoAudioStudio.engineInfo.bundledOffline')
                  : t('videoAudioStudio.engineInfo.onDemand'),
              })
        }
      >
        <FileDropzone
          accept={mode === 'audio' ? 'video/*,audio/*' : 'video/*'}
          label={mode === 'audio' ? t('videoAudioStudio.dropAudio') : t('videoAudioStudio.dropVideo')}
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

      <OptionGroup
        title={
          mode === 'audio'
            ? t('videoAudioStudio.audioOutputSettings')
            : t('videoAudioStudio.transcodeSettings')
        }
        info={
          mode === 'convert' && videoFmt !== 'gif'
            ? desktopCaps?.nativeFfmpeg
              ? t('videoAudioStudio.codecInfo.native', { format: videoFmt.toUpperCase() })
              : t('videoAudioStudio.codecInfo.wasm', { format: videoFmt.toUpperCase() })
            : undefined
        }
      >
        {mode === 'audio' ? (
          <SegmentedControl
            label={t('videoAudioStudio.audioFormat')}
            options={[
              { value: 'mp3', label: 'MP3' },
              { value: 'wav', label: 'WAV' },
              { value: 'ogg', label: 'OGG' },
              { value: 'flac', label: 'FLAC' },
              { value: 'm4a', label: 'M4A' },
            ]}
            value={audioFmt}
            onChange={setAudioFmt}
          />
        ) : (
          <SegmentedControl
            label={t('videoAudioStudio.outputContainer')}
            options={[
              { value: 'mp4', label: 'MP4' },
              { value: 'webm', label: 'WebM' },
              { value: 'mov', label: 'MOV' },
              { value: 'mkv', label: 'MKV' },
              { value: 'avi', label: 'AVI' },
              { value: 'wmv', label: 'WMV' },
              { value: 'gif', label: 'GIF' },
            ]}
            value={videoFmt}
            onChange={handleVideoFmtChange}
          />
        )}

        {mode === 'convert' && (
          <>
            {videoFmt !== 'gif' && (
              <SegmentedControl
                label={t('videoAudioStudio.videoCodec')}
                options={availableCodecs.map((c) => ({
                  value: c,
                  label: getCodecLabel(c),
                }))}
                value={effectiveCodec}
                onChange={setVideoCodec}
              />
            )}
            <SegmentedControl
              label={t('videoAudioStudio.resolution')}
              options={[
                { value: 'original', label: t('videoAudioStudio.original') },
                { value: '1080', label: '1080p' },
                { value: '720', label: '720p' },
                { value: '480', label: '480p' },
                { value: '360', label: '360p' },
                { value: 'custom', label: t('videoAudioStudio.custom') },
              ]}
              value={resolutionPreset}
              onChange={handleResolutionChange}
            />
            {resolutionPreset === 'custom' && (
              <div className="flex flex-col gap-2 rounded-xl border border-border-default bg-surface-subtle/50 p-3">
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1 text-xs font-medium text-text-muted">
                    <span>{t('videoAudioStudio.widthPx')}</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={16}
                      max={7680}
                      step={2}
                      placeholder={t('videoAudioStudio.autoPlaceholder')}
                      value={customWidth}
                      onChange={(e) => setCustomWidth(e.target.value)}
                      className="min-h-10 rounded-lg border border-border-default bg-surface-card px-3 font-mono text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-medium text-text-muted">
                    <span>{t('videoAudioStudio.heightPx')}</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={16}
                      max={7680}
                      step={2}
                      placeholder={t('videoAudioStudio.autoPlaceholder')}
                      value={customHeight}
                      onChange={(e) => setCustomHeight(e.target.value)}
                      className="min-h-10 rounded-lg border border-border-default bg-surface-card px-3 font-mono text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
                    />
                  </label>
                </div>
                <p className="text-[11px] text-text-muted">{t('videoAudioStudio.customResHint')}</p>
              </div>
            )}
            {videoFmt !== 'gif' && (
              <ToggleField
                label={t('videoAudioStudio.removeAudioLabel')}
                description={t('videoAudioStudio.removeAudioDesc')}
                checked={removeAudio}
                onChange={setRemoveAudio}
              />
            )}
          </>
        )}

        {mode === 'resize' && (
          <>
            <SegmentedControl
              label={t('videoAudioStudio.socialAspectRatio')}
              options={[
                { value: 'original', label: t('videoAudioStudio.original') },
                { value: '16:9', label: '16:9' },
                { value: '1:1', label: '1:1' },
                { value: '9:16', label: '9:16' },
              ]}
              value={aspectPreset}
              onChange={setAspectPreset}
            />
            <SliderField
              label={t('videoAudioStudio.outputWidth')}
              value={scaleWidth}
              min={240}
              max={1920}
              step={80}
              defaultValue={1280}
              unit="px"
              onChange={setScaleWidth}
            />
          </>
        )}

        {mode === 'trim' && (
          <>
            <SliderField
              label={t('videoAudioStudio.startTime')}
              value={startSec}
              min={0}
              max={300}
              defaultValue={0}
              unit="s"
              onChange={setStartSec}
            />
            <SliderField
              label={t('videoAudioStudio.clipDuration')}
              value={durSec}
              min={1}
              max={180}
              defaultValue={10}
              unit="s"
              onChange={setDurSec}
            />
            <SliderField
              label={t('videoAudioStudio.targetSizeBudget')}
              value={targetMb}
              min={1}
              max={100}
              defaultValue={8}
              unit="MB"
              onChange={setTargetMb}
            />
          </>
        )}

      </OptionGroup>
    </>
  );

  const outputPanel = (
    <>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      <ProgressOverlay
        visible={busy}
        progress={progress}
        onCancel={() => abortRef.current?.abort()}
      />
      {result ? (
        <OptionGroup title={t('videoAudioStudio.processedMediaReady')}>
          {resultUrl && result.mimeType.startsWith('video/') && (
            <video
              controls
              playsInline
              src={resultUrl}
              className="max-h-96 w-full rounded-xl border border-border-default bg-zinc-950"
            />
          )}
          {resultUrl && result.mimeType.startsWith('audio/') && (
            <audio controls src={resultUrl} className="w-full" />
          )}
          {resultUrl && result.mimeType === 'image/gif' && (
            <img
              src={resultUrl}
              alt={outName}
              className="mx-auto max-h-96 max-w-full rounded-xl border border-border-default object-contain"
            />
          )}
          <ResultStatBar
            beforeBytes={file?.size}
            afterBytes={result.bytes.byteLength}
            items={[
              {
                label: t('videoAudioStudio.stats.format'),
                value: result.suggestedExt.toUpperCase(),
                tone: 'success',
              },
            ]}
          />
          <ActionBar binary={{ bytes: result.bytes, filename: outName, mimeType: result.mimeType }} />
        </OptionGroup>
      ) : null}
      {mode === 'resize' && file && (
        <VideoCropPreview file={file} aspectPreset={aspectPreset} scaleWidth={scaleWidth} />
      )}
      {mode === 'convert' && file && (
        <VideoConvertPreview
          file={file}
          outputFormat={videoFmt}
          customWidth={effectiveCustomW}
          customHeight={effectiveCustomH}
          maxHeight={
            resolutionPreset !== 'original' && resolutionPreset !== 'custom'
              ? Number(resolutionPreset)
              : undefined
          }
          removeAudio={removeAudio}
        />
      )}
    </>
  );

  const cliResolution =
    resolutionPreset === 'custom'
      ? effectiveCustomW && effectiveCustomH
        ? `${effectiveCustomW}x${effectiveCustomH}`
        : effectiveCustomW
          ? `${effectiveCustomW}xauto`
          : effectiveCustomH
            ? `autox${effectiveCustomH}`
            : undefined
      : resolutionPreset !== 'original'
        ? `${resolutionPreset}p`
        : undefined;

  return (
    <ToolShell
      tool={tool}
      cliCommand={tool.cliTemplate({
        videoFmt,
        audioFmt,
        codec:
          mode === 'convert' && videoFmt !== 'gif' && effectiveCodec !== 'auto'
            ? effectiveCodec
            : undefined,
        resolution: cliResolution,
        removeAudio: mode === 'convert' && videoFmt !== 'gif' && removeAudio,
      })}
      inputPanel={inputPanel}
      outputPanel={outputPanel}
      actionBar={actions}
    />
  );
}

export function VideoConvertTool() {
  return <MediaOperationTool mode="convert" toolId="video-convert" />;
}

export function VideoCropTool() {
  return <MediaOperationTool mode="resize" toolId="video-crop" />;
}

export function VideoTrimTool() {
  return <MediaOperationTool mode="trim" toolId="video-trim" />;
}

export function AudioExtractTool() {
  return <MediaOperationTool mode="audio" toolId="audio-extract" />;
}

export default VideoConvertTool;
