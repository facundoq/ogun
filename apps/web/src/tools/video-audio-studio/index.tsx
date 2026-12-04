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

const TOOL = getToolById('video-audio-studio');

type MediaTab = 'convert' | 'resize' | 'trim' | 'audio';

export default function VideoAudioStudioTool() {
  const [tab, setTab] = useState<MediaTab>('convert');
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [videoFmt, setVideoFmt] = useState<VideoOutputFormat>('mp4');
  const [audioFmt, setAudioFmt] = useState<AudioOutputFormat>('mp3');
  const [aspectPreset, setAspectPreset] = useState<'original' | '16:9' | '1:1' | '9:16'>('original');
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
        tab === 'audio'
          ? await mediaEngine.extractAudio(file.bytes, file.name, audioFmt, {
              signal: ac.signal,
              onProgress: setProgress,
            })
          : await mediaEngine.convertVideo(
              file.bytes,
              file.name,
              {
                outputFormat: videoFmt,
                aspectPreset: tab === 'resize' ? aspectPreset : 'original',
                scaleWidth: tab === 'resize' ? scaleWidth : undefined,
                startSeconds: tab === 'trim' ? startSec : undefined,
                durationSeconds: tab === 'trim' ? durSec : undefined,
                targetSizeMb: tab === 'trim' ? targetMb : undefined,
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

  const outName = `ogun-media.${result?.suggestedExt ?? (tab === 'audio' ? audioFmt : videoFmt)}`;

  const actions = (
    <ActionBar
      primaryLabel={tab === 'audio' ? `Extract ${audioFmt.toUpperCase()}` : 'Process Video'}
      primaryIcon={tab === 'audio' ? <Music className="h-4 w-4" /> : <Film className="h-4 w-4" />}
      onPrimary={() => void handleRun()}
      primaryDisabled={!file}
      primaryBusy={busy}
      binary={result ? { bytes: result.bytes, filename: outName, mimeType: result.mimeType } : null}
    />
  );

  const inputPanel = (
    <>
      <OptionGroup
        title="Video & Audio Engine (FFmpeg WASM)"
        description={`Runtime: ${mediaEngine.isMultiThreaded() ? 'Multi-Threaded SharedArrayBuffer' : 'Single-Threaded (no COOP/COEP required)'}. Core loads on-demand (~31 MB) on first run.`}
      >
        <SegmentedControl
          options={[
            { value: 'convert', label: 'Convert' },
            { value: 'resize', label: 'Resize/Crop' },
            { value: 'trim', label: 'Trim/Compress' },
            { value: 'audio', label: 'Audio' },
          ]}
          value={tab}
          onChange={setTab}
        />
        <FileDropzone
          accept="video/*,audio/*"
          label="Drop a video or audio clip"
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

      <OptionGroup title="Transcode Settings">
        {tab === 'audio' ? (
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

        {tab === 'resize' && (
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
            <SliderField label="Output Width" value={scaleWidth} min={240} max={1920} step={80} defaultValue={1280} unit="px" onChange={setScaleWidth} />
          </>
        )}

        {tab === 'trim' && (
          <>
            <SliderField label="Start Time" value={startSec} min={0} max={300} defaultValue={0} unit="s" onChange={setStartSec} />
            <SliderField label="Clip Duration" value={durSec} min={1} max={180} defaultValue={10} unit="s" onChange={setDurSec} />
            <SliderField label="Target Size Budget" value={targetMb} min={1} max={100} defaultValue={8} unit="MB" onChange={setTargetMb} />
          </>
        )}

        <div className="hidden lg:block">{actions}</div>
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
      ) : (
        <div className="flex min-h-56 items-center justify-center rounded-2xl border border-border-default bg-surface-card p-8 text-center text-sm text-text-muted">
          Drop a video or audio file to transcode, crop for social formats, trim, or extract audio locally.
        </div>
      )}
    </>
  );

  return (
    <ToolShell
      tool={TOOL}
      cliCommand={TOOL.cliTemplate({ tab, videoFmt, audioFmt })}
      inputPanel={inputPanel}
      outputPanel={outputPanel}
      mobileActionBar={actions}
    />
  );
}
