export type RedactionStyle = 'blur' | 'pixelate' | 'solid';

export type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export interface NormalizedRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RedactionRegion extends NormalizedRect {
  id: string;
  style: RedactionStyle;
  strength: number;
}

export interface WatermarkSettings {
  enabled: boolean;
  text: string;
  mode: 'tiled' | 'center';
  opacity: number; // 0.05..0.8
  fontSize: number; // relative to 1000px base width
  angleDeg: number; // -60..60
  spacing: number; // 1.0..3.5 multiplier
  color: string;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function normalizeRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): NormalizedRect {
  const cx1 = clamp01(x1);
  const cy1 = clamp01(y1);
  const cx2 = clamp01(x2);
  const cy2 = clamp01(y2);
  return {
    x: Math.min(cx1, cx2),
    y: Math.min(cy1, cy2),
    w: Math.abs(cx2 - cx1),
    h: Math.abs(cy2 - cy1),
  };
}

export function getRegionHandles(rect: NormalizedRect): Record<ResizeHandle, { x: number; y: number }> {
  const midX = rect.x + rect.w / 2;
  const midY = rect.y + rect.h / 2;
  const right = rect.x + rect.w;
  const bottom = rect.y + rect.h;
  return {
    nw: { x: rect.x, y: rect.y },
    n: { x: midX, y: rect.y },
    ne: { x: right, y: rect.y },
    e: { x: right, y: midY },
    se: { x: right, y: bottom },
    s: { x: midX, y: bottom },
    sw: { x: rect.x, y: bottom },
    w: { x: rect.x, y: midY },
  };
}

export type RegionHit =
  | { mode: 'resize'; regionId: string; handle: ResizeHandle }
  | { mode: 'move'; regionId: string }
  | { mode: 'create' };

const HANDLE_ORDER: readonly ResizeHandle[] = ['nw', 'ne', 'se', 'sw', 'n', 'e', 's', 'w'];

export function hitTestRegion(
  pt: { x: number; y: number },
  regions: RedactionRegion[],
  selectedId: string | null,
  handleRadius = 0.025,
): RegionHit {
  // Check handles first: selected region gets priority, then topmost-to-bottommost
  const orderedForHandles = [...regions].reverse();
  if (selectedId) {
    const selIdx = orderedForHandles.findIndex((r) => r.id === selectedId);
    if (selIdx > 0) {
      const [sel] = orderedForHandles.splice(selIdx, 1);
      orderedForHandles.unshift(sel);
    }
  }

  for (const r of orderedForHandles) {
    const handles = getRegionHandles(r);
    for (const handle of HANDLE_ORDER) {
      const h = handles[handle];
      if (Math.hypot(pt.x - h.x, pt.y - h.y) <= handleRadius) {
        return { mode: 'resize', regionId: r.id, handle };
      }
    }
  }

  // Then check bounding boxes from topmost to bottommost
  for (let i = regions.length - 1; i >= 0; i--) {
    const r = regions[i];
    if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) {
      return { mode: 'move', regionId: r.id };
    }
  }

  return { mode: 'create' };
}

export function moveRect(rect: NormalizedRect, dx: number, dy: number): NormalizedRect {
  return {
    x: Math.max(0, Math.min(Math.max(0, 1 - rect.w), rect.x + dx)),
    y: Math.max(0, Math.min(Math.max(0, 1 - rect.h), rect.y + dy)),
    w: rect.w,
    h: rect.h,
  };
}

export function resizeRect(
  rect: NormalizedRect,
  handle: ResizeHandle,
  dx: number,
  dy: number,
  minSize = 0.01,
): NormalizedRect {
  let left = rect.x;
  let top = rect.y;
  let right = rect.x + rect.w;
  let bottom = rect.y + rect.h;

  if (handle.includes('w')) {
    left = Math.min(clamp01(rect.x + dx), right - minSize);
  }
  if (handle.includes('e')) {
    right = Math.max(clamp01(rect.x + rect.w + dx), left + minSize);
  }
  if (handle.includes('n')) {
    top = Math.min(clamp01(rect.y + dy), bottom - minSize);
  }
  if (handle.includes('s')) {
    bottom = Math.max(clamp01(rect.y + rect.h + dy), top + minSize);
  }

  return {
    x: left,
    y: top,
    w: right - left,
    h: bottom - top,
  };
}

