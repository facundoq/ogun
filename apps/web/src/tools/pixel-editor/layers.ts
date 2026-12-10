import type {
  AnchorPosition,
  BlendMode,
  CanvasBackground,
  HistorySnapshot,
  Layer,
  Rect,
  ResizeInterpolation,
  SelectionMask,
} from './types';

let layerCounter = 0;

export function nextLayerId(): string {
  layerCounter += 1;
  return `layer-${Date.now()}-${layerCounter}`;
}

export function createOffscreenCanvas(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(width));
  c.height = Math.max(1, Math.round(height));
  return c;
}

export function createLayer(
  width: number,
  height: number,
  name: string,
  fill?: string | null,
): Layer {
  const canvas = createOffscreenCanvas(width, height);
  if (fill) {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = fill;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
  }
  return {
    id: nextLayerId(),
    name,
    visible: true,
    locked: false,
    opacity: 100,
    blendMode: 'source-over',
    canvas,
  };
}

export function createInitialLayers(
  width: number,
  height: number,
  bg: CanvasBackground,
  customBg = '#FFFFFF',
): Layer[] {
  const fill =
    bg === 'white'
      ? '#FFFFFF'
      : bg === 'black'
        ? '#000000'
        : bg === 'custom'
          ? customBg
          : null;
  const bgLayer = createLayer(width, height, 'Background', fill);
  const drawLayer = createLayer(width, height, 'Layer 1', null);
  return [bgLayer, drawLayer];
}

export function duplicateLayer(layer: Layer): Layer {
  const canvas = createOffscreenCanvas(layer.canvas.width, layer.canvas.height);
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.drawImage(layer.canvas, 0, 0);
  }
  return {
    id: nextLayerId(),
    name: `${layer.name} Copy`,
    visible: layer.visible,
    locked: false,
    opacity: layer.opacity,
    blendMode: layer.blendMode,
    canvas,
  };
}

/** Composite all visible layers bottom-to-top onto a target canvas */
export function compositeLayers(
  layers: Layer[],
  target: HTMLCanvasElement,
  previewLayerId?: string,
  previewCanvas?: HTMLCanvasElement | null,
): void {
  const ctx = target.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, target.width, target.height);
  for (const layer of layers) {
    if (!layer.visible || layer.opacity <= 0) continue;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity / 100));
    ctx.globalCompositeOperation = layer.blendMode;
    ctx.drawImage(layer.canvas, 0, 0);
    if (previewCanvas && previewLayerId === layer.id) {
      ctx.drawImage(previewCanvas, 0, 0);
    }
    ctx.restore();
  }
}

export function flattenLayersToCanvas(
  layers: Layer[],
  width: number,
  height: number,
  opaqueBackground?: string,
): HTMLCanvasElement {
  const out = createOffscreenCanvas(width, height);
  const ctx = out.getContext('2d');
  if (ctx && opaqueBackground) {
    ctx.fillStyle = opaqueBackground;
    ctx.fillRect(0, 0, width, height);
  }
  for (const layer of layers) {
    if (!layer.visible || layer.opacity <= 0) continue;
    if (!ctx) continue;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity / 100));
    ctx.globalCompositeOperation = layer.blendMode;
    ctx.drawImage(layer.canvas, 0, 0);
    ctx.restore();
  }
  return out;
}

export function captureSnapshot(
  label: string,
  width: number,
  height: number,
  layers: Layer[],
  activeLayerId: string,
  selection: SelectionMask | null,
): HistorySnapshot {
  return {
    label,
    width,
    height,
    activeLayerId,
    layers: layers.map((l) => {
      const ctx = l.canvas.getContext('2d');
      const pixels = ctx
        ? new Uint8ClampedArray(ctx.getImageData(0, 0, l.canvas.width, l.canvas.height).data)
        : new Uint8ClampedArray(width * height * 4);
      return {
        id: l.id,
        name: l.name,
        visible: l.visible,
        locked: l.locked,
        opacity: l.opacity,
        blendMode: l.blendMode,
        pixels,
      };
    }),
    selection: selection ? new Uint8Array(selection.data) : null,
  };
}

export function restoreSnapshot(snap: HistorySnapshot): {
  width: number;
  height: number;
  layers: Layer[];
  activeLayerId: string;
  selection: SelectionMask | null;
} {
  const layers: Layer[] = snap.layers.map((sl) => {
    const canvas = createOffscreenCanvas(snap.width, snap.height);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const imgData = ctx.createImageData(snap.width, snap.height);
      imgData.data.set(sl.pixels);
      ctx.putImageData(imgData, 0, 0);
    }
    return {
      id: sl.id,
      name: sl.name,
      visible: sl.visible,
      locked: sl.locked,
      opacity: sl.opacity,
      blendMode: sl.blendMode,
      canvas,
    };
  });
  return {
    width: snap.width,
    height: snap.height,
    layers,
    activeLayerId: snap.activeLayerId,
    selection: snap.selection
      ? { width: snap.width, height: snap.height, data: new Uint8Array(snap.selection) }
      : null,
  };
}

export function resizeLayerCanvas(
  src: HTMLCanvasElement,
  newWidth: number,
  newHeight: number,
  interpolation: ResizeInterpolation,
): HTMLCanvasElement {
  const out = createOffscreenCanvas(newWidth, newHeight);
  const ctx = out.getContext('2d');
  if (!ctx) return out;
  ctx.imageSmoothingEnabled = interpolation === 'smooth';
  if (interpolation === 'smooth') {
    ctx.imageSmoothingQuality = 'high';
  }
  ctx.drawImage(src, 0, 0, newWidth, newHeight);
  return out;
}

