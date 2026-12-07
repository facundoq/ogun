import { Film, Music } from 'lucide-react';
import { useRef, useState } from 'react';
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
  mediaEngine,
  type AudioOutputFormat,
  type VideoOutputFormat,
} from '../../engines/media';
import type { BinaryResult, ToolProgress } from '../../engines/types';
import { getToolById } from '../../registry/tools';

type MediaMode = 'convert' | 'resize' | 'trim' | 'audio';

function MediaOperationTool({ mode, toolId }: { mode: MediaMode; toolId: string }) {
  const tool = getToolById(toolId);

  const [file, setFile] = useState<LoadedFile | null>(null);
  const [videoFmt, setVideoFmt] = useState<VideoOutputFormat>('mp4');
  const [audioFmt, setAudioFmt] = useState<AudioOutputFormat>('mp3');
  const [resolutionPreset, setResolutionPreset] = useState<'original' | '1080' | '720' | '480' | '360'>(
    'original',
  );
  const [removeAudio, setRemoveAudio] = useState(false);
  const [aspectPreset, setAspectPreset] = useState<'original' | '16:9' | '1:1' | '9:16'>('9:16');
  const [scaleWidth, setScaleWidth] = useState(1280);
  const [startSec, setStartSec] = useState(0);
  const [durSec, setDurSec] = useState(10);
  const [targetMb, setTargetMb] = useState(8);

  const [result, setResult] = useState<BinaryResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ToolProgress | null>(null);
  const [error, setError] = useState<unknown>(null);
  const abortRef = useRef<AbortController | null>(null);

  const handleRun = async () => {
    if (!file) return;
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;

    setBusy(true);
    setError(null);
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
                aspectPreset: mode === 'resize' ? aspectPreset : 'original',
                scaleWidth: mode === 'resize' ? scaleWidth : undefined,
                maxHeight:
                  mode === 'convert' && resolutionPreset !== 'original'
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
      ? `Extract ${audioFmt.toUpperCase()}`
      : mode === 'resize'
        ? `Crop & Export ${videoFmt.toUpperCase()}`
        : mode === 'trim'
          ? `Trim & Compress ${videoFmt.toUpperCase()}`
          : `Convert to ${videoFmt.toUpperCase()}`;

  const actions = (
    <ActionBar
      verticalOnDesktop
      primaryLabel={primaryLabel}
      primaryIcon={mode === 'audio' ? <Music className="h-4 w-4" /> : <Film className="h-4 w-4" />}
      onPrimary={() => void handleRun()}
      primaryDisabled={!file}
      primaryBusy={busy}
      binary={result ? { bytes: result.bytes, filename: outName, mimeType: result.mimeType } : null}
    />
  );

  const inputPanel = (
    <>
      <OptionGroup
        title="FFmpeg WASM Engine"
        description={`Runtime: ${mediaEngine.isMultiThreaded() ? 'Multi-Threaded SharedArrayBuffer' : 'Single-Threaded (no COOP/COEP required)'}. Core loads on-demand (~31 MB) on first run.`}
      >
        <FileDropzone
          accept={mode === 'audio' ? 'video/*,audio/*' : 'video/*'}
          label={mode === 'audio' ? 'Drop a video or audio clip' : 'Drop a video clip'}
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

      <OptionGroup title={mode === 'audio' ? 'Audio Output Settings' : 'Transcode Settings'}>
        {mode === 'audio' ? (
          <SegmentedControl
            label="Audio Format"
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
            label="Output Container"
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
            onChange={setVideoFmt}
          />
        )}

        {mode === 'convert' && (
          <>
            <SegmentedControl
              label="Max Resolution"
              options={[
                { value: 'original', label: 'Original' },
                { value: '1080', label: '1080p' },
                { value: '720', label: '720p' },
                { value: '480', label: '480p' },
                { value: '360', label: '360p' },
              ]}
              value={resolutionPreset}
              onChange={setResolutionPreset}
            />
            {videoFmt !== 'gif' && (
              <ToggleField
                label="Remove audio track"
                description="Strip sound completely (-an) to produce a smaller, silent video."
                checked={removeAudio}
                onChange={setRemoveAudio}
              />
            )}
          </>
        )}

        {mode === 'resize' && (
          <>
            <SegmentedControl
              label="Social Aspect Ratio"
              options={[
                { value: 'original', label: 'Original' },
                { value: '16:9', label: '16:9' },
                { value: '1:1', label: '1:1' },
                { value: '9:16', label: '9:16' },
              ]}
              value={aspectPreset}
              onChange={setAspectPreset}
            />
            <SliderField
              label="Output Width"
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
              label="Start Time"
              value={startSec}
              min={0}
              max={300}
              defaultValue={0}
              unit="s"
              onChange={setStartSec}
            />
            <SliderField
              label="Clip Duration"
              value={durSec}
              min={1}
              max={180}
              defaultValue={10}
              unit="s"
              onChange={setDurSec}
            />
            <SliderField
              label="Target Size Budget"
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
        <OptionGroup title="Processed Media Ready">
          <ResultStatBar
            beforeBytes={file?.size}
            afterBytes={result.bytes.byteLength}
            items={[{ label: 'Format', value: result.suggestedExt.toUpperCase(), tone: 'success' }]}
          />
          <ActionBar binary={{ bytes: result.bytes, filename: outName, mimeType: result.mimeType }} />
        </OptionGroup>
      ) : null}
    </>
  );

  return (
    <ToolShell
      tool={tool}
      cliCommand={tool.cliTemplate({
        videoFmt,
        audioFmt,
        resolution: resolutionPreset !== 'original' ? `${resolutionPreset}p` : undefined,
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
