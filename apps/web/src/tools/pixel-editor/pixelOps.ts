import type {
  PixelFilterParams,
  Point,
  Rect,
  SelectionCombineMode,
  SelectionMask,
  SymmetryMode,
} from './types';

export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

export function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

export function hexToRgba(hex: string, alpha = 255): Rgba {
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3) {
    return {
      r: parseInt(clean[0] + clean[0], 16) || 0,
      g: parseInt(clean[1] + clean[1], 16) || 0,
      b: parseInt(clean[2] + clean[2], 16) || 0,
      a: clampByte(alpha),
    };
  }
  const full = clean.padEnd(6, '0');
  return {
    r: parseInt(full.slice(0, 2), 16) || 0,
    g: parseInt(full.slice(2, 4), 16) || 0,
    b: parseInt(full.slice(4, 6), 16) || 0,
    a: clampByte(alpha),
  };
}

export function rgbaToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => clampByte(n).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
  else if (max === gn) h = ((bn - rn) / d + 2) / 6;
  else h = ((rn - gn) / d + 4) / 6;
  return [h * 360, s, l];
}

export function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = (((h % 360) + 360) % 360) / 360;
  if (s <= 0) {
    const v = clampByte(l * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return [
    clampByte(hue2rgb(hn + 1 / 3) * 255),
    clampByte(hue2rgb(hn) * 255),
    clampByte(hue2rgb(hn - 1 / 3) * 255),
  ];
}

/** Generate mirrored / kaleidoscopic points for a coordinate on a canvas */
export function getSymmetryPoints(
  pt: Point,
  width: number,
  height: number,
  mode: SymmetryMode,
): Point[] {
  if (mode === 'none') return [pt];
  const cx = width / 2;
  const cy = height / 2;
  if (mode === 'horizontal') {
    return [pt, { x: width - 1 - pt.x, y: pt.y }];
  }
  if (mode === 'vertical') {
    return [pt, { x: pt.x, y: height - 1 - pt.y }];
  }
  if (mode === 'quad') {
    return [
      pt,
      { x: width - 1 - pt.x, y: pt.y },
      { x: pt.x, y: height - 1 - pt.y },
      { x: width - 1 - pt.x, y: height - 1 - pt.y },
    ];
  }
  const folds = mode === 'radial-6' ? 6 : 8;
  const dx = pt.x - cx;
  const dy = pt.y - cy;
  const out: Point[] = [];
  for (let i = 0; i < folds; i++) {
    const angle = (i * 2 * Math.PI) / folds;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    out.push({ x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos });
  }
  return out;
}

/** Bresenham integer pixel rasterization between two coordinates */
export function bresenhamLine(x0: number, y0: number, x1: number, y1: number): Point[] {
  let ix0 = Math.round(x0);
  let iy0 = Math.round(y0);
  const ix1 = Math.round(x1);
  const iy1 = Math.round(y1);
  const pts: Point[] = [];
  const dx = Math.abs(ix1 - ix0);
  const dy = Math.abs(iy1 - iy0);
  const sx = ix0 < ix1 ? 1 : -1;
  const sy = iy0 < iy1 ? 1 : -1;
  let err = dx - dy;

  for (;;) {
    pts.push({ x: ix0, y: iy0 });
    if (ix0 === ix1 && iy0 === iy1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      ix0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      iy0 += sy;
    }
  }
  return pts;
}

/** Alpha-composite a single pixel onto a buffer (source-over) */
export function blendPixelOver(
  data: Uint8ClampedArray,
  idx: number,
  sr: number,
  sg: number,
  sb: number,
  sa: number, // 0..1
): void {
  if (sa <= 0) return;
  const da = data[idx + 3] / 255;
  const outA = sa + da * (1 - sa);
  if (outA <= 0) {
    data[idx] = 0;
    data[idx + 1] = 0;
    data[idx + 2] = 0;
    data[idx + 3] = 0;
    return;
  }
  data[idx] = clampByte((sr * sa + data[idx] * da * (1 - sa)) / outA);
  data[idx + 1] = clampByte((sg * sa + data[idx + 1] * da * (1 - sa)) / outA);
  data[idx + 2] = clampByte((sb * sa + data[idx + 2] * da * (1 - sa)) / outA);
  data[idx + 3] = clampByte(outA * 255);
}

/** Erase a single pixel by reducing its alpha */
export function erasePixel(data: Uint8ClampedArray, idx: number, strength: number): void {
  if (strength <= 0) return;
  const nextA = data[idx + 3] * (1 - Math.min(1, strength));
  data[idx + 3] = clampByte(nextA);
  if (data[idx + 3] === 0) {
    data[idx] = 0;
    data[idx + 1] = 0;
    data[idx + 2] = 0;
  }
}

/** Stamp a hard pixel-aligned square/circle dab (for crisp Pencil / pixel art) */
export function stampHardPixelDab(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  cx: number,
  cy: number,
  size: number,
  color: Rgba,
  opacity: number,
  erase: boolean,
  mask: Uint8Array | null,
): void {
  const s = Math.max(1, Math.round(size));
  const startX = Math.floor(cx - (s - 1) / 2);
  const startY = Math.floor(cy - (s - 1) / 2);
  const radius = s / 2;
  const centerX = startX + radius - 0.5;
  const centerY = startY + radius - 0.5;
  const alpha = (color.a / 255) * (opacity / 100);

  for (let y = startY; y < startY + s; y++) {
    if (y < 0 || y >= height) continue;
    for (let x = startX; x < startX + s; x++) {
      if (x < 0 || x >= width) continue;
      if (s > 2) {
        const dx = x - centerX;
        const dy = y - centerY;
        if (dx * dx + dy * dy > radius * radius) continue;
      }
      const pIdx = y * width + x;
      if (mask && mask[pIdx] === 0) continue;
      const idx = pIdx * 4;
      if (erase) {
        erasePixel(data, idx, alpha);
      } else {
        blendPixelOver(data, idx, color.r, color.g, color.b, alpha);
      }
    }
  }
}

/** Stamp a smooth anti-aliased radial brush dab (for Brush / soft Eraser) */
export function stampSoftBrushDab(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  cx: number,
  cy: number,
  size: number,
  hardness: number, // 0..100
  color: Rgba,
  opacity: number, // 0..100
  erase: boolean,
  mask: Uint8Array | null,
): void {
  const r = Math.max(0.5, size / 2);
  const minX = Math.max(0, Math.floor(cx - r - 1));
  const maxX = Math.min(width - 1, Math.ceil(cx + r + 1));
  const minY = Math.max(0, Math.floor(cy - r - 1));
  const maxY = Math.min(height - 1, Math.ceil(cy + r + 1));
  const hardRatio = Math.max(0, Math.min(0.98, hardness / 100));
  const innerR = r * hardRatio;
  const baseAlpha = (color.a / 255) * (opacity / 100);

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const dist = Math.hypot(x - cx, y - cy);
      if (dist > r) continue;
      const pIdx = y * width + x;
      if (mask && mask[pIdx] === 0) continue;

      let falloff = 1;
      if (dist > innerR) {
        const t = (dist - innerR) / Math.max(0.001, r - innerR);
        // Smoothstep falloff for soft brush edges
        falloff = 1 - t * t * (3 - 2 * t);
      }
      const a = baseAlpha * falloff;
      const idx = pIdx * 4;
      if (erase) {
        erasePixel(data, idx, a);
      } else {
        blendPixelOver(data, idx, color.r, color.g, color.b, a);
      }
    }
  }
}