function applyPixelateRegion(
  ctx: CanvasRenderingContext2D,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  blockSize: number,
): void {
  if (rw <= 0 || rh <= 0) return;
  const imgData = ctx.getImageData(rx, ry, rw, rh);
  const data = imgData.data;
  const step = Math.max(2, Math.round(blockSize));

  for (let by = 0; by < rh; by += step) {
    const bh = Math.min(step, rh - by);
    for (let bx = 0; bx < rw; bx += step) {
      const bw = Math.min(step, rw - bx);
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let aSum = 0;
      const count = bw * bh;

      for (let y = by; y < by + bh; y++) {
        for (let x = bx; x < bx + bw; x++) {
          const idx = (y * rw + x) * 4;
          rSum += data[idx];
          gSum += data[idx + 1];
          bSum += data[idx + 2];
          aSum += data[idx + 3];
        }
      }
      const rAvg = Math.round(rSum / count);
      const gAvg = Math.round(gSum / count);
      const bAvg = Math.round(bSum / count);
      const aAvg = Math.round(aSum / count);

      for (let y = by; y < by + bh; y++) {
        for (let x = bx; x < bx + bw; x++) {
          const idx = (y * rw + x) * 4;
          data[idx] = rAvg;
          data[idx + 1] = gAvg;
          data[idx + 2] = bAvg;
          data[idx + 3] = aAvg;
        }
      }
    }
  }
  ctx.putImageData(imgData, rx, ry);
}

function applyBlurRegion(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  imgW: number,
  imgH: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  radiusPx: number,
): void {
  if (rw <= 0 || rh <= 0) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(rx, ry, rw, rh);
  ctx.clip();

  if (typeof ctx.filter === 'string') {
    // Draw blurred source clipped to the exact region; double-pass eliminates edge bleed
    ctx.filter = `blur(${Math.max(2, radiusPx)}px)`;
    ctx.drawImage(source, 0, 0, imgW, imgH);
    ctx.drawImage(source, 0, 0, imgW, imgH);
    ctx.filter = 'none';
  } else {
    // Fallback for browsers without CanvasRenderingContext2D.filter
    applyPixelateRegion(ctx, rx, ry, rw, rh, Math.max(8, radiusPx));
  }
  ctx.restore();
}

export function drawSecurityWatermark(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  wm: WatermarkSettings,
): void {
  const text = wm.text.trim();
  if (!wm.enabled || !text) return;

  const scale = Math.max(width, height) / 1000;
  const pxSize = Math.max(12, Math.round(wm.fontSize * scale));

  ctx.save();
  ctx.globalAlpha = Math.max(0.04, Math.min(0.9, wm.opacity));
  ctx.fillStyle = wm.color || '#DC2626';
  ctx.font = `700 ${pxSize}px Inter, system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const rad = (wm.angleDeg * Math.PI) / 180;

  if (wm.mode === 'center') {
    ctx.translate(width / 2, height / 2);
    ctx.rotate(rad);
    ctx.fillText(text, 0, 0);
    ctx.restore();
    return;
  }

  // Tiled diagonal grid covering the full rotated bounding box
  const measured = ctx.measureText(text);
  const textW = Math.max(pxSize * 4, measured.width);
  const stepX = Math.max(textW + pxSize * 2.2, textW * (0.9 + wm.spacing * 0.45));
  const stepY = Math.max(pxSize * 2.4, pxSize * (1.8 + wm.spacing * 1.15));
  const diag = Math.hypot(width, height);

  ctx.translate(width / 2, height / 2);
  ctx.rotate(rad);

  let rowIdx = 0;
  for (let y = -diag * 0.65; y <= diag * 0.65; y += stepY) {
    const xOffset = rowIdx % 2 === 0 ? 0 : stepX * 0.5;
    for (let x = -diag * 0.65 - xOffset; x <= diag * 0.65; x += stepX) {
      ctx.fillText(text, x, y);
    }
    rowIdx++;
  }

  ctx.restore();
}

/**
 * Renders the source image, applies all redaction regions (blur / pixelate / solid),
 * and overlays the security watermark onto the target canvas context.
 */
export function renderObfuscatedCanvas(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  width: number,
  height: number,
  regions: RedactionRegion[],
  watermark: WatermarkSettings,
): void {
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);

  const scale = Math.max(width, height) / 1000;

  for (const region of regions) {
    const rx = Math.max(0, Math.floor(region.x * width));
    const ry = Math.max(0, Math.floor(region.y * height));
    const rw = Math.min(width - rx, Math.max(1, Math.ceil(region.w * width)));
    const rh = Math.min(height - ry, Math.max(1, Math.ceil(region.h * height)));

    if (region.style === 'solid') {
      ctx.fillStyle = '#09090B';
      ctx.fillRect(rx, ry, rw, rh);
    } else if (region.style === 'pixelate') {
      applyPixelateRegion(ctx, rx, ry, rw, rh, Math.max(4, region.strength * scale));
    } else {
      applyBlurRegion(ctx, source, width, height, rx, ry, rw, rh, Math.max(4, region.strength * scale));
    }
  }

  drawSecurityWatermark(ctx, width, height, watermark);
}
