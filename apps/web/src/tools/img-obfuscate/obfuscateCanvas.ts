export type RedactionStyle = 'blur' | 'pixelate' | 'solid';

export interface RedactionRegion {
  id: string;
  /** Normalized coordinates in [0, 1] relative to image width/height */
  x: number;
  y: number;
  w: number;
  h: number;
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

export function normalizeRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): { x: number; y: number; w: number; h: number } {
  const cx1 = Math.max(0, Math.min(1, x1));
  const cy1 = Math.max(0, Math.min(1, y1));
  const cx2 = Math.max(0, Math.min(1, x2));
  const cy2 = Math.max(0, Math.min(1, y2));
  return {
    x: Math.min(cx1, cx2),
    y: Math.min(cy1, cy2),
    w: Math.abs(cx2 - cx1),
    h: Math.abs(cy2 - cy1),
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
