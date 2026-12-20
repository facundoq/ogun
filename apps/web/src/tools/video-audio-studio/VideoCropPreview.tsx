import { Loader2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  OptionGroup,
  ResultStatBar,
  SegmentedControl,
  type LoadedFile,
} from '../../components/ui';
import type { VideoOutputFormat } from '../../engines/media';
import {
  computeVideoConvertGeometry,
  computeVideoCropGeometry,
  extractFirstVideoFrame,
  renderCroppedOutputPreview,
  renderCropOverlayPreview,
  type ExtractedVideoFrame,
  type VideoAspectPreset,
} from './cropPreview';

type PreviewViewMode = 'output' | 'overlay';

const VIEW_MODE_OPTIONS = [
  { value: 'output', label: 'Output Preview' },
  { value: 'overlay', label: 'Crop Area' },
] as const;

function useFirstVideoFrame(file: LoadedFile) {
  const [frame, setFrame] = useState<ExtractedVideoFrame | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setFailed(false);
    setFrame(null);

    extractFirstVideoFrame(file, controller.signal)
      .then((extracted) => {
        if (controller.signal.aborted) return;
        setFrame(extracted);
        setLoading(false);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setFailed(true);
        setLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [file]);

  return { frame, loading, failed };
}

function FirstFrameStatus({ loading, failed }: { loading: boolean; failed: boolean }) {
  if (loading) {
    return (
      <div className="flex min-h-40 items-center justify-center gap-2 rounded-xl border border-border-default bg-surface-subtle/60 p-6 text-sm text-text-muted">
        <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
        <span>Extracting first frame…</span>
      </div>
    );
  }
  if (failed) {
    return (
      <p className="rounded-xl border border-border-default bg-surface-subtle/60 p-4 text-xs text-text-muted">
        First-frame preview unavailable for this video format in browser. Export will still run via
        FFmpeg.
      </p>
    );
  }
  return null;
}

export function VideoCropPreview({
  file,
  aspectPreset,
  scaleWidth,
}: {
  file: LoadedFile;
  aspectPreset: VideoAspectPreset;
  scaleWidth: number;
}) {
  const { frame, loading, failed } = useFirstVideoFrame(file);
  const [viewMode, setViewMode] = useState<PreviewViewMode>('output');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const geometry = useMemo(
    () =>
      frame ? computeVideoCropGeometry(frame.width, frame.height, aspectPreset, scaleWidth) : null,
    [frame, aspectPreset, scaleWidth],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !frame || !geometry) return;
    if (viewMode === 'overlay') {
      renderCropOverlayPreview(frame, geometry, canvas);
    } else {
      renderCroppedOutputPreview(frame, geometry, canvas);
    }
  }, [frame, geometry, viewMode]);

  return (
    <OptionGroup title="Output Preview (First Frame)">
      <FirstFrameStatus loading={loading} failed={failed} />
      {!loading && !failed && frame && geometry && (
        <div className="flex flex-col gap-3">
          <SegmentedControl
            label="Preview Mode"
            options={VIEW_MODE_OPTIONS}
            value={viewMode}
            onChange={setViewMode}
          />
          <div className="flex items-center justify-center rounded-xl border border-border-default bg-zinc-950/90 p-2">
            <canvas
              ref={canvasRef}
              role="img"
              aria-label={
                viewMode === 'overlay'
                  ? `Crop area overlay on first frame (${aspectPreset}, ${geometry.outWidth}×${geometry.outHeight})`
                  : `Cropped output preview of first frame (${aspectPreset}, ${geometry.outWidth}×${geometry.outHeight})`
              }
              className="max-h-96 max-w-full rounded-lg"
            />
          </div>
          <ResultStatBar
            items={[
              { label: 'Source', value: `${geometry.srcWidth}×${geometry.srcHeight}` },
              {
                label: 'Output',
                value: `${geometry.outWidth}×${geometry.outHeight}`,
                tone: 'success',
              },
              { label: 'Aspect', value: aspectPreset },
              ...(geometry.croppedOutPercent >= 0.5
                ? [
                    {
                      label: 'Cropped',
                      value: `-${Math.round(geometry.croppedOutPercent)}%`,
                      tone: 'warning' as const,
                    },
                  ]
                : []),
            ]}
          />
        </div>
      )}
    </OptionGroup>
  );
}

export function VideoConvertPreview({
  file,
  outputFormat,
  customWidth,
  customHeight,
  maxHeight,
  removeAudio,
}: {
  file: LoadedFile;
  outputFormat: VideoOutputFormat;
  customWidth?: number;
  customHeight?: number;
  maxHeight?: number;
  removeAudio: boolean;
}) {
  const { frame, loading, failed } = useFirstVideoFrame(file);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const geometry = useMemo(
    () =>
      frame
        ? computeVideoConvertGeometry(frame.width, frame.height, {
            customWidth,
            customHeight,
            maxHeight,
          })
        : null,
    [frame, customWidth, customHeight, maxHeight],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !frame || !geometry) return;
    renderCroppedOutputPreview(frame, geometry, canvas);
  }, [frame, geometry]);

  return (
    <OptionGroup title="Output Preview (First Frame)">
      <FirstFrameStatus loading={loading} failed={failed} />
      {!loading && !failed && frame && geometry && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-center rounded-xl border border-border-default bg-zinc-950/90 p-2">
            <canvas
              ref={canvasRef}
              role="img"
              aria-label={`Output preview of first frame (${outputFormat.toUpperCase()}, ${geometry.outWidth}×${geometry.outHeight})`}
              className="max-h-96 max-w-full rounded-lg"
            />
          </div>
          <ResultStatBar
            items={[
              { label: 'Source', value: `${geometry.srcWidth}×${geometry.srcHeight}` },
              {
                label: 'Output',
                value: `${geometry.outWidth}×${geometry.outHeight}`,
                tone: geometry.stretched ? 'warning' : 'success',
              },
              { label: 'Format', value: outputFormat.toUpperCase() },
              ...(outputFormat !== 'gif'
                ? [
                    {
                      label: 'Audio',
                      value: removeAudio ? 'Muted' : 'Included',
                      tone: removeAudio ? ('warning' as const) : ('default' as const),
                    },
                  ]
                : []),
              ...(geometry.stretched
                ? [
                    {
                      label: 'Aspect',
                      value: 'Stretched',
                      tone: 'warning' as const,
                    },
                  ]
                : []),
            ]}
          />
        </div>
      )}
    </OptionGroup>
  );
}
