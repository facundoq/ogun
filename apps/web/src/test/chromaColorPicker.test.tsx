import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../components/ui';
import { engines } from '../engines';
import * as imageCodecs from '../engines/imageCodecs';
import {
  clientPointToImagePixel,
  computeSamplerDimensions,
  extractCornerColors,
  extractPixelNeighborhood,
  hexToRgb,
  normalizeHexColor,
  rgbToHex,
  samplePixelFromImageData,
  type SampledImageBuffer,
} from '../tools/ai-bg-remove/chromaColor';
import * as chromaColor from '../tools/ai-bg-remove/chromaColor';
import { ChromaColorPicker } from '../tools/ai-bg-remove/ChromaColorPicker';
import AiBgRemoveTool from '../tools/ai-bg-remove';
import { PixelSamplerStage } from '../tools/ai-bg-remove/PixelSamplerStage';

function createBuffer(
  width: number,
  height: number,
  fill: [number, number, number, number] = [0, 0, 0, 255],
  overrides: Array<{ x: number; y: number; rgba: [number, number, number, number] }> = [],
): SampledImageBuffer {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = fill[0];
    data[i * 4 + 1] = fill[1];
    data[i * 4 + 2] = fill[2];
    data[i * 4 + 3] = fill[3];
  }
  for (const { x, y, rgba } of overrides) {
    const idx = (y * width + x) * 4;
    data[idx] = rgba[0];
    data[idx + 1] = rgba[1];
    data[idx + 2] = rgba[2];
    data[idx + 3] = rgba[3];
  }
  return { width, height, data };
}

function mockImageRect(img: HTMLElement, rect: { left: number; top: number; width: number; height: number }) {
  Object.defineProperty(img, 'getBoundingClientRect', {
    configurable: true,
    value: () => ({
      ...rect,
      right: rect.left + rect.width,
      bottom: rect.top + rect.height,
      x: rect.left,
      y: rect.top,
      toJSON: () => rect,
    }),
  });
}

class TestPointerEvent extends MouseEvent {
  pointerId: number;
  pointerType: string;
  constructor(type: string, init: MouseEventInit & { pointerId?: number; pointerType?: string } = {}) {
    super(type, { bubbles: true, cancelable: true, ...init });
    this.pointerId = init.pointerId ?? 1;
    this.pointerType = init.pointerType ?? 'mouse';
  }
}

describe('chromaColor helpers', () => {
  it('normalizes and converts hex and RGB values accurately', () => {
    expect(normalizeHexColor('0f0')).toBe('#00FF00');
    expect(normalizeHexColor(' #00b140 ')).toBe('#00B140');
    expect(normalizeHexColor('#12345')).toBeNull();
    expect(normalizeHexColor('not-a-color')).toBeNull();

    expect(hexToRgb('#0f0')).toEqual([0, 255, 0]);
    expect(hexToRgb('#112233')).toEqual([0x11, 0x22, 0x33]);
    expect(hexToRgb('xyz')).toBeNull();

    expect(rgbToHex(17, 34, 51)).toBe('#112233');
    expect(rgbToHex(-10, 255.6, 300)).toBe('#00FFFF');
  });

  it('computes bounded sampler dimensions and maps client points to image pixels', () => {
    expect(computeSamplerDimensions(0, 100)).toEqual({ width: 0, height: 0 });
    expect(computeSamplerDimensions(800, 600, 2048)).toEqual({ width: 800, height: 600 });
    expect(computeSamplerDimensions(4096, 2048, 2048)).toEqual({ width: 2048, height: 1024 });

    expect(
      clientPointToImagePixel(50, 50, { left: 0, top: 0, width: 0, height: 100 }, { width: 10, height: 10 }),
    ).toBeNull();
    expect(
      clientPointToImagePixel(15, 25, { left: 10, top: 20, width: 100, height: 50 }, { width: 10, height: 10 }),
    ).toEqual({ x: 0, y: 1 });
    expect(
      clientPointToImagePixel(999, -50, { left: 10, top: 20, width: 100, height: 50 }, { width: 10, height: 10 }),
    ).toEqual({ x: 9, y: 0 });
  });

  it('samples pixels, extracts deduplicated opaque corner colors, and builds loupe neighborhoods', () => {
    const buffer = createBuffer(4, 4, [0, 255, 0, 255], [
      { x: 0, y: 0, rgba: [0xaa, 0xbb, 0xcc, 255] },
      { x: 3, y: 0, rgba: [0xaa, 0xbb, 0xcc, 255] }, // duplicate of top-left
      { x: 0, y: 3, rgba: [0x11, 0x22, 0x33, 0] }, // transparent, skipped
      { x: 3, y: 3, rgba: [0x10, 0x20, 0x30, 255] },
    ]);

    expect(samplePixelFromImageData(buffer, 0, 0)).toEqual({
      x: 0,
      y: 0,
      hex: '#AABBCC',
      rgb: [0xaa, 0xbb, 0xcc],
      alpha: 255,
    });
    expect(samplePixelFromImageData(buffer, 4, 0)).toBeNull();
    expect(samplePixelFromImageData(buffer, 1.5, 0)).toBeNull();

    expect(extractCornerColors(buffer)).toEqual(['#AABBCC', '#102030']);

    const grid = extractPixelNeighborhood(buffer, 0, 0, 1);
    expect(grid).toEqual([
      [null, null, null],
      [null, '#AABBCC', '#00FF00'],
      [null, '#00FF00', '#00FF00'],
    ]);
  });
});