/** Stamp a calligraphy/chisel marker dab */
export function stampMarkerDab(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  cx: number,
  cy: number,
  size: number,
  angleDeg: number,
  color: Rgba,
  opacity: number,
  mask: Uint8Array | null,
): void {
  const rx = Math.max(1, size / 2);
  const ry = Math.max(1, size / 6);
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const bound = Math.ceil(rx + 1);
  const minX = Math.max(0, Math.floor(cx - bound));
  const maxX = Math.min(width - 1, Math.ceil(cx + bound));
  const minY = Math.max(0, Math.floor(cy - bound));
  const maxY = Math.min(height - 1, Math.ceil(cy + bound));
  const alpha = (color.a / 255) * (opacity / 100) * 0.45;

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const lx = dx * cos + dy * sin;
      const ly = -dx * sin + dy * cos;
      if (Math.abs(lx) > rx || Math.abs(ly) > ry) continue;
      const pIdx = y * width + x;
      if (mask && mask[pIdx] === 0) continue;
      blendPixelOver(data, pIdx * 4, color.r, color.g, color.b, alpha);
    }
  }
}

/** Stamp an airbrush/spray paint scatter dab */
export function stampSprayDab(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  cx: number,
  cy: number,
  size: number,
  density: number,
  color: Rgba,
  opacity: number,
  mask: Uint8Array | null,
): void {
  const r = Math.max(2, size / 2);
  const dots = Math.max(6, Math.round((r * r * density) / 160));
  const alpha = (color.a / 255) * (opacity / 100);

  for (let i = 0; i < dots; i++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = Math.sqrt(Math.random()) * r;
    const px = Math.round(cx + Math.cos(angle) * dist);
    const py = Math.round(cy + Math.sin(angle) * dist);
    if (px < 0 || px >= width || py < 0 || py >= height) continue;
    const pIdx = py * width + px;
    if (mask && mask[pIdx] === 0) continue;
    const falloff = 1 - (dist / r) * 0.4;
    blendPixelOver(data, pIdx * 4, color.r, color.g, color.b, alpha * falloff);
  }
}

