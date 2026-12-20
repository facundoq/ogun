import { describe, expect, it } from 'vitest';
import { computeAnchorOffset } from '../tools/pixel-editor/layers';
import {
  DEFAULT_LRU_TOOL_ORDER,
  normalizeLruTools,
  touchLruTool,
} from '../tools/pixel-editor/lruTools';
import {
  applyPixelFilter,
  bresenhamLine,
  buildPolygonVertices,
  clearMaskedPixels,
  combineMasks,
  createEllipseMask,
  createLassoMask,
  createMagicWandMask,
  createRectMask,
  floodFillPixels,
  getMaskBounds,
  getSymmetryPoints,
  hexToRgba,
  hslToRgb,
  invertMask,
  rgbaToHex,
  rgbToHsl,
  stampHardPixelDab,
  stampSoftBrushDab,
} from '../tools/pixel-editor/pixelOps';
import type { PixelFilterParams } from '../tools/pixel-editor/types';

const BASE_FILTER: PixelFilterParams = {
  kind: 'invert',
  brightness: 0,
  contrast: 0,
  hue: 0,
  saturation: 0,
  lightness: 0,
  radius: 1,
  blockSize: 2,
  levels: 4,
  threshold: 128,
  amount: 50,
};

describe('Pixel Image Editor & Drawing — Core Pixel Engine', () => {
  it('converts colors cleanly between HEX, RGBA, and HSL', () => {
    expect(hexToRgba('#2563EB')).toEqual({ r: 37, g: 99, b: 235, a: 255 });
    expect(hexToRgba('#F0A', 128)).toEqual({ r: 255, g: 0, b: 170, a: 128 });
    expect(rgbaToHex(37, 99, 235)).toBe('#2563eb');

    const [h, s, l] = rgbToHsl(234, 88, 12);
    const [r, g, b] = hslToRgb(h, s, l);
    expect(Math.abs(r - 234)).toBeLessThanOrEqual(1);
    expect(Math.abs(g - 88)).toBeLessThanOrEqual(1);
    expect(Math.abs(b - 12)).toBeLessThanOrEqual(1);
  });

  it('rasterizes integer Bresenham lines and computes symmetry mirrors', () => {
    const line = bresenhamLine(0, 0, 3, 3);
    expect(line).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 2, y: 2 },
      { x: 3, y: 3 },
    ]);

    expect(getSymmetryPoints({ x: 10, y: 20 }, 100, 100, 'horizontal')).toEqual([
      { x: 10, y: 20 },
      { x: 89, y: 20 },
    ]);
    expect(getSymmetryPoints({ x: 10, y: 20 }, 100, 100, 'quad')).toHaveLength(4);
    expect(getSymmetryPoints({ x: 60, y: 50 }, 100, 100, 'radial-6')).toHaveLength(6);
    expect(getSymmetryPoints({ x: 60, y: 50 }, 100, 100, 'radial-8')).toHaveLength(8);
  });

  it('stamps hard pixel dabs, soft brush dabs, and erases while respecting selection masks', () => {
    const w = 10;
    const h = 10;
    const buf = new Uint8ClampedArray(w * h * 4);
    const mask = createRectMask(w, h, { x: 0, y: 0, width: 5, height: 10 });

    // Stamp red 3x3 dab centered at (4, 5) — x=5 must stay untouched because mask covers x < 5
    stampHardPixelDab(buf, w, h, 4, 5, 3, { r: 255, g: 0, b: 0, a: 255 }, 100, false, mask.data);
    expect(buf[(5 * w + 4) * 4]).toBe(255);
    expect(buf[(5 * w + 4) * 4 + 3]).toBe(255);
    expect(buf[(5 * w + 5) * 4 + 3]).toBe(0);

    // Erase the center pixel
    stampHardPixelDab(buf, w, h, 4, 5, 1, { r: 0, g: 0, b: 0, a: 255 }, 100, true, mask.data);
    expect(buf[(5 * w + 4) * 4 + 3]).toBe(0);

    // Soft brush stamps center at full opacity and softer edges
    const buf2 = new Uint8ClampedArray(w * h * 4);
    stampSoftBrushDab(buf2, w, h, 5, 5, 6, 30, { r: 0, g: 128, b: 255, a: 255 }, 100, false, null);
    expect(buf2[(5 * w + 5) * 4 + 3]).toBe(255);
    expect(buf2[(5 * w + 7) * 4 + 3]).toBeGreaterThan(0);
    expect(buf2[(5 * w + 7) * 4 + 3]).toBeLessThan(255);
  });

  it('performs contiguous and global scanline flood fill with barrier awareness', () => {
    const w = 8;
    const h = 8;
    const buf = new Uint8ClampedArray(w * h * 4);
    // Fill entire buffer white
    for (let i = 0; i < buf.length; i += 4) {
      buf[i] = 255;
      buf[i + 1] = 255;
      buf[i + 2] = 255;
      buf[i + 3] = 255;
    }
    // Vertical black divider at x = 4
    for (let y = 0; y < h; y++) {
      const i = (y * w + 4) * 4;
      buf[i] = 0;
      buf[i + 1] = 0;
      buf[i + 2] = 0;
    }

    // Contiguous fill on left side (x=1, y=1) should fill only x < 4 (4 * 8 = 32 pixels)
    const filledLeft = floodFillPixels(
      buf,
      w,
      h,
      1,
      1,
      { r: 10, g: 20, b: 200, a: 255 },
      100,
      10,
      true,
      null,
    );
    expect(filledLeft).toBe(32);
    expect(buf[(2 * w + 2) * 4 + 2]).toBe(200);
    expect(buf[(2 * w + 6) * 4]).toBe(255); // Right side untouched

    // Non-contiguous fill on right side fills all remaining white pixels (3 * 8 = 24)
    const filledGlobal = floodFillPixels(
      buf,
      w,
      h,
      6,
      2,
      { r: 0, g: 200, b: 0, a: 255 },
      100,
      10,
      false,
      null,
    );
    expect(filledGlobal).toBe(24);
    expect(buf[(7 * w + 7) * 4 + 1]).toBe(200);
  });

  it('builds and combines rect, ellipse, lasso, and magic wand selections', () => {
    const r1 = createRectMask(10, 10, { x: 1, y: 1, width: 4, height: 4 });
    expect(getMaskBounds(r1)).toEqual({ x: 1, y: 1, width: 4, height: 4 });

    const r2 = createRectMask(10, 10, { x: 3, y: 3, width: 4, height: 4 });
    const added = combineMasks(r1, r2, 'add');
    expect(getMaskBounds(added)).toEqual({ x: 1, y: 1, width: 6, height: 6 });

    const sub = combineMasks(r1, r2, 'subtract');
    expect(sub.data[3 * 10 + 3]).toBe(0);
    expect(sub.data[1 * 10 + 1]).toBe(255);

    const inv = invertMask(r1);
    expect(inv.data[0]).toBe(255);
    expect(inv.data[2 * 10 + 2]).toBe(0);

    const ell = createEllipseMask(20, 20, { x: 2, y: 2, width: 16, height: 16 });
    expect(ell.data[10 * 20 + 10]).toBe(255);
    expect(ell.data[2 * 20 + 2]).toBe(0);

    const lasso = createLassoMask(10, 10, [
      { x: 1, y: 1 },
      { x: 8, y: 1 },
      { x: 5, y: 8 },
    ]);
    expect(lasso.data[3 * 10 + 5]).toBe(255);
    expect(lasso.data[8 * 10 + 1]).toBe(0);

    // Magic wand selects contiguous uniform color region
    const img = new Uint8ClampedArray(6 * 6 * 4);
    for (let y = 0; y < 6; y++) {
      for (let x = 0; x < 6; x++) {
        const i = (y * 6 + x) * 4;
        img[i] = x < 3 ? 200 : 20;
        img[i + 3] = 255;
      }
    }
    const wand = createMagicWandMask(img, 6, 6, 1, 1, 5, true);
    expect(getMaskBounds(wand)).toEqual({ x: 0, y: 0, width: 3, height: 6 });

    clearMaskedPixels(img, wand.data);
    expect(img[0 + 3]).toBe(0);
    expect(img[(0 * 6 + 4) * 4 + 3]).toBe(255);
  });

  it('applies pixel filters accurately and respects selection clipping', () => {
    const w = 4;
    const h = 4;
    const src = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < src.length; i += 4) {
      src[i] = 200;
      src[i + 1] = 100;
      src[i + 2] = 50;
      src[i + 3] = 255;
    }

    const halfMask = createRectMask(w, h, { x: 0, y: 0, width: 2, height: 4 }).data;
    const inverted = applyPixelFilter(src, w, h, { ...BASE_FILTER, kind: 'invert' }, halfMask);
    expect(inverted[0]).toBe(55);
    expect(inverted[1]).toBe(155);
    expect(inverted[2]).toBe(205);
    // Outside mask stays unchanged
    expect(inverted[2 * 4]).toBe(200);

    const gray = applyPixelFilter(src, w, h, { ...BASE_FILTER, kind: 'grayscale' }, null);
    expect(gray[0]).toBe(gray[1]);
    expect(gray[1]).toBe(gray[2]);

    const thresh = applyPixelFilter(
      src,
      w,
      h,
      { ...BASE_FILTER, kind: 'threshold', threshold: 200 },
      null,
    );
    expect(thresh[0]).toBe(0);

    const blurred = applyPixelFilter(src, w, h, { ...BASE_FILTER, kind: 'blur', radius: 1 }, null);
    expect(blurred[0]).toBe(200);
  });

  it('builds polygon/star vertices and computes canvas anchor offsets', () => {
    expect(buildPolygonVertices(50, 50, 20, 20, 5, false)).toHaveLength(5);
    expect(buildPolygonVertices(50, 50, 20, 20, 5, true)).toHaveLength(10);

    expect(computeAnchorOffset(100, 100, 200, 200, 'top-left')).toEqual({ dx: 0, dy: 0 });
    expect(computeAnchorOffset(100, 100, 200, 200, 'center')).toEqual({ dx: 50, dy: 50 });
    expect(computeAnchorOffset(100, 100, 200, 200, 'bottom-right')).toEqual({ dx: 100, dy: 100 });
  });

  it('orders and normalizes LRU tool history without duplicates', () => {
    const allIds = DEFAULT_LRU_TOOL_ORDER;

    const touched = touchLruTool(['brush', 'pencil', 'eraser', 'bucket'], 'eraser');
    expect(touched).toEqual(['eraser', 'brush', 'pencil', 'bucket']);

    const added = touchLruTool(['brush', 'pencil'], 'polygon');
    expect(added).toEqual(['polygon', 'brush', 'pencil']);

    const normalized = normalizeLruTools(
      ['spray', 'unknown-tool', 'spray', 'line'],
      allIds,
    );
    expect(normalized[0]).toBe('spray');
    expect(normalized[1]).toBe('line');
    expect(normalized).not.toContain('unknown-tool');
    expect(normalized).toHaveLength(allIds.length);
    expect(new Set(normalized).size).toBe(allIds.length);
  });
});