describe('ChromaColorPicker', () => {
  afterEach(() => {
    cleanup();
  });

  it('validates hex input, updates RGB readout, handles presets/corners, and toggles pixel picker', () => {
    const onChange = vi.fn();
    const onTogglePickPixel = vi.fn();

    const { rerender } = render(
      <ChromaColorPicker
        value="#00FF00"
        onChange={onChange}
        canPickFromImage={false}
        pickingPixel={false}
        onTogglePickPixel={onTogglePickPixel}
        cornerColors={['#123456']}
      />,
    );

    expect(screen.getByText('rgb(0, 255, 0)')).toBeInTheDocument();
    const pickBtn = screen.getByRole('button', { name: 'Pick color from image pixel' });
    expect(pickBtn).toBeDisabled();

    const hexInput = screen.getByLabelText('Key background hex') as HTMLInputElement;
    fireEvent.change(hexInput, { target: { value: '#12' } });
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.blur(hexInput);
    expect(hexInput.value).toBe('#00FF00');

    fireEvent.change(hexInput, { target: { value: '0f8' } });
    expect(onChange).toHaveBeenCalledWith('#00FF88');

    fireEvent.click(screen.getByRole('button', { name: 'Preset color Studio Green (#00B140)' }));
    expect(onChange).toHaveBeenCalledWith('#00B140');

    fireEvent.click(screen.getByRole('button', { name: 'Use image corner color #123456' }));
    expect(onChange).toHaveBeenCalledWith('#123456');

    rerender(
      <ChromaColorPicker
        value="#00B140"
        onChange={onChange}
        canPickFromImage
        pickingPixel={false}
        onTogglePickPixel={onTogglePickPixel}
        cornerColors={['#123456']}
      />,
    );

    expect(screen.getByText('rgb(0, 177, 64)')).toBeInTheDocument();
    const enabledPickBtn = screen.getByRole('button', { name: 'Pick color from image pixel' });
    expect(enabledPickBtn).toBeEnabled();
    fireEvent.click(enabledPickBtn);
    expect(onTogglePickPixel).toHaveBeenCalledTimes(1);
  });
});