/** Smudge (finger-blend) pixels along a stroke from (fromX, fromY) to (toX, toY) */
export function applySmudgeStep(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  size: number,
  strength: number, // 10..95
  mask: Uint8Array | null,
): void {
  const r = Math.max(2, Math.round(size / 2));
  const factor = Math.max(0.05, Math.min(0.95, strength / 100));
  const srcMinX = Math.max(0, Math.floor(fromX - r));
  const srcMinY = Math.max(0, Math.floor(fromY - r));
  const diam = r * 2 + 1;
  // Snapshot source patch before mutating
  const patch = new Uint8ClampedArray(diam * diam * 4);
  const valid = new Uint8Array(diam * diam);
  for (let dy = -r; dy <= r; dy++) {
    const sy = Math.round(fromY) + dy;
    if (sy < 0 || sy >= height) continue;
    for (let dx = -r; dx <= r; dx++) {
      const sx = Math.round(fromX) + dx;
      if (sx < 0 || sx >= width) continue;
      const pid = (dy + r) * diam + (dx + r);
      valid[pid] = 1;
      const si = (sy * width + sx) * 4;
      patch[pid * 4] = data[si];
      patch[pid * 4 + 1] = data[si + 1];
      patch[pid * 4 + 2] = data[si + 2];
      patch[pid * 4 + 3] = data[si + 3];
    }
  }
  void srcMinX;
  void srcMinY;

  for (let dy = -r; dy <= r; dy++) {
    const ty = Math.round(toY) + dy;
    if (ty < 0 || ty >= height) continue;
    for (let dx = -r; dx <= r; dx++) {
      const tx = Math.round(toX) + dx;
      if (tx < 0 || tx >= width) continue;
      const dist = Math.hypot(dx, dy);
      if (dist > r) continue;
      const pIdx = ty * width + tx;
      if (mask && mask[pIdx] === 0) continue;
      const pid = (dy + r) * diam + (dx + r);
      if (!valid[pid]) continue;
      const w = factor * (1 - (dist / r) * 0.7);
      const di = pIdx * 4;
      const pi = pid * 4;
      data[di] = clampByte(data[di] * (1 - w) + patch[pi] * w);
      data[di + 1] = clampByte(data[di + 1] * (1 - w) + patch[pi + 1] * w);
      data[di + 2] = clampByte(data[di + 2] * (1 - w) + patch[pi + 2] * w);
      data[di + 3] = clampByte(data[di + 3] * (1 - w) + patch[pi + 3] * w);
    }
  }
}

/** Local 3x3 pixel blur brush dab */
export function applyLocalBlurDab(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  cx: number,
  cy: number,
  size: number,
  opacity: number,
  mask: Uint8Array | null,
): void {
  const r = Math.max(2, Math.round(size / 2));
  const minX = Math.max(1, Math.floor(cx - r));
  const maxX = Math.min(width - 2, Math.ceil(cx + r));
  const minY = Math.max(1, Math.floor(cy - r));
  const maxY = Math.min(height - 2, Math.ceil(cy + r));
  const copy = new Uint8ClampedArray(data);
  const strength = Math.max(0.1, Math.min(1, opacity / 100));

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const dist = Math.hypot(x - cx, y - cy);
      if (dist > r) continue;
      const pIdx = y * width + x;
      if (mask && mask[pIdx] === 0) continue;
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let sa = 0;
      for (let ky = -1; ky <= 1; ky++) {
        for (let kx = -1; kx <= 1; kx++) {
          const ni = ((y + ky) * width + (x + kx)) * 4;
          sr += copy[ni];
          sg += copy[ni + 1];
          sb += copy[ni + 2];
          sa += copy[ni + 3];
        }
      }
      const w = strength * (1 - (dist / r) * 0.5);
      const di = pIdx * 4;
      data[di] = clampByte(copy[di] * (1 - w) + (sr / 9) * w);
      data[di + 1] = clampByte(copy[di + 1] * (1 - w) + (sg / 9) * w);
      data[di + 2] = clampByte(copy[di + 2] * (1 - w) + (sb / 9) * w);
      data[di + 3] = clampByte(copy[di + 3] * (1 - w) + (sa / 9) * w);
    }
  }
}

