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

  it('allows zooming below 25%, provides padded viewport panning, and renders floating quick bar', () => {
    renderPixelEditor();

    const viewport = screen.getByTestId('pixel-canvas-viewport');
    expect(viewport.className).toContain('p-8');

    // Zoom out repeatedly below 25% all the way down to 5%
    const zoomOutBtn = screen.getByRole('button', { name: 'Zoom out' });
    for (let i = 0; i < 20; i++) {
      fireEvent.click(zoomOutBtn);
    }
    const fitBtn = screen.getByTitle('Fit canvas to viewport (0)');
    expect(fitBtn.textContent).toContain('5%');
    expect(zoomOutBtn).toBeDisabled();

    // Floating always-visible bar has exactly 3 items: Pan, Last drawing tool, and Quick color picker
    const floatingBar = screen.getByTestId('pixel-floating-bar');
    const floatingButtons = within(floatingBar).getAllByRole('button');
    expect(floatingButtons).toHaveLength(3);

    const panBtn = within(floatingBar).getByRole('button', { name: 'Pan tool' });
    const lastDrawBtn = within(floatingBar).getByRole('button', {
      name: /Last drawing tool: Soft Brush/i,
    });
    const quickColorBtn = within(floatingBar).getByRole('button', { name: /Quick color picker/i });

    // Switch to Pencil in LRU strip -> floating bar updates its last drawing tool to Pixel Pencil
    const lruStrip = screen.getByTestId('pixel-lru-tools');
    fireEvent.click(within(lruStrip).getByRole('button', { name: /Pencil/i }));
    expect(
      within(floatingBar).getByRole('button', { name: /Last drawing tool: .*Pencil/i }),
    ).toHaveAttribute('aria-pressed', 'true');

    // Switch to Pan via floating bar, then verify last drawing tool stays Pencil and restores it
    fireEvent.click(panBtn);
    expect(panBtn).toHaveAttribute('aria-pressed', 'true');
    const pencilQuickBtn = within(floatingBar).getByRole('button', {
      name: /Last drawing tool: .*Pencil/i,
    });
    expect(pencilQuickBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(pencilQuickBtn);
    expect(pencilQuickBtn).toHaveAttribute('aria-pressed', 'true');
    expect(lastDrawBtn).toBeTruthy();

    // Dragging on the empty padded viewport pans the canvas even while Pencil is active
    const canvas = screen.getByTestId('pixel-editor-canvas');
    const frame = canvas.parentElement as HTMLElement;
    const makePointerEvt = (type: string, clientX: number, clientY: number) => {
      const evt = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperties(evt, {
        button: { value: 0 },
        pointerId: { value: 1 },
        pointerType: { value: 'touch' },
        clientX: { value: clientX },
        clientY: { value: clientY },
      });
      return evt;
    };
    fireEvent(viewport, makePointerEvt('pointerdown', 100, 100));
    fireEvent(viewport, makePointerEvt('pointermove', 160, 135));
    fireEvent(viewport, makePointerEvt('pointerup', 160, 135));
    expect(frame.style.transform).toBe('translate(60px, 35px)');

    // Quick color picker opens and closes from the floating bar
    expect(quickColorBtn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(quickColorBtn);
    expect(quickColorBtn).toHaveAttribute('aria-expanded', 'true');
    expect(within(floatingBar).getByRole('dialog', { name: /Color picker/i })).toBeInTheDocument();
  });
});