export function computeAnchorOffset(
  oldW: number,
  oldH: number,
  newW: number,
  newH: number,
  anchor: AnchorPosition,
): { dx: number; dy: number } {
  const dx = anchor.endsWith('left')
    ? 0
    : anchor.endsWith('right')
      ? newW - oldW
      : Math.round((newW - oldW) / 2);
  const dy = anchor.startsWith('top')
    ? 0
    : anchor.startsWith('bottom')
      ? newH - oldH
      : Math.round((newH - oldH) / 2);
  return { dx, dy };
}

export function resizeCanvasLayer(
  src: HTMLCanvasElement,
  newWidth: number,
  newHeight: number,
  anchor: AnchorPosition,
): HTMLCanvasElement {
  const out = createOffscreenCanvas(newWidth, newHeight);
  const ctx = out.getContext('2d');
  if (!ctx) return out;
  const { dx, dy } = computeAnchorOffset(src.width, src.height, newWidth, newHeight, anchor);
  ctx.drawImage(src, dx, dy);
  return out;
}

export function cropLayerCanvas(src: HTMLCanvasElement, rect: Rect): HTMLCanvasElement {
  const x = Math.max(0, Math.floor(rect.x));
  const y = Math.max(0, Math.floor(rect.y));
  const w = Math.max(1, Math.min(src.width - x, Math.round(rect.width)));
  const h = Math.max(1, Math.min(src.height - y, Math.round(rect.height)));
  const out = createOffscreenCanvas(w, h);
  const ctx = out.getContext('2d');
  if (ctx) {
    ctx.drawImage(src, x, y, w, h, 0, 0, w, h);
  }
  return out;
}

export function rotateLayerCanvas(src: HTMLCanvasElement, degrees: 90 | 180 | 270): HTMLCanvasElement {
  const swap = degrees === 90 || degrees === 270;
  const out = createOffscreenCanvas(swap ? src.height : src.width, swap ? src.width : src.height);
  const ctx = out.getContext('2d');
  if (!ctx) return out;
  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate((degrees * Math.PI) / 180);
  ctx.drawImage(src, -src.width / 2, -src.height / 2);
  return out;
}

export function flipLayerCanvas(src: HTMLCanvasElement, direction: 'horizontal' | 'vertical'): HTMLCanvasElement {
  const out = createOffscreenCanvas(src.width, src.height);
  const ctx = out.getContext('2d');
  if (!ctx) return out;
  ctx.save();
  if (direction === 'horizontal') {
    ctx.translate(out.width, 0);
    ctx.scale(-1, 1);
  } else {
    ctx.translate(0, out.height);
    ctx.scale(1, -1);
  }
  ctx.drawImage(src, 0, 0);
  ctx.restore();
  return out;
}

export function translateLayerCanvas(src: HTMLCanvasElement, dx: number, dy: number): HTMLCanvasElement {
  const out = createOffscreenCanvas(src.width, src.height);
  const ctx = out.getContext('2d');
  if (ctx) {
    ctx.drawImage(src, Math.round(dx), Math.round(dy));
  }
  return out;
}

export async function canvasToBlobBytes(
  canvas: HTMLCanvasElement,
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp',
  quality = 0.92,
): Promise<Uint8Array> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error(`Failed to encode ${mimeType}`));
      },
      mimeType,
      mimeType === 'image/png' ? undefined : quality,
    );
  });
  return new Uint8Array(await blob.arrayBuffer());
}

export async function loadImageElement(file: File | Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Failed to decode image file.'));
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export interface SerializedProject {
  format: 'ogun-paint-v1';
  width: number;
  height: number;
  activeLayerId: string;
  layers: Array<{
    id: string;
    name: string;
    visible: boolean;
    locked: boolean;
    opacity: number;
    blendMode: BlendMode;
    pngDataUrl: string;
  }>;
}

export function serializeProject(
  width: number,
  height: number,
  layers: Layer[],
  activeLayerId: string,
): string {
  const payload: SerializedProject = {
    format: 'ogun-paint-v1',
    width,
    height,
    activeLayerId,
    layers: layers.map((l) => ({
      id: l.id,
      name: l.name,
      visible: l.visible,
      locked: l.locked,
      opacity: l.opacity,
      blendMode: l.blendMode,
      pngDataUrl: l.canvas.toDataURL('image/png'),
    })),
  };
  return JSON.stringify(payload);
}

export async function deserializeProject(jsonText: string): Promise<{
  width: number;
  height: number;
  layers: Layer[];
  activeLayerId: string;
}> {
  const parsed = JSON.parse(jsonText) as Partial<SerializedProject>;
  if (
    parsed.format !== 'ogun-paint-v1' ||
    typeof parsed.width !== 'number' ||
    typeof parsed.height !== 'number' ||
    !Array.isArray(parsed.layers) ||
    parsed.layers.length === 0
  ) {
    throw new Error('Invalid ogun paint project file.');
  }

  const layers: Layer[] = [];
  for (const item of parsed.layers) {
    const canvas = createOffscreenCanvas(parsed.width, parsed.height);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Failed to decode layer "${item.name}"`));
      el.src = item.pngDataUrl;
    });
    const ctx = canvas.getContext('2d');
    ctx?.drawImage(img, 0, 0);
    layers.push({
      id: item.id || nextLayerId(),
      name: item.name || 'Layer',
      visible: item.visible ?? true,
      locked: item.locked ?? false,
      opacity: typeof item.opacity === 'number' ? item.opacity : 100,
      blendMode: item.blendMode ?? 'source-over',
      canvas,
    });
  }

  const activeLayerId = layers.some((l) => l.id === parsed.activeLayerId)
    ? parsed.activeLayerId!
    : layers[layers.length - 1].id;

  return { width: parsed.width, height: parsed.height, layers, activeLayerId };
}