function colorMatches(
  data: Uint8ClampedArray,
  idx: number,
  tr: number,
  tg: number,
  tb: number,
  ta: number,
  tolerance: number,
): boolean {
  return (
    Math.abs(data[idx] - tr) <= tolerance &&
    Math.abs(data[idx + 1] - tg) <= tolerance &&
    Math.abs(data[idx + 2] - tb) <= tolerance &&
    Math.abs(data[idx + 3] - ta) <= tolerance
  );
}

/** Iterative scanline flood fill (contiguous or global) clipped to optional selection mask */
export function floodFillPixels(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  startX: number,
  startY: number,
  fill: Rgba,
  opacity: number,
  tolerance: number,
  contiguous: boolean,
  mask: Uint8Array | null,
): number {
  const sx = Math.floor(startX);
  const sy = Math.floor(startY);
  if (sx < 0 || sx >= width || sy < 0 || sy >= height) return 0;
  const startPIdx = sy * width + sx;
  if (mask && mask[startPIdx] === 0) return 0;

  const sIdx = startPIdx * 4;
  const tr = data[sIdx];
  const tg = data[sIdx + 1];
  const tb = data[sIdx + 2];
  const ta = data[sIdx + 3];
  const alpha = (fill.a / 255) * (opacity / 100);

  if (
    alpha >= 0.999 &&
    tr === fill.r &&
    tg === fill.g &&
    tb === fill.b &&
    ta === fill.a
  ) {
    return 0;
  }

  let filled = 0;
  if (!contiguous) {
    const total = width * height;
    for (let p = 0; p < total; p++) {
      if (mask && mask[p] === 0) continue;
      const idx = p * 4;
      if (colorMatches(data, idx, tr, tg, tb, ta, tolerance)) {
        if (alpha >= 0.999) {
          data[idx] = fill.r;
          data[idx + 1] = fill.g;
          data[idx + 2] = fill.b;
          data[idx + 3] = fill.a;
        } else {
          blendPixelOver(data, idx, fill.r, fill.g, fill.b, alpha);
        }
        filled++;
      }
    }
    return filled;
  }

  const visited = new Uint8Array(width * height);
  const stack: number[] = [sx, sy];

  while (stack.length > 0) {
    const y = stack.pop()!;
    const x = stack.pop()!;
    let lx = x;
    while (lx >= 0) {
      const p = y * width + lx;
      if (visited[p] || (mask && mask[p] === 0)) break;
      if (!colorMatches(data, p * 4, tr, tg, tb, ta, tolerance)) break;
      lx--;
    }
    lx++;

    let spanAbove = false;
    let spanBelow = false;
    for (let cx = lx; cx < width; cx++) {
      const p = y * width + cx;
      if (visited[p] || (mask && mask[p] === 0)) break;
      const idx = p * 4;
      if (!colorMatches(data, idx, tr, tg, tb, ta, tolerance)) break;

      visited[p] = 1;
      if (alpha >= 0.999) {
        data[idx] = fill.r;
        data[idx + 1] = fill.g;
        data[idx + 2] = fill.b;
        data[idx + 3] = fill.a;
      } else {
        blendPixelOver(data, idx, fill.r, fill.g, fill.b, alpha);
      }
      filled++;

      if (y > 0) {
        const upP = (y - 1) * width + cx;
        const upMatch =
          !visited[upP] &&
          (!mask || mask[upP] !== 0) &&
          colorMatches(data, upP * 4, tr, tg, tb, ta, tolerance);
        if (!spanAbove && upMatch) {
          stack.push(cx, y - 1);
          spanAbove = true;
        } else if (spanAbove && !upMatch) {
          spanAbove = false;
        }
      }

      if (y < height - 1) {
        const dnP = (y + 1) * width + cx;
        const dnMatch =
          !visited[dnP] &&
          (!mask || mask[dnP] !== 0) &&
          colorMatches(data, dnP * 4, tr, tg, tb, ta, tolerance);
        if (!spanBelow && dnMatch) {
          stack.push(cx, y + 1);
          spanBelow = true;
        } else if (spanBelow && !dnMatch) {
          spanBelow = false;
        }
      }
    }
  }
  return filled;
}

