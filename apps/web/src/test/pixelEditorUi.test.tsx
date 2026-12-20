import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../components/ui';
import PixelEditorTool from '../tools/pixel-editor';

function createMock2dContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const noop = () => {};
  const ctx = {
    canvas,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    imageSmoothingEnabled: true,
    save: noop,
    restore: noop,
    clearRect: noop,
    fillRect: noop,
    strokeRect: noop,
    drawImage: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    ellipse: noop,
    rect: noop,
    quadraticCurveTo: noop,
    fill: noop,
    stroke: noop,
    setLineDash: noop,
    fillText: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    setTransform: noop,
    getImageData: (_x: number, _y: number, w: number, h: number) => ({
      data: new Uint8ClampedArray(Math.max(1, w * h * 4)),
      width: Math.max(1, w),
      height: Math.max(1, h),
      colorSpace: 'srgb' as PredefinedColorSpace,
    }),
    putImageData: noop,
    createImageData: (w: number, h: number) => ({
      data: new Uint8ClampedArray(Math.max(1, w * h * 4)),
      width: Math.max(1, w),
      height: Math.max(1, h),
      colorSpace: 'srgb' as PredefinedColorSpace,
    }),
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
  };
  return ctx as unknown as CanvasRenderingContext2D;
}

function renderPixelEditor() {
  return render(
    <MemoryRouter initialEntries={['/tools/img-paint']}>
      <ThemeProvider>
        <PixelEditorTool />
      </ThemeProvider>
    </MemoryRouter>,
  );
}

function hasBorderClass(el: HTMLElement): boolean {
  const classes = el.className.split(/\s+/);
  return classes.some((cls) => /^border(?:-[trblxy])?(?:-\d+)?$/.test(cls));
}

describe('Pixel Image Editor & Drawing — Layout & LRU Toolbar', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
      this: HTMLCanvasElement,
      type: string,
    ) {
      if (type === '2d') return createMock2dContext(this);
      return null;
    } as typeof HTMLCanvasElement.prototype.getContext);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('places Undo/Redo, color picker, and LRU tools in a single borderless panel above the drawing pane', () => {
    renderPixelEditor();

    const topPanel = screen.getByTestId('pixel-top-panel');
    const drawingPane = screen.getByTestId('pixel-drawing-pane');
    const canvasStage = screen.getByTestId('pixel-canvas-stage');
    const lruStrip = screen.getByTestId('pixel-lru-tools');
    const bottomPanel = screen.getByTestId('pixel-bottom-panel');

    expect(
      topPanel.compareDocumentPosition(drawingPane) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    expect(within(topPanel).getByRole('button', { name: 'Undo' })).toBeTruthy();
    expect(within(topPanel).getByRole('button', { name: 'Redo' })).toBeTruthy();
    expect(within(topPanel).getByRole('button', { name: /Color picker/i })).toBeTruthy();
    expect(topPanel.contains(lruStrip)).toBe(true);

    // Output controls must live below the image, never in the top panel
    expect(within(topPanel).queryByRole('button', { name: /^Save$/i })).toBeNull();
    expect(within(topPanel).queryByRole('button', { name: /^Export$/i })).toBeNull();
    expect(within(topPanel).queryByRole('button', { name: /Open with tool/i })).toBeNull();

    expect(
      drawingPane.compareDocumentPosition(bottomPanel) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(within(bottomPanel).getByRole('button', { name: /^Save$/i })).toBeTruthy();
    expect(within(bottomPanel).getByRole('button', { name: /^Export$/i })).toBeTruthy();

    const openWithBtn = within(bottomPanel).getByRole('button', { name: /Open with tool/i });
    fireEvent.click(openWithBtn);
    const menu = screen.getByRole('menu', { name: 'Compatible target tools' });
    expect(menu.className).toContain('bottom-full');

    // Interior containers must remain borderless for maximum canvas space
    expect(hasBorderClass(topPanel)).toBe(false);
    expect(hasBorderClass(drawingPane)).toBe(false);
    expect(hasBorderClass(canvasStage)).toBe(false);
    expect(hasBorderClass(bottomPanel)).toBe(false);
  });

  it('promotes a tool selected from All tools to the front of the LRU strip', () => {
    renderPixelEditor();

    const lruStrip = screen.getByTestId('pixel-lru-tools');
    expect(within(lruStrip).queryByRole('button', { name: 'Polygon / Star' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'All tools' }));
    const dialog = screen.getByRole('dialog', { name: 'All drawing and editing tools' });
    fireEvent.click(within(dialog).getByRole('button', { name: /Polygon \/ Star/i }));

    const buttons = within(lruStrip).getAllByRole('button');
    expect(buttons[0].getAttribute('data-tool-id')).toBe('polygon');
    expect(buttons[0].getAttribute('aria-pressed')).toBe('true');
  });
});
