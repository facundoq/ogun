import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../components/ui';
import ImgObfuscateTool from '../tools/img-obfuscate';
import {
  getRegionHandles,
  hitTestRegion,
  moveRect,
  normalizeRect,
  resizeRect,
  type RedactionRegion,
} from '../tools/img-obfuscate/obfuscateCanvas';

const TINY_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x02, 0x00, 0x00, 0x00, 0x02, 0x08, 0x02, 0x00, 0x00, 0x00, 0xfd, 0xd4, 0x9a,
  0x73, 0x00, 0x00, 0x00, 0x0b, 0x49, 0x44, 0x41, 0x54, 0x08, 0xd7, 0x63, 0x60, 0x00, 0x02, 0x00,
  0x00, 0x05, 0x00, 0x01, 0xe2, 0x26, 0x05, 0x9b, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44,
  0xae, 0x42, 0x60, 0x82,
]);

describe('ID & Image Obfuscator', () => {
  const originalCreateObjectUrl = URL.createObjectURL;
  const originalRevokeObjectUrl = URL.revokeObjectURL;

  afterEach(() => {
    cleanup();
    URL.createObjectURL = originalCreateObjectUrl;
    URL.revokeObjectURL = originalRevokeObjectUrl;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('normalizes and clamps drag rectangles cleanly across any drag direction', () => {
    expect(normalizeRect(0.8, 0.7, 0.2, 0.3)).toEqual({
      x: 0.2,
      y: 0.3,
      w: expect.closeTo(0.6, 6),
      h: expect.closeTo(0.4, 6),
    });
    expect(normalizeRect(-0.5, 1.5, 0.5, 0.5)).toEqual({
      x: 0,
      y: 0.5,
      w: 0.5,
      h: 0.5,
    });
  });

  it('supports hit-testing, moving, and resizing obfuscation rectangles with clamping', () => {
    const regions: RedactionRegion[] = [
      { id: 'r1', x: 0.2, y: 0.2, w: 0.3, h: 0.2, style: 'pixelate', strength: 16 },
      { id: 'r2', x: 0.4, y: 0.3, w: 0.3, h: 0.3, style: 'blur', strength: 18 },
    ];

    // Interior hit selects topmost region for move
    expect(hitTestRegion({ x: 0.55, y: 0.45 }, regions, null)).toEqual({
      mode: 'move',
      regionId: 'r2',
    });
    // Empty space creates a new rectangle
    expect(hitTestRegion({ x: 0.05, y: 0.05 }, regions, null)).toEqual({ mode: 'create' });

    // Corner and edge handles hit for resize (and selected region takes priority)
    const r1Handles = getRegionHandles(regions[0]);
    expect(hitTestRegion(r1Handles.se, regions, 'r1')).toEqual({
      mode: 'resize',
      regionId: 'r1',
      handle: 'se',
    });
    expect(hitTestRegion(r1Handles.n, regions, 'r1')).toEqual({
      mode: 'resize',
      regionId: 'r1',
      handle: 'n',
    });

    // Moving clamps inside [0, 1] without changing width/height
    expect(moveRect(regions[0], 0.9, 0.9)).toEqual({
      x: expect.closeTo(0.7, 6),
      y: expect.closeTo(0.8, 6),
      w: 0.3,
      h: 0.2,
    });

    // Resizing via corner and edge handles updates edges and enforces minSize
    expect(resizeRect({ x: 0.2, y: 0.2, w: 0.3, h: 0.2 }, 'se', 0.1, 0.15)).toEqual({
      x: 0.2,
      y: 0.2,
      w: expect.closeTo(0.4, 6),
      h: expect.closeTo(0.35, 6),
    });
    expect(resizeRect({ x: 0.2, y: 0.2, w: 0.3, h: 0.2 }, 'nw', -0.05, -0.1)).toEqual({
      x: expect.closeTo(0.15, 6),
      y: expect.closeTo(0.1, 6),
      w: expect.closeTo(0.35, 6),
      h: expect.closeTo(0.3, 6),
    });
    expect(resizeRect({ x: 0.2, y: 0.2, w: 0.3, h: 0.2 }, 'w', 0.4, 0, 0.05)).toEqual({
      x: expect.closeTo(0.45, 6),
      y: 0.2,
      w: expect.closeTo(0.05, 6),
      h: 0.2,
    });
  });

  it('defaults obfuscation to pixelate and renders Watermark -> Preview -> Obfuscation in order', async () => {
    const createObjectUrlMock = vi.fn(() => 'blob:mock-id-image');
    const revokeObjectUrlMock = vi.fn();
    URL.createObjectURL = createObjectUrlMock;
    URL.revokeObjectURL = revokeObjectUrlMock;

    class MockImage {
      width = 400;
      height = 300;
      naturalWidth = 400;
      naturalHeight = 300;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal('Image', MockImage);

    const { container } = render(
      <ThemeProvider>
        <MemoryRouter>
          <ImgObfuscateTool />
        </MemoryRouter>
      </ThemeProvider>,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'ID & Image Obfuscator' })).toBeInTheDocument();

    // Default obfuscation style is Pixelate
    const pixelateRadio = screen.getByRole('radio', { name: 'Pixelate' });
    const blurRadio = screen.getByRole('radio', { name: 'Blur' });
    const blackBarRadio = screen.getByRole('radio', { name: 'Black Bar' });
    expect(pixelateRadio).toHaveAttribute('aria-checked', 'true');
    expect(blurRadio).toHaveAttribute('aria-checked', 'false');
    expect(blackBarRadio).toHaveAttribute('aria-checked', 'false');

    // Output canvas should NOT appear before an image is uploaded
    expect(screen.queryByRole('img', { name: 'Interactive ID obfuscation canvas' })).not.toBeInTheDocument();

    // Watermark presets update the custom watermark text input
    fireEvent.click(screen.getByRole('button', { name: 'Bank / KYC' }));
    const wmInput = screen.getByRole('textbox', {
      name: 'Custom watermark text',
    }) as HTMLInputElement;
    expect(wmInput.value).toMatch(/^FOR BANK VERIFICATION ONLY/);

    // Upload image and verify interactive preview loads between Watermark and Obfuscation options
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const pngFile = new File([TINY_PNG], 'id-card.png', { type: 'image/png' });
    if (typeof pngFile.arrayBuffer !== 'function') {
      Object.defineProperty(pngFile, 'arrayBuffer', {
        value: async () => TINY_PNG.slice().buffer,
      });
    }
    fireEvent.change(fileInput, { target: { files: [pngFile] } });

    const canvas = await screen.findByRole('img', { name: 'Interactive ID obfuscation canvas' });
    expect(createObjectUrlMock).toHaveBeenCalled();

    const watermarkHeading = screen.getByText('Security Watermark');
    const obfuscationHeading = screen.getByText('Obfuscation & Redaction Options');

    expect(
      Boolean(watermarkHeading.compareDocumentPosition(canvas) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    expect(
      Boolean(canvas.compareDocumentPosition(obfuscationHeading) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);

    // Draw a region on the canvas and verify "Redacted Areas (1)" precedes "Redaction Style"
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 400,
      height: 300,
      right: 400,
      bottom: 300,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    class TestPointerEvent extends MouseEvent {
      pointerId: number;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, { bubbles: true, cancelable: true, ...init });
        this.pointerId = init.pointerId ?? 1;
      }
    }
    fireEvent(
      canvas,
      new TestPointerEvent('pointerdown', { pointerId: 1, clientX: 40, clientY: 30 }),
    );
    fireEvent(
      canvas,
      new TestPointerEvent('pointermove', { pointerId: 1, clientX: 200, clientY: 150 }),
    );
    fireEvent(
      canvas,
      new TestPointerEvent('pointerup', { pointerId: 1, clientX: 200, clientY: 150 }),
    );

    const redactedAreasHeading = screen.getByText('Redacted Areas (1)');
    expect(
      Boolean(
        redactedAreasHeading.compareDocumentPosition(pixelateRadio) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);
    expect(revokeObjectUrlMock).toBeDefined();
  });
});