// ── Selection Mask Builders ──

export function createRectMask(width: number, height: number, rect: Rect): SelectionMask {
  const data = new Uint8Array(width * height);
  const x0 = Math.max(0, Math.floor(Math.min(rect.x, rect.x + rect.width)));
  const x1 = Math.min(width, Math.ceil(Math.max(rect.x, rect.x + rect.width)));
  const y0 = Math.max(0, Math.floor(Math.min(rect.y, rect.y + rect.height)));
  const y1 = Math.min(height, Math.ceil(Math.max(rect.y, rect.y + rect.height)));
  for (let y = y0; y < y1; y++) {
    data.fill(255, y * width + x0, y * width + x1);
  }
  return { width, height, data };
}

export function createEllipseMask(width: number, height: number, rect: Rect): SelectionMask {
  const data = new Uint8Array(width * height);
  const x0 = Math.min(rect.x, rect.x + rect.width);
  const x1 = Math.max(rect.x, rect.x + rect.width);
  const y0 = Math.min(rect.y, rect.y + rect.height);
  const y1 = Math.max(rect.y, rect.y + rect.height);
  const rx = (x1 - x0) / 2;
  const ry = (y1 - y0) / 2;
  if (rx <= 0.5 || ry <= 0.5) return { width, height, data };
  const cx = x0 + rx;
  const cy = y0 + ry;

  const minY = Math.max(0, Math.floor(y0));
  const maxY = Math.min(height - 1, Math.ceil(y1));
  const minX = Math.max(0, Math.floor(x0));
  const maxX = Math.min(width - 1, Math.ceil(x1));
  for (let y = minY; y <= maxY; y++) {
    const ny = (y + 0.5 - cy) / ry;
    const ny2 = ny * ny;
    if (ny2 > 1) continue;
    for (let x = minX; x <= maxX; x++) {
      const nx = (x + 0.5 - cx) / rx;
      if (nx * nx + ny2 <= 1) {
        data[y * width + x] = 255;
      }
    }
  }
  return { width, height, data };
}

