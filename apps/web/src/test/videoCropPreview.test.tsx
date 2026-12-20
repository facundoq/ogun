import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../components/ui';
import { setPendingHandoff } from '../platform';
import * as cropPreview from '../tools/video-audio-studio/cropPreview';
import {
  computeVideoConvertGeometry,
  computeVideoCropGeometry,
} from '../tools/video-audio-studio/cropPreview';
import { VideoConvertTool, VideoCropTool } from '../tools/video-audio-studio';

describe('Video Crop & Social Resizer — First-Frame Output Preview', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('computes exact center-crop geometry and even output dimensions', () => {
    const r320 = computeVideoCropGeometry(1920, 1080, '9:16', 320);
    expect(r320.outWidth).toBe(320);
    expect(r320.outHeight).toBe(568);
    expect(r320.cropWidth).toBeCloseTo(607.5, 4);
    expect(r320.cropHeight).toBe(1080);
    expect(r320.cropX).toBeCloseTo(656.25, 4);
    expect(r320.cropY).toBe(0);
    expect(r320.croppedOutPercent).toBeGreaterThan(68);

    const r1080 = computeVideoCropGeometry(1920, 1080, '9:16', 1080);
    expect(r1080.outWidth).toBe(1080);
    expect(r1080.outHeight).toBe(1920);
    expect(r1080.cropWidth).toBeCloseTo(607.5, 4);
    expect(r1080.cropX).toBeCloseTo(656.25, 4);

    const square = computeVideoCropGeometry(1920, 1080, '1:1', 1080);
    expect(square.outWidth).toBe(1080);
    expect(square.outHeight).toBe(1080);
    expect(square.cropX).toBe(420);
    expect(square.cropY).toBe(0);

    const portraitToWide = computeVideoCropGeometry(1080, 1920, '16:9', 1280);
    expect(portraitToWide.outWidth).toBe(1280);
    expect(portraitToWide.outHeight).toBe(720);
    expect(portraitToWide.cropY).toBeCloseTo(656.25, 4);

    const original = computeVideoCropGeometry(1920, 1080, 'original', 960);
    expect(original.outWidth).toBe(960);
    expect(original.outHeight).toBe(540);
    expect(original.croppedOutPercent).toBe(0);

    const oddWidth = computeVideoCropGeometry(1920, 1080, '16:9', 501);
    expect(oddWidth.outWidth).toBe(500);
    expect(oddWidth.outHeight % 2).toBe(0);
  });

  it('shows first-frame preview immediately, updates live across presets/width, and does not re-decode', async () => {
    const fakeCanvas = document.createElement('canvas');
    fakeCanvas.width = 640;
    fakeCanvas.height = 360;
    const extractSpy = vi
      .spyOn(cropPreview, 'extractFirstVideoFrame')
      .mockResolvedValue({ canvas: fakeCanvas, width: 1920, height: 1080 });

    setPendingHandoff({
      targetToolId: 'video-crop',
      source: 'smart-drop',
      files: [
        {
          name: 'clip.mp4',
          size: 4,
          type: 'video/mp4',
          bytes: new Uint8Array([0, 1, 2, 3]),
        },
      ],
    });

    render(
      <ThemeProvider>
        <MemoryRouter>
          <VideoCropTool />
        </MemoryRouter>
      </ThemeProvider>,
    );

    expect(screen.getByText('Output Preview (First Frame)')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText('1920×1080')).toBeInTheDocument();
    });
    expect(screen.getByText('1280×2276')).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: /Cropped output preview of first frame \(9:16, 1280×2276\)/ }),
    ).toBeInTheDocument();
    expect(extractSpy).toHaveBeenCalledTimes(1);

    // Switch to 1:1
    fireEvent.click(screen.getByRole('radio', { name: '1:1' }));
    expect(screen.getByText('1280×1280')).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: /Cropped output preview of first frame \(1:1, 1280×1280\)/ }),
    ).toBeInTheDocument();

    // Switch to 16:9
    fireEvent.click(screen.getByRole('radio', { name: '16:9' }));
    expect(screen.getByText('1280×720')).toBeInTheDocument();

    // Switch to Original -> no Cropped: badge
    fireEvent.click(screen.getByRole('radio', { name: 'Original' }));
    expect(screen.getByText('1280×720')).toBeInTheDocument();
    expect(screen.queryByText('Cropped:')).toBeNull();

    // Back to 9:16 and width 320 -> 320x568
    fireEvent.click(screen.getByRole('radio', { name: '9:16' }));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Output Width value' }), {
      target: { value: '320' },
    });
    expect(screen.getByText('320×568')).toBeInTheDocument();

    // Toggle Crop Area overlay
    fireEvent.click(screen.getByRole('radio', { name: 'Crop Area' }));
    expect(
      screen.getByRole('img', { name: /Crop area overlay on first frame \(9:16, 320×568\)/ }),
    ).toBeInTheDocument();

    // No extra frame decoding on preset/width/view-mode changes
    expect(extractSpy).toHaveBeenCalledTimes(1);
    // Preview never mounts an extra <video> tag inside <main>
    expect(document.querySelector('main video')).toBeNull();
  });

  it('shows non-blocking fallback message when first-frame extraction fails', async () => {
    vi.spyOn(cropPreview, 'extractFirstVideoFrame').mockRejectedValue(
      new Error('Unsupported container'),
    );

    setPendingHandoff({
      targetToolId: 'video-crop',
      source: 'smart-drop',
      files: [
        {
          name: 'clip.mkv',
          size: 4,
          type: 'video/x-matroska',
          bytes: new Uint8Array([0, 1, 2, 3]),
        },
      ],
    });

    render(
      <ThemeProvider>
        <MemoryRouter>
          <VideoCropTool />
        </MemoryRouter>
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(
        screen.getByText(/First-frame preview unavailable for this video format in browser/),
      ).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Crop & Export MP4/ })).toBeEnabled();
  });

  it('computes conversion scaling geometry (original, downscale-only maxHeight, custom)', () => {
    const orig = computeVideoConvertGeometry(1920, 1080, {});
    expect(orig.outWidth).toBe(1920);
    expect(orig.outHeight).toBe(1080);
    expect(orig.stretched).toBe(false);
    expect(orig.croppedOutPercent).toBe(0);

    const downscale = computeVideoConvertGeometry(1920, 1080, { maxHeight: 720 });
    expect(downscale.outWidth).toBe(1280);
    expect(downscale.outHeight).toBe(720);
    expect(downscale.stretched).toBe(false);

    const noUpscale = computeVideoConvertGeometry(640, 360, { maxHeight: 720 });
    expect(noUpscale.outWidth).toBe(640);
    expect(noUpscale.outHeight).toBe(360);
    expect(noUpscale.stretched).toBe(false);

    const customW = computeVideoConvertGeometry(1920, 1080, { customWidth: 800 });
    expect(customW.outWidth).toBe(800);
    expect(customW.outHeight).toBe(450);
    expect(customW.stretched).toBe(false);

    const customH = computeVideoConvertGeometry(1920, 1080, { customHeight: 540 });
    expect(customH.outWidth).toBe(960);
    expect(customH.outHeight).toBe(540);
    expect(customH.stretched).toBe(false);

    const stretched = computeVideoConvertGeometry(1920, 1080, {
      customWidth: 800,
      customHeight: 800,
    });
    expect(stretched.outWidth).toBe(800);
    expect(stretched.outHeight).toBe(800);
    expect(stretched.stretched).toBe(true);

    const preserved = computeVideoConvertGeometry(1920, 1080, {
      customWidth: 1280,
      customHeight: 720,
    });
    expect(preserved.outWidth).toBe(1280);
    expect(preserved.outHeight).toBe(720);
    expect(preserved.stretched).toBe(false);
  });

  it('shows first-frame output preview on VideoConvertTool and updates live without re-decoding', async () => {
    const fakeCanvas = document.createElement('canvas');
    fakeCanvas.width = 640;
    fakeCanvas.height = 360;
    const extractSpy = vi
      .spyOn(cropPreview, 'extractFirstVideoFrame')
      .mockResolvedValue({ canvas: fakeCanvas, width: 1920, height: 1080 });

    setPendingHandoff({
      targetToolId: 'video-convert',
      source: 'smart-drop',
      files: [
        {
          name: 'source.mp4',
          size: 4,
          type: 'video/mp4',
          bytes: new Uint8Array([0, 1, 2, 3]),
        },
      ],
    });

    render(
      <ThemeProvider>
        <MemoryRouter>
          <VideoConvertTool />
        </MemoryRouter>
      </ThemeProvider>,
    );

    expect(screen.getByText('Output Preview (First Frame)')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText('Source:')).toBeInTheDocument();
    });
    const statBar = screen.getByTestId('result-stat-bar');
    expect(within(statBar).getAllByText('1920×1080')).toHaveLength(2);
    expect(within(statBar).getByText('MP4')).toBeInTheDocument();
    expect(within(statBar).getByText('Included')).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: /Output preview of first frame \(MP4, 1920×1080\)/ }),
    ).toBeInTheDocument();
    expect(document.querySelector('main video')).toBeNull();

    // 720p downscale
    fireEvent.click(screen.getByRole('radio', { name: '720p' }));
    expect(within(statBar).getByText('1280×720')).toBeInTheDocument();

    // Custom stretched 800x800
    fireEvent.click(screen.getByRole('radio', { name: 'Custom' }));
    fireEvent.change(screen.getByLabelText('Width (px)'), { target: { value: '800' } });
    fireEvent.change(screen.getByLabelText('Height (px)'), { target: { value: '800' } });
    expect(within(statBar).getByText('800×800')).toBeInTheDocument();
    expect(within(statBar).getByText('Stretched')).toBeInTheDocument();

    // Switch container to WebM and mute audio
    fireEvent.click(screen.getByRole('radio', { name: 'WebM' }));
    expect(within(statBar).getByText('WEBM')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: /Remove audio track/i }));
    expect(within(statBar).getByText('Muted')).toBeInTheDocument();

    // Switch container to GIF -> hides Audio stat
    fireEvent.click(screen.getByRole('radio', { name: 'GIF' }));
    expect(within(statBar).getByText('GIF')).toBeInTheDocument();
    expect(within(statBar).queryByText('Audio:')).toBeNull();

    // No extra frame decoding on any setting change
    expect(extractSpy).toHaveBeenCalledTimes(1);
  });
});