describe('PixelSamplerStage', () => {
  afterEach(() => {
    cleanup();
  });

  it('shows live loupe readout on hover, commits on pointer drag release once, supports plain click, and cancels on Escape', () => {
    const buffer = createBuffer(4, 4, [0, 255, 0, 255], [
      { x: 1, y: 1, rgba: [0x11, 0x22, 0x33, 255] },
      { x: 3, y: 2, rgba: [0x44, 0x55, 0x66, 255] },
    ]);
    const onPickColor = vi.fn();
    const onCancel = vi.fn();

    render(
      <PixelSamplerStage
        imageUrl="blob:mock-image"
        sourcePixels={buffer}
        currentColor="#00FF00"
        onPickColor={onPickColor}
        onCancel={onCancel}
      />,
    );

    const img = screen.getByLabelText('Click a pixel on the image to pick the chroma key color');
    mockImageRect(img, { left: 0, top: 0, width: 40, height: 40 });

    fireEvent(img, new TestPointerEvent('pointermove', { clientX: 15, clientY: 15 }));
    expect(screen.getByText('#112233')).toBeInTheDocument();
    expect(screen.getByText('rgb(17, 34, 51)')).toBeInTheDocument();
    expect(screen.getByText('(1, 1)')).toBeInTheDocument();
    expect(screen.getByLabelText('Pixel loupe preview').children).toHaveLength(49);

    // Drag and release on (3, 2), followed by click: must only fire once
    fireEvent(
      img,
      new TestPointerEvent('pointerdown', {
        clientX: 15,
        clientY: 15,
        button: 0,
        pointerId: 1,
        pointerType: 'mouse',
      }),
    );
    fireEvent(
      img,
      new TestPointerEvent('pointermove', { clientX: 35, clientY: 25, pointerId: 1 }),
    );
    fireEvent(
      img,
      new TestPointerEvent('pointerup', {
        clientX: 35,
        clientY: 25,
        button: 0,
        pointerId: 1,
        pointerType: 'mouse',
      }),
    );
    fireEvent.click(img, { clientX: 35, clientY: 25 });
    expect(onPickColor).toHaveBeenCalledTimes(1);
    expect(onPickColor).toHaveBeenLastCalledWith('#445566');

    // Plain click commits directly
    fireEvent.click(img, { clientX: 15, clientY: 15 });
    expect(onPickColor).toHaveBeenCalledTimes(2);
    expect(onPickColor).toHaveBeenLastCalledWith('#112233');

    // Escape cancels
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Cancel pixel picker' }));
    expect(onCancel).toHaveBeenCalledTimes(2);
  });
});

describe('AiBgRemoveTool pixel picker integration', () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  afterEach(() => {
    cleanup();
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    vi.restoreAllMocks();
  });

  it('enables pixel picking after upload, samples a pixel, updates key color, and re-runs chroma key removal', async () => {
    const buffer = createBuffer(4, 4, [0x00, 0xb1, 0x40, 255], [
      { x: 1, y: 1, rgba: [0x11, 0x22, 0x33, 255] },
    ]);

    vi.spyOn(imageCodecs, 'normalizeImageInput').mockImplementation(async (bytes) => ({
      bytes,
      mimeType: 'image/png',
    }));
    vi.spyOn(chromaColor, 'decodeImageUrlToPixels').mockResolvedValue(buffer);
    const processSpy = vi.spyOn(engines.img, 'processImage').mockResolvedValue({
      bytes: new Uint8Array([1, 2, 3, 4]),
      mimeType: 'image/png',
      suggestedExt: 'png',
      stats: {},
    });

    URL.createObjectURL = vi.fn().mockReturnValue('blob:mock-preview');
    URL.revokeObjectURL = vi.fn();

    const { container } = render(
      <ThemeProvider>
        <MemoryRouter>
          <AiBgRemoveTool />
        </MemoryRouter>
      </ThemeProvider>,
    );

    const pickButton = screen.getByRole('button', { name: 'Pick color from image pixel' });
    expect(pickButton).toBeDisabled();

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const pngBytes = new Uint8Array([137, 80, 78, 71]);
    const file = new File([pngBytes], 'sample.png', { type: 'image/png' });
    Object.defineProperty(file, 'arrayBuffer', {
      value: async () => pngBytes.buffer.slice(0),
    });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Pick color from image pixel' })).toBeEnabled();
    });
    expect(screen.getByRole('button', { name: 'Use image corner color #00B140' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Pick color from image pixel' }));
    const samplerImg = screen.getByLabelText('Click a pixel on the image to pick the chroma key color');
    mockImageRect(samplerImg, { left: 0, top: 0, width: 40, height: 40 });
    fireEvent.click(samplerImg, { clientX: 15, clientY: 15 });

    await waitFor(() => {
      expect((screen.getByLabelText('Key background hex') as HTMLInputElement).value).toBe('#112233');
    });
    expect(
      screen.queryByLabelText('Click a pixel on the image to pick the chroma key color'),
    ).toBeNull();

    await waitFor(() => {
      expect(processSpy).toHaveBeenCalledWith(
        expect.any(Uint8Array),
        expect.objectContaining({ chromaKeyHex: '#112233' }),
      );
    });
  });
});