/** Scanline even-odd polygon rasterizer for Freehand Lasso selection */
export function createLassoMask(width: number, height: number, points: Point[]): SelectionMask {
  const data = new Uint8Array(width * height);
  if (points.length < 3) return { width, height, data };

  let minY = height;
  let maxY = 0;
  for (const p of points) {
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const yStart = Math.max(0, Math.floor(minY));
  const yEnd = Math.min(height - 1, Math.ceil(maxY));

  const nodes: number[] = [];
  for (let y = yStart; y <= yEnd; y++) {
    nodes.length = 0;
    const py = y + 0.5;
    let j = points.length - 1;
    for (let i = 0; i < points.length; i++) {
      const pi = points[i];
      const pj = points[j];
      if ((pi.y < py && pj.y >= py) || (pj.y < py && pi.y >= py)) {
        nodes.push(pi.x + ((py - pi.y) / (pj.y - pi.y)) * (pj.x - pi.x));
      }
      j = i;
    }
    nodes.sort((a, b) => a - b);
    for (let i = 0; i + 1 < nodes.length; i += 2) {
      const x0 = Math.max(0, Math.ceil(nodes[i]));
      const x1 = Math.min(width, Math.ceil(nodes[i + 1]));
      if (x1 > x0) {
        data.fill(255, y * width + x0, y * width + x1);
      }
    }
  }
  return { width, height, data };
}

/** Magic Wand pixel selection mask (contiguous or global) */
export function createMagicWandMask(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  startX: number,
  startY: number,
  tolerance: number,
  contiguous: boolean,
): SelectionMask {
  const data = new Uint8Array(width * height);
  const sx = Math.floor(startX);
  const sy = Math.floor(startY);
  if (sx < 0 || sx >= width || sy < 0 || sy >= height) return { width, height, data };

  const sIdx = (sy * width + sx) * 4;
  const tr = pixels[sIdx];
  const tg = pixels[sIdx + 1];
  const tb = pixels[sIdx + 2];
  const ta = pixels[sIdx + 3];

  if (!contiguous) {
    for (let p = 0; p < width * height; p++) {
      if (colorMatches(pixels, p * 4, tr, tg, tb, ta, tolerance)) {
        data[p] = 255;
      }
    }
    return { width, height, data };
  }

  const stack: number[] = [sx, sy];
  while (stack.length > 0) {
    const y = stack.pop()!;
    const x = stack.pop()!;
    let lx = x;
    while (lx >= 0) {
      const p = y * width + lx;
      if (data[p] || !colorMatches(pixels, p * 4, tr, tg, tb, ta, tolerance)) break;
      lx--;
    }
    lx++;

    let spanAbove = false;
    let spanBelow = false;
    for (let cx = lx; cx < width; cx++) {
      const p = y * width + cx;
      if (data[p] || !colorMatches(pixels, p * 4, tr, tg, tb, ta, tolerance)) break;
      data[p] = 255;

      if (y > 0) {
        const upP = (y - 1) * width + cx;
        const ok = !data[upP] && colorMatches(pixels, upP * 4, tr, tg, tb, ta, tolerance);
        if (!spanAbove && ok) {
          stack.push(cx, y - 1);
          spanAbove = true;
        } else if (spanAbove && !ok) {
          spanAbove = false;
        }
      }
      if (y < height - 1) {
        const dnP = (y + 1) * width + cx;
        const ok = !data[dnP] && colorMatches(pixels, dnP * 4, tr, tg, tb, ta, tolerance);
        if (!spanBelow && ok) {
          stack.push(cx, y + 1);
          spanBelow = true;
        } else if (spanBelow && !ok) {
          spanBelow = false;
        }
      }
    }
  }
  return { width, height, data };
}

export function combineMasks(
  existing: SelectionMask | null,
  incoming: SelectionMask,
  mode: SelectionCombineMode,
): SelectionMask {
  if (!existing || mode === 'replace' || existing.width !== incoming.width || existing.height !== incoming.height) {
    return incoming;
  }
  const out = new Uint8Array(existing.data.length);
  for (let i = 0; i < out.length; i++) {
    if (mode === 'add') {
      out[i] = existing.data[i] || incoming.data[i] ? 255 : 0;
    } else {
      out[i] = existing.data[i] && !incoming.data[i] ? 255 : 0;
    }
  }
  return { width: existing.width, height: existing.height, data: out };
}

export function invertMask(mask: SelectionMask): SelectionMask {
  const out = new Uint8Array(mask.data.length);
  for (let i = 0; i < out.length; i++) {
    out[i] = mask.data[i] ? 0 : 255;
  }
  return { width: mask.width, height: mask.height, data: out };
}

export function getMaskBounds(mask: SelectionMask | null): Rect | null {
  if (!mask) return null;
  let minX = mask.width;
  let minY = mask.height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < mask.height; y++) {
    const row = y * mask.width;
    for (let x = 0; x < mask.width; x++) {
      if (mask.data[row + x]) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return null;
  return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

export function clearMaskedPixels(data: Uint8ClampedArray, mask: Uint8Array | null): void {
  const total = data.length / 4;
  for (let p = 0; p < total; p++) {
    if (!mask || mask[p]) {
      const i = p * 4;
      data[i] = 0;
      data[i + 1] = 0;
      data[i + 2] = 0;
      data[i + 3] = 0;
    }
  }
}

// ── Pixel Filters & Color Adjustments ──

export function applyPixelFilter(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  params: PixelFilterParams,
  mask: Uint8Array | null,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src);
  const total = width * height;

  switch (params.kind) {
    case 'brightness-contrast': {
      const bOff = (params.brightness / 100) * 255;
      const cVal = (params.contrast / 100) * 255;
      const factor = (259 * (cVal + 255)) / (255 * (259 - cVal));
      for (let p = 0; p < total; p++) {
        if (mask && mask[p] === 0) continue;
        const i = p * 4;
        if (src[i + 3] === 0) continue;
        out[i] = clampByte(factor * (src[i] + bOff - 128) + 128);
        out[i + 1] = clampByte(factor * (src[i + 1] + bOff - 128) + 128);
        out[i + 2] = clampByte(factor * (src[i + 2] + bOff - 128) + 128);
      }
      return out;
    }
    case 'hsl': {
      for (let p = 0; p < total; p++) {
        if (mask && mask[p] === 0) continue;
        const i = p * 4;
        if (src[i + 3] === 0) continue;
        const [h, s, l] = rgbToHsl(src[i], src[i + 1], src[i + 2]);
        const nh = (h + params.hue + 360) % 360;
        const ns = Math.max(0, Math.min(1, s + params.saturation / 100));
        const nl = Math.max(0, Math.min(1, l + params.lightness / 100));
        const [r, g, b] = hslToRgb(nh, ns, nl);
        out[i] = r;
        out[i + 1] = g;
        out[i + 2] = b;
      }
      return out;
    }
    case 'invert': {
      for (let p = 0; p < total; p++) {
        if (mask && mask[p] === 0) continue;
        const i = p * 4;
        if (src[i + 3] === 0) continue;
        out[i] = 255 - src[i];
        out[i + 1] = 255 - src[i + 1];
        out[i + 2] = 255 - src[i + 2];
      }
      return out;
    }
    case 'grayscale': {
      for (let p = 0; p < total; p++) {
        if (mask && mask[p] === 0) continue;
        const i = p * 4;
        const lum = clampByte(0.2126 * src[i] + 0.7152 * src[i + 1] + 0.0722 * src[i + 2]);
        out[i] = lum;
        out[i + 1] = lum;
        out[i + 2] = lum;
      }
      return out;
    }
    case 'sepia': {
      for (let p = 0; p < total; p++) {
        if (mask && mask[p] === 0) continue;
        const i = p * 4;
        const r = src[i];
        const g = src[i + 1];
        const b = src[i + 2];
        out[i] = clampByte(r * 0.393 + g * 0.769 + b * 0.189);
        out[i + 1] = clampByte(r * 0.349 + g * 0.686 + b * 0.168);
        out[i + 2] = clampByte(r * 0.272 + g * 0.534 + b * 0.131);
      }
      return out;
    }
    case 'threshold': {
      for (let p = 0; p < total; p++) {
        if (mask && mask[p] === 0) continue;
        const i = p * 4;
        if (src[i + 3] === 0) continue;
        const lum = 0.2126 * src[i] + 0.7152 * src[i + 1] + 0.0722 * src[i + 2];
        const v = lum >= params.threshold ? 255 : 0;
        out[i] = v;
        out[i + 1] = v;
        out[i + 2] = v;
      }
      return out;
    }
    case 'posterize': {
      const levels = Math.max(2, Math.min(16, Math.round(params.levels)));
      const step = 255 / (levels - 1);
      for (let p = 0; p < total; p++) {
        if (mask && mask[p] === 0) continue;
        const i = p * 4;
        if (src[i + 3] === 0) continue;
        out[i] = clampByte(Math.round(src[i] / step) * step);
        out[i + 1] = clampByte(Math.round(src[i + 1] / step) * step);
        out[i + 2] = clampByte(Math.round(src[i + 2] / step) * step);
      }
      return out;
    }
    case 'pixelate': {
      const bs = Math.max(2, Math.min(64, Math.round(params.blockSize)));
      for (let by = 0; by < height; by += bs) {
        for (let bx = 0; bx < width; bx += bs) {
          let sr = 0;
          let sg = 0;
          let sb = 0;
          let sa = 0;
          let cnt = 0;
          const maxY = Math.min(height, by + bs);
          const maxX = Math.min(width, bx + bs);
          for (let y = by; y < maxY; y++) {
            for (let x = bx; x < maxX; x++) {
              const i = (y * width + x) * 4;
              sr += src[i];
              sg += src[i + 1];
              sb += src[i + 2];
              sa += src[i + 3];
              cnt++;
            }
          }
          if (cnt === 0) continue;
          const ar = clampByte(sr / cnt);
          const ag = clampByte(sg / cnt);
          const ab = clampByte(sb / cnt);
          const aa = clampByte(sa / cnt);
          for (let y = by; y < maxY; y++) {
            for (let x = bx; x < maxX; x++) {
              const p = y * width + x;
              if (mask && mask[p] === 0) continue;
              const i = p * 4;
              out[i] = ar;
              out[i + 1] = ag;
              out[i + 2] = ab;
              out[i + 3] = aa;
            }
          }
        }
      }
      return out;
    }
    case 'blur': {
      const r = Math.max(1, Math.min(20, Math.round(params.radius)));
      const tmp = new Uint8ClampedArray(src.length);
      // Separable horizontal + vertical box blur (2 passes = smooth Gaussian-like blur)
      let passIn = src;
      for (let pass = 0; pass < 2; pass++) {
        // Horizontal
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            let sr = 0;
            let sg = 0;
            let sb = 0;
            let sa = 0;
            let cnt = 0;
            const x0 = Math.max(0, x - r);
            const x1 = Math.min(width - 1, x + r);
            for (let kx = x0; kx <= x1; kx++) {
              const i = (y * width + kx) * 4;
              sr += passIn[i];
              sg += passIn[i + 1];
              sb += passIn[i + 2];
              sa += passIn[i + 3];
              cnt++;
            }
            const oi = (y * width + x) * 4;
            tmp[oi] = sr / cnt;
            tmp[oi + 1] = sg / cnt;
            tmp[oi + 2] = sb / cnt;
            tmp[oi + 3] = sa / cnt;
          }
        }
        // Vertical
        const next = new Uint8ClampedArray(src.length);
        for (let y = 0; y < height; y++) {
          const y0 = Math.max(0, y - r);
          const y1 = Math.min(height - 1, y + r);
          for (let x = 0; x < width; x++) {
            let sr = 0;
            let sg = 0;
            let sb = 0;
            let sa = 0;
            let cnt = 0;
            for (let ky = y0; ky <= y1; ky++) {
              const i = (ky * width + x) * 4;
              sr += tmp[i];
              sg += tmp[i + 1];
              sb += tmp[i + 2];
              sa += tmp[i + 3];
              cnt++;
            }
            const oi = (y * width + x) * 4;
            next[oi] = sr / cnt;
            next[oi + 1] = sg / cnt;
            next[oi + 2] = sb / cnt;
            next[oi + 3] = sa / cnt;
          }
        }
        passIn = next;
      }
      for (let p = 0; p < total; p++) {
        if (mask && mask[p] === 0) continue;
        const i = p * 4;
        out[i] = passIn[i];
        out[i + 1] = passIn[i + 1];
        out[i + 2] = passIn[i + 2];
        out[i + 3] = passIn[i + 3];
      }
      return out;
    }
    case 'sharpen': {
      const k = (params.amount / 100) * 1.5;
      return applyConvolution3x3(src, width, height, [0, -k, 0, -k, 1 + 4 * k, -k, 0, -k, 0], 0, mask);
    }
    case 'emboss': {
      return applyConvolution3x3(src, width, height, [-2, -1, 0, -1, 1, 1, 0, 1, 2], 128, mask);
    }
    case 'edge-detect': {
      return applyConvolution3x3(src, width, height, [-1, -1, -1, -1, 8, -1, -1, -1, -1], 0, mask);
    }
    case 'noise': {
      const amp = (params.amount / 100) * 90;
      for (let p = 0; p < total; p++) {
        if (mask && mask[p] === 0) continue;
        const i = p * 4;
        if (src[i + 3] === 0) continue;
        const delta = (Math.random() - 0.5) * 2 * amp;
        out[i] = clampByte(src[i] + delta);
        out[i + 1] = clampByte(src[i + 1] + delta);
        out[i + 2] = clampByte(src[i + 2] + delta);
      }
      return out;
    }
  }
}

