import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProgressOverlay } from '../components/ui';
import {
  formatEtaDuration,
  parseFfmpegDurationSeconds,
  parseFfmpegTimeSeconds,
  ProgressEtaEstimator,
} from '../engines/eta';
import {
  mediaEngine,
  resetDesktopCapabilitiesCache,
  type OgunDesktopFfmpegProgress,
} from '../engines/media';
import type { ToolProgress } from '../engines/types';

describe('FFmpeg ETA estimator, parsers, ProgressOverlay & mediaEngine wiring', () => {
  afterEach(() => {
    delete window.ogunDesktop;
    resetDesktopCapabilitiesCache();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('parses FFmpeg Duration and time lines and formats ETA durations', () => {
    expect(parseFfmpegDurationSeconds('  Duration: 00:01:30.50, start: 0.000000, bitrate: 1200 kb/s')).toBeCloseTo(
      90.5,
      4,
    );
    expect(parseFfmpegDurationSeconds('  Duration: 01:02:03.25, start: 0.000000')).toBeCloseTo(
      3723.25,
      4,
    );
    expect(parseFfmpegDurationSeconds('  Duration: N/A, start: 0.000000')).toBeNull();
    expect(parseFfmpegDurationSeconds('no duration here')).toBeNull();

    expect(parseFfmpegTimeSeconds('frame=  120 fps= 30 q=28.0 size= 256kB time=00:00:04.25 bitrate= 493kbits/s')).toBeCloseTo(
      4.25,
      4,
    );
    expect(parseFfmpegTimeSeconds('time=01:10:05.00')).toBeCloseTo(4205, 4);
    expect(parseFfmpegTimeSeconds('frame=0 fps=0')).toBeNull();

    expect(formatEtaDuration(0.4)).toBe('< 1s');
    expect(formatEtaDuration(18.2)).toBe('18s');
    expect(formatEtaDuration(75)).toBe('1m 15s');
    expect(formatEtaDuration(3665)).toBe('1h 01m');
  });

  it('suppresses ETA during warmup, estimates accurately, adapts to rate, and returns 0 at completion', () => {
    let now = 1000;
    const est = new ProgressEtaEstimator(() => now);

    // Warmup: too little elapsed time / progress
    now = 1100;
    expect(est.update(0.01).etaSeconds).toBeNull();
    now = 1200;
    expect(est.update(0.05).etaSeconds).toBeNull();

    // Linear 10%/s -> at 20% after 2s, ETA ~8s
    now = 3000;
    const s1 = est.update(0.2);
    expect(s1.elapsedSeconds).toBeCloseTo(2, 4);
    expect(s1.etaSeconds).toBeCloseTo(8, 1);

    // Rate slows down (0.2 -> 0.3 over 2s = 0.05/s); blended rate lies between 0.05 and 0.075
    now = 5000;
    const s2 = est.update(0.3);
    expect(s2.etaSeconds).not.toBeNull();
    expect(s2.etaSeconds!).toBeGreaterThan(8);

    // Near completion -> etaSeconds = 0
    now = 12000;
    expect(est.update(1).etaSeconds).toBe(0);
  });

  it('renders ProgressOverlay ETA suffixes without altering non-ETA callers', () => {
    const { rerender } = render(
      <ProgressOverlay visible progress={{ current: 40, total: 100, stage: 'Transcoding' }} />,
    );
    expect(screen.getByText('40%')).toBeInTheDocument();

    rerender(
      <ProgressOverlay
        visible
        progress={{ current: 5, total: 100, stage: 'Transcoding', etaSeconds: null }}
      />,
    );
    expect(screen.getByText('5% · Estimating ETA…')).toBeInTheDocument();

    rerender(
      <ProgressOverlay
        visible
        progress={{ current: 40, total: 100, stage: 'Transcoding', etaSeconds: 18 }}
      />,
    );
    expect(screen.getByText('40% · ETA 18s')).toBeInTheDocument();

    rerender(
      <ProgressOverlay
        visible
        progress={{ current: 100, total: 100, stage: 'Transcoding', etaSeconds: 0 }}
      />,
    );
    expect(screen.getByText('100% · Finishing…')).toBeInTheDocument();
  });

  it('emits live ETA for convertVideo (including trim duration) and extractAudio via desktop bridge', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);

    let listener: ((ev: OgunDesktopFfmpegProgress) => void) | null = null;
    window.ogunDesktop = {
      getCapabilities: async () => ({
        platform: 'linux',
        arch: 'x64',
        nativeFfmpeg: true,
        ffmpegVersion: 'ffmpeg version 7.0',
        nativeCli: false,
      }),
      onFfmpegProgress: (fn) => {
        listener = fn;
        return () => {
          listener = null;
        };
      },
      runNativeFfmpeg: async (req) => {
        // Source is 100s, trimmed to 10s -> at 5s processed, progress is 50%
        listener?.({ jobId: req.jobId!, durationSeconds: 100, timeSeconds: 0 });
        vi.advanceTimersByTime(1000);
        listener?.({ jobId: req.jobId!, durationSeconds: 100, timeSeconds: 5 });
        return { bytes: new Uint8Array([1, 2, 3, 4]) };
      },
    };

    const convertEvents: ToolProgress[] = [];
    await mediaEngine.convertVideo(
      new Uint8Array([9, 8, 7]),
      'clip.mp4',
      { outputFormat: 'mp4', startSeconds: 10, durationSeconds: 10 },
      { onProgress: (p) => convertEvents.push(p) },
    );
    const mid = convertEvents.find((e) => e.current === 50);
    expect(mid).toBeDefined();
    expect(mid?.etaSeconds).toBeCloseTo(1, 1);

    const audioEvents: ToolProgress[] = [];
    window.ogunDesktop.runNativeFfmpeg = async (req) => {
      listener?.({ jobId: req.jobId!, durationSeconds: 20, timeSeconds: 0 });
      vi.advanceTimersByTime(2000);
      listener?.({ jobId: req.jobId!, durationSeconds: 20, timeSeconds: 10 });
      return { bytes: new Uint8Array([5, 6, 7]) };
    };
    await mediaEngine.extractAudio(new Uint8Array([9, 8, 7]), 'clip.mp4', 'mp3', {
      onProgress: (p) => audioEvents.push(p),
    });
    const audioMid = audioEvents.find((e) => e.current === 50);
    expect(audioMid).toBeDefined();
    expect(audioMid?.etaSeconds).toBeCloseTo(2, 1);
    expect(listener).toBeNull();
  });
});
