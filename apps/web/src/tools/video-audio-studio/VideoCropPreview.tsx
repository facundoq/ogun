import { Loader2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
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
  const { t } = useTranslation('tools-media');
  if (loading) {
    return (
      <div className="flex min-h-40 items-center justify-center gap-2 rounded-xl border border-border-default bg-surface-subtle/60 p-6 text-sm text-text-muted">
        <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
        <span>{t('videoAudioStudio.preview.extracting')}</span>
      </div>
    );
  }
  if (failed) {
    return (
      <p className="rounded-xl border border-border-default bg-surface-subtle/60 p-4 text-xs text-text-muted">
        {t('videoAudioStudio.preview.unavailable')}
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
  const { t } = useTranslation('tools-media');
  const { frame, loading, failed } = useFirstVideoFrame(file);
  const [viewMode, setViewMode] = useState<PreviewViewMode>('output');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const viewModeOptions = useMemo(
    () =>
      [
        { value: 'output', label: t('videoAudioStudio.preview.modeOutput') },
        { value: 'overlay', label: t('videoAudioStudio.preview.modeOverlay') },
      ] as const,
    [t],
  );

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
    <OptionGroup title={t('videoAudioStudio.preview.title')}>
      <FirstFrameStatus loading={loading} failed={failed} />
      {!loading && !failed && frame && geometry && (
        <div className="flex flex-col gap-3">
          <SegmentedControl
            label={t('videoAudioStudio.preview.modeLabel')}
            options={viewModeOptions}
            value={viewMode}
            onChange={setViewMode}
          />
          <div className="flex items-center justify-center rounded-xl border border-border-default bg-zinc-950/90 p-2">
            <canvas
              ref={canvasRef}
              role="img"
              aria-label={
                viewMode === 'overlay'
                  ? t('videoAudioStudio.preview.cropOverlayAria', {
                      aspect: aspectPreset,
                      width: geometry.outWidth,
                      height: geometry.outHeight,
                    })
                  : t('videoAudioStudio.preview.cropOutputAria', {
                      aspect: aspectPreset,
                      width: geometry.outWidth,
                      height: geometry.outHeight,
                    })
              }
              className="max-h-96 max-w-full rounded-lg"
            />
          </div>
          <ResultStatBar
            items={[
              {
                label: t('videoAudioStudio.stats.source'),
                value: `${geometry.srcWidth}×${geometry.srcHeight}`,
              },
              {
                label: t('videoAudioStudio.stats.output'),
                value: `${geometry.outWidth}×${geometry.outHeight}`,
                tone: 'success',
              },
              { label: t('videoAudioStudio.stats.aspect'), value: aspectPreset },
              ...(geometry.croppedOutPercent >= 0.5
                ? [
                    {
                      label: t('videoAudioStudio.stats.cropped'),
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
  const { t } = useTranslation('tools-media');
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
    <OptionGroup title={t('videoAudioStudio.preview.title')}>
      <FirstFrameStatus loading={loading} failed={failed} />
      {!loading && !failed && frame && geometry && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-center rounded-xl border border-border-default bg-zinc-950/90 p-2">
            <canvas
              ref={canvasRef}
              role="img"
              aria-label={t('videoAudioStudio.preview.convertOutputAria', {
                format: outputFormat.toUpperCase(),
                width: geometry.outWidth,
                height: geometry.outHeight,
              })}
              className="max-h-96 max-w-full rounded-lg"
            />
          </div>
          <ResultStatBar
            items={[
              {
                label: t('videoAudioStudio.stats.source'),
                value: `${geometry.srcWidth}×${geometry.srcHeight}`,
              },
              {
                label: t('videoAudioStudio.stats.output'),
                value: `${geometry.outWidth}×${geometry.outHeight}`,
                tone: geometry.stretched ? 'warning' : 'success',
              },
              { label: t('videoAudioStudio.stats.format'), value: outputFormat.toUpperCase() },
              ...(outputFormat !== 'gif'
                ? [
                    {
                      label: t('videoAudioStudio.stats.audio'),
                      value: removeAudio
                        ? t('videoAudioStudio.stats.muted')
                        : t('videoAudioStudio.stats.included'),
                      tone: removeAudio ? ('warning' as const) : ('default' as const),
                    },
                  ]
                : []),
              ...(geometry.stretched
                ? [
                    {
                      label: t('videoAudioStudio.stats.aspect'),
                      value: t('videoAudioStudio.stats.stretched'),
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