export function applyConvolution3x3(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  kernel: readonly number[],
  bias: number,
  mask: Uint8Array | null,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      if (mask && mask[p] === 0) continue;
      if (src[p * 4 + 3] === 0) continue;
      let sr = bias;
      let sg = bias;
      let sb = bias;
      for (let ky = -1; ky <= 1; ky++) {
        const sy = Math.max(0, Math.min(height - 1, y + ky));
        for (let kx = -1; kx <= 1; kx++) {
          const sx = Math.max(0, Math.min(width - 1, x + kx));
          const w = kernel[(ky + 1) * 3 + (kx + 1)];
          const si = (sy * width + sx) * 4;
          sr += src[si] * w;
          sg += src[si + 1] * w;
          sb += src[si + 2] * w;
        }
      }
      const di = p * 4;
      out[di] = clampByte(sr);
      out[di + 1] = clampByte(sg);
      out[di + 2] = clampByte(sb);
    }
  }
  return out;
}

/** Generate vertices for a regular polygon or star */
export function buildPolygonVertices(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  sides: number,
  star: boolean,
): Point[] {
  const n = Math.max(3, Math.min(12, Math.round(sides)));
  const count = star ? n * 2 : n;
  const pts: Point[] = [];
  for (let i = 0; i < count; i++) {
    const angle = (i * 2 * Math.PI) / count - Math.PI / 2;
    const scale = star && i % 2 === 1 ? 0.45 : 1;
    pts.push({
      x: cx + Math.cos(angle) * rx * scale,
      y: cy + Math.sin(angle) * ry * scale,
    });
  }
  return pts;
}
