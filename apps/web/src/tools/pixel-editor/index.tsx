import {
  ArrowLeftRight,
  Blend,
  Brush,
  ChevronDown,
  Circle,
  ClipboardPaste,
  Copy,
  Crop,
  Download,
  Droplet,
  Eraser,
  FilePlus2,
  FlipHorizontal,
  FlipVertical,
  FolderOpen,
  Grid3x3,
  Hand,
  Hexagon,
  Highlighter,
  Lasso,
  Layers as LayersIcon,
  LayoutGrid,
  Maximize,
  Maximize2,
  Minimize,
  Minus,
  Move,
  PaintBucket,
  Pencil,
  Pipette,
  Redo2,
  RotateCw,
  Save,
  Scissors,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  SprayCan,
  Square,
  SquareDashed,
  Trash2,
  Type,
  Undo2,
  Wand2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { ParseKeys } from 'i18next';
import { useTranslation } from 'react-i18next';
import { ErrorBanner, OpenWithToolMenu, ToolShell, useTheme } from '../../components/ui';
import { saveFile, shareFile, useToolHandoff } from '../../platform';
import { useIsToolActive } from '../../platform/toolChain';
import { getToolById } from '../../registry/tools';
import { useWorkflowStepOutput } from '../../workflows';
import { CanvasModals, type ActiveModal } from './CanvasModals';
import { ColorPickerPopover } from './ColorPickerPopover';
import { FiltersDialog } from './FiltersDialog';
import { LayersPanel } from './LayersPanel';
import {
  LRU_VISIBLE_COUNT,
  loadLruTools,
  saveLruTools,
  touchLruTool,
} from './lruTools';
import {
  canvasToBlobBytes,
  captureSnapshot,
  compositeLayers,
  createInitialLayers,
  createLayer,
  createOffscreenCanvas,
  cropLayerCanvas,
  deserializeProject,
  duplicateLayer,
  flattenLayersToCanvas,
  flipLayerCanvas,
  loadImageElement,
  resizeCanvasLayer,
  resizeLayerCanvas,
  restoreSnapshot,
  rotateLayerCanvas,
  serializeProject,
  translateLayerCanvas,
} from './layers';
import {
  applyLocalBlurDab,
  applySmudgeStep,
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
  invertMask,
  rgbaToHex,
  stampHardPixelDab,
  stampMarkerDab,
  stampSoftBrushDab,
  stampSprayDab,
} from './pixelOps';
import {
  DEFAULT_TOOL_SETTINGS,
  SYMMETRY_OPTIONS,
  type AnchorPosition,
  type BlendMode,
  type CanvasBackground,
  type HistorySnapshot,
  type Layer,
  type PixelToolId,
  type Point,
  type Rect,
  type ResizeInterpolation,
  type SelectionMask,
  type SymmetryMode,
  type ToolSettings,
} from './types';

interface ToolMeta {
  id: PixelToolId;
  labelKey: ParseKeys<'tools-image'>;
  shortcut?: string;
  group: 'nav' | 'select' | 'draw' | 'fill' | 'shape';
  Icon: ComponentType<{ className?: string }>;
}

const TOOL_ROW_1: readonly ToolMeta[] = [
  { id: 'brush', labelKey: 'pixelEditor.tools.softBrush', shortcut: 'B', group: 'draw', Icon: Brush },
  { id: 'pencil', labelKey: 'pixelEditor.tools.pixelPencil', shortcut: 'P', group: 'draw', Icon: Pencil },
  { id: 'eraser', labelKey: 'pixelEditor.tools.eraser', shortcut: 'E', group: 'draw', Icon: Eraser },
  { id: 'bucket', labelKey: 'pixelEditor.tools.paintBucket', shortcut: 'G', group: 'fill', Icon: PaintBucket },
  { id: 'eyedropper', labelKey: 'pixelEditor.tools.eyedropper', shortcut: 'I', group: 'fill', Icon: Pipette },
  { id: 'gradient', labelKey: 'pixelEditor.tools.gradientFill', group: 'fill', Icon: Blend },
  { id: 'marker', labelKey: 'pixelEditor.tools.calligraphyMarker', group: 'draw', Icon: Highlighter },
  { id: 'spray', labelKey: 'pixelEditor.tools.sprayAirbrush', group: 'draw', Icon: SprayCan },
  { id: 'smudge', labelKey: 'pixelEditor.tools.smudgeBlend', group: 'draw', Icon: Sparkles },
  { id: 'blur-brush', labelKey: 'pixelEditor.tools.blurBrush', group: 'draw', Icon: Droplet },
  { id: 'text', labelKey: 'pixelEditor.tools.textTool', shortcut: 'T', group: 'shape', Icon: Type },
];

const TOOL_ROW_2: readonly ToolMeta[] = [
  { id: 'line', labelKey: 'pixelEditor.tools.line', group: 'shape', Icon: Minus },
  { id: 'rect', labelKey: 'pixelEditor.tools.rectangle', group: 'shape', Icon: Square },
  { id: 'ellipse', labelKey: 'pixelEditor.tools.ellipse', group: 'shape', Icon: Circle },
  { id: 'polygon', labelKey: 'pixelEditor.tools.polygonStar', group: 'shape', Icon: Hexagon },
  { id: 'select-rect', labelKey: 'pixelEditor.tools.rectSelect', shortcut: 'M', group: 'select', Icon: SquareDashed },
  { id: 'select-ellipse', labelKey: 'pixelEditor.tools.ellipseSelect', group: 'select', Icon: Circle },
  { id: 'select-lasso', labelKey: 'pixelEditor.tools.lassoSelect', shortcut: 'L', group: 'select', Icon: Lasso },
  { id: 'select-wand', labelKey: 'pixelEditor.tools.magicWand', shortcut: 'W', group: 'select', Icon: Wand2 },
  { id: 'move', labelKey: 'pixelEditor.tools.moveLayer', shortcut: 'V', group: 'nav', Icon: Move },
  { id: 'crop', labelKey: 'pixelEditor.tools.cropCanvas', shortcut: 'C', group: 'nav', Icon: Crop },
  { id: 'hand', labelKey: 'pixelEditor.tools.panCanvas', shortcut: 'H', group: 'nav', Icon: Hand },
];

const TOOLS: readonly ToolMeta[] = [...TOOL_ROW_1, ...TOOL_ROW_2];
const ALL_TOOL_IDS: readonly PixelToolId[] = TOOLS.map((t) => t.id);
const TOOLS_BY_ID: Readonly<Record<PixelToolId, ToolMeta>> = TOOLS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<PixelToolId, ToolMeta>,
);

const TOOL_GROUPS: readonly { group: ToolMeta['group']; labelKey: ParseKeys<'tools-image'> }[] = [
  { group: 'draw', labelKey: 'pixelEditor.toolGroups.draw' },
  { group: 'fill', labelKey: 'pixelEditor.toolGroups.fill' },
  { group: 'shape', labelKey: 'pixelEditor.toolGroups.shape' },
  { group: 'select', labelKey: 'pixelEditor.toolGroups.select' },
  { group: 'nav', labelKey: 'pixelEditor.toolGroups.nav' },
];

const QUICK_COLORS: readonly string[] = [
  '#000000',
  '#FFFFFF',
  '#EF4444',
  '#F97316',
  '#EAB308',
  '#22C55E',
  '#2563EB',
  '#6366F1',
  '#A855F7',
  '#EC4899',
  '#78350F',
  '#64748B',
];

const MAX_HISTORY = 30;
const INITIAL_W = 800;
const INITIAL_H = 600;
const MIN_ZOOM = 0.05;
const MAX_ZOOM = 32;

function isDrawingTool(id: PixelToolId): boolean {
  return (
    id === 'pencil' ||
    id === 'brush' ||
    id === 'marker' ||
    id === 'spray' ||
    id === 'eraser' ||
    id === 'smudge' ||
    id === 'blur-brush'
  );
}

function isSelectionTool(id: PixelToolId): boolean {
  return (
    id === 'select-rect' ||
    id === 'select-ellipse' ||
    id === 'select-lasso' ||
    id === 'select-wand'
  );
}

function isShapeTool(id: PixelToolId): boolean {
  return id === 'line' || id === 'rect' || id === 'ellipse' || id === 'polygon';
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
  const x0 = Math.min(x, x + w);
  const y0 = Math.min(y, y + h);
  const rw = Math.abs(w);
  const rh = Math.abs(h);
  ctx.beginPath();
  ctx.moveTo(x0 + rad, y0);
  ctx.lineTo(x0 + rw - rad, y0);
  ctx.quadraticCurveTo(x0 + rw, y0, x0 + rw, y0 + rad);
  ctx.lineTo(x0 + rw, y0 + rh - rad);
  ctx.quadraticCurveTo(x0 + rw, y0 + rh, x0 + rw - rad, y0 + rh);
  ctx.lineTo(x0 + rad, y0 + rh);
  ctx.quadraticCurveTo(x0, y0 + rh, x0, y0 + rh - rad);
  ctx.lineTo(x0, y0 + rad);
  ctx.quadraticCurveTo(x0, y0, x0 + rad, y0);
  ctx.closePath();
}

function applyCanvasOntoLayerWithMask(
  targetLayer: Layer,
  overlay: HTMLCanvasElement,
  mask: Uint8Array | null,
) {
  const tctx = targetLayer.canvas.getContext('2d');
  if (!tctx) return;
  if (!mask) {
    tctx.drawImage(overlay, 0, 0);
    return;
  }
  const w = targetLayer.canvas.width;
  const h = targetLayer.canvas.height;
  const octx = overlay.getContext('2d');
  if (!octx) return;
  const oData = octx.getImageData(0, 0, w, h);
  for (let p = 0; p < w * h; p++) {
    if (mask[p] === 0) {
      oData.data[p * 4 + 3] = 0;
    }
  }
  octx.putImageData(oData, 0, 0);
  tctx.drawImage(overlay, 0, 0);
}

export default function PixelEditorTool() {
  const { t } = useTranslation('tools-image');
  const tool = getToolById('img-paint');
  const { fullscreen, toggleFullscreen } = useTheme();
  const isToolActive = useIsToolActive();

  const [docSize, setDocSize] = useState({ width: INITIAL_W, height: INITIAL_H });
  const [layers, setLayers] = useState<Layer[]>(() =>
    createInitialLayers(INITIAL_W, INITIAL_H, 'white'),
  );
  const [activeLayerId, setActiveLayerId] = useState<string>(() => '');
  const [selection, setSelection] = useState<SelectionMask | null>(null);
  const [activeTool, setActiveTool] = useState<PixelToolId>('brush');
  const [lruTools, setLruTools] = useState<PixelToolId[]>(() => loadLruTools(ALL_TOOL_IDS));
  const [allToolsOpen, setAllToolsOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [imageMenuOpen, setImageMenuOpen] = useState(false);
  const [settings, setSettings] = useState<ToolSettings>(DEFAULT_TOOL_SETTINGS);
  const [fgColor, setFgColor] = useState('#2563EB');
  const [bgColor, setBgColor] = useState('#FFFFFF');
  const [colorSlot, setColorSlot] = useState<'fg' | 'bg'>('fg');
  const [colorPickerOpen, setColorPickerOpen] = useState(false);
  const [floatingColorPickerOpen, setFloatingColorPickerOpen] = useState(false);
  const [lastDrawingTool, setLastDrawingTool] = useState<PixelToolId>('brush');

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const [showPixelGrid, setShowPixelGrid] = useState(false);
  const [layersOpen, setLayersOpen] = useState(true);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [cropRect, setCropRect] = useState<Rect | null>(null);
  const [cursorPos, setCursorPos] = useState<Point | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  // Version counter incremented whenever pixel buffers change so thumbnails & compositing re-sync
  const [renderVersion, setRenderVersion] = useState(0);

  // History stacks
  const historyRef = useRef<HistorySnapshot[]>([]);
  const historyIdxRef = useRef(-1);
  const [historyState, setHistoryState] = useState({ canUndo: false, canRedo: false });

  // Clipboard buffer (Cut / Copy / Paste as Layer)
  const clipboardRef = useRef<HTMLCanvasElement | null>(null);

  // Canvas & container refs
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const openImageInputRef = useRef<HTMLInputElement | null>(null);
  const topPanelRef = useRef<HTMLDivElement | null>(null);
  const imageMenuRef = useRef<HTMLDivElement | null>(null);
  const floatingBarRef = useRef<HTMLDivElement | null>(null);
  const viewportPanRef = useRef<{
    pointerId: number;
    startClient: Point;
    startPan: Point;
  } | null>(null);

  const selectTool = useCallback((id: PixelToolId) => {
    setActiveTool(id);
    if (isDrawingTool(id)) {
      setLastDrawingTool(id);
    }
    setLruTools((prev) => {
      const next = touchLruTool(prev, id);
      saveLruTools(next);
      return next;
    });
    setAllToolsOpen(false);
  }, []);

  useEffect(() => {
    if (!allToolsOpen && !imageMenuOpen && !colorPickerOpen && !floatingColorPickerOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if ((allToolsOpen || colorPickerOpen) && topPanelRef.current && !topPanelRef.current.contains(target)) {
        setAllToolsOpen(false);
        setColorPickerOpen(false);
      }
      if (floatingColorPickerOpen && floatingBarRef.current && !floatingBarRef.current.contains(target)) {
        setFloatingColorPickerOpen(false);
      }
      if (imageMenuOpen && imageMenuRef.current && !imageMenuRef.current.contains(target)) {
        setImageMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAllToolsOpen(false);
        setImageMenuOpen(false);
        setColorPickerOpen(false);
        setFloatingColorPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [allToolsOpen, imageMenuOpen, colorPickerOpen, floatingColorPickerOpen]);

  // Live pointer interaction refs (no React re-render per pointermove!)
  const interactionRef = useRef<{
    active: boolean;
    pointerId: number;
    tool: PixelToolId;
    startDoc: Point;
    lastDoc: Point;
    startClient: Point;
    startPan: Point;
    shiftKey: boolean;
    altKey: boolean;
    lassoPoints: Point[];
    strokeImageData: ImageData | null;
    moveSnapshotCanvas: HTMLCanvasElement | null;
    previewShapeEnd: Point | null;
    dirty: boolean;
  } | null>(null);

  const spaceHeldRef = useRef(false);

  // Ensure activeLayerId always points to an existing layer
  const resolvedActiveLayerId = useMemo(() => {
    if (layers.some((l) => l.id === activeLayerId)) return activeLayerId;
    return layers[layers.length - 1]?.id ?? '';
  }, [layers, activeLayerId]);

  const activeLayer = useMemo(
    () => layers.find((l) => l.id === resolvedActiveLayerId) ?? layers[layers.length - 1] ?? null,
    [layers, resolvedActiveLayerId],
  );

  // Initialize first history snapshot once
  useEffect(() => {
    if (historyRef.current.length === 0 && layers.length > 0) {
      const initialId = layers[layers.length - 1].id;
      setActiveLayerId(initialId);
      const snap = captureSnapshot(
        t('pixelEditor.history.newCanvas'),
        docSize.width,
        docSize.height,
        layers,
        initialId,
        null,
      );
      historyRef.current = [snap];
      historyIdxRef.current = 0;
      setHistoryState({ canUndo: false, canRedo: false });
    }
  }, [layers, docSize.width, docSize.height, t]);

  // Fit canvas to viewport on first mount (especially helpful on mobile 390px screens)
  const fitCanvasToViewport = useCallback(
    (targetW = docSize.width, targetH = docSize.height) => {
      const vp = viewportRef.current;
      if (!vp) return;
      const rect = vp.getBoundingClientRect();
      const pad = rect.width < 640 ? 48 : 80;
      const availW = Math.max(80, rect.width - pad);
      const availH = Math.max(80, rect.height - pad);
      const scale = Math.min(availW / targetW, availH / targetH, 1.5);
      const clamped = Math.max(MIN_ZOOM, Math.min(8, Math.round(scale * 100) / 100));
      setZoom(clamped);
      setPan({ x: 0, y: 0 });
    },
    [docSize.width, docSize.height],
  );

  useEffect(() => {
    // Collapse layers panel by default on mobile so canvas gets maximum space (like Sumo Paint screenshot)
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setLayersOpen(false);
    }
    const timer = setTimeout(() => fitCanvasToViewport(INITIAL_W, INITIAL_H), 40);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const raf = requestAnimationFrame(() => fitCanvasToViewport());
    return () => cancelAnimationFrame(raf);
  }, [fullscreen, fitCanvasToViewport]);

  const flashStatus = useCallback((msg: string) => {
    setStatusMessage(msg);
  }, []);

  useEffect(() => {
    if (!statusMessage) return;
    const t = setTimeout(() => setStatusMessage(null), 2600);
    return () => clearTimeout(t);
  }, [statusMessage]);

  const pushHistory = useCallback(
    (
      label: string,
      nextLayers: Layer[] = layers,
      nextWidth: number = docSize.width,
      nextHeight: number = docSize.height,
      nextActiveId: string = resolvedActiveLayerId,
      nextSelection: SelectionMask | null = selection,
    ) => {
      const snap = captureSnapshot(
        label,
        nextWidth,
        nextHeight,
        nextLayers,
        nextActiveId,
        nextSelection,
      );
      const truncated = historyRef.current.slice(0, historyIdxRef.current + 1);
      truncated.push(snap);
      if (truncated.length > MAX_HISTORY) {
        truncated.shift();
      }
      historyRef.current = truncated;
      historyIdxRef.current = truncated.length - 1;
      setHistoryState({
        canUndo: historyIdxRef.current > 0,
        canRedo: historyIdxRef.current < truncated.length - 1,
      });
    },
    [layers, docSize.width, docSize.height, resolvedActiveLayerId, selection],
  );

  const redrawDisplay = useCallback(
    (targetLayers: Layer[] = layers) => {
      const display = displayCanvasRef.current;
      if (!display) return;
      compositeLayers(targetLayers, display);
    },
    [layers],
  );

  useEffect(() => {
    redrawDisplay();
  }, [layers, docSize, renderVersion, redrawDisplay]);

  // Overlay renderer: marching ants, symmetry guides, pixel grid, live shape/selection/crop previews
  const antsOffsetRef = useRef(0);
  const drawOverlay = useCallback(() => {
    const overlay = overlayCanvasRef.current;
    if (!overlay) return;
    const ctx = overlay.getContext('2d');
    if (!ctx) return;

    const w = docSize.width;
    const h = docSize.height;
    const sw = Math.max(1, Math.round(w * zoom));
    const sh = Math.max(1, Math.round(h * zoom));
    if (overlay.width !== sw || overlay.height !== sh) {
      overlay.width = sw;
      overlay.height = sh;
    }
    ctx.clearRect(0, 0, sw, sh);

    // 1. Pixel grid when enabled and zoomed in enough
    if (showPixelGrid && zoom >= 4) {
      ctx.save();
      ctx.strokeStyle = 'rgba(128, 128, 128, 0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 1; x < w; x++) {
        const px = Math.round(x * zoom) + 0.5;
        ctx.moveTo(px, 0);
        ctx.lineTo(px, sh);
      }
      for (let y = 1; y < h; y++) {
        const py = Math.round(y * zoom) + 0.5;
        ctx.moveTo(0, py);
        ctx.lineTo(sw, py);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 2. Symmetry guide axes
    if (settings.symmetry !== 'none' && isDrawingTool(activeTool)) {
      ctx.save();
      ctx.strokeStyle = 'rgba(234, 88, 12, 0.55)';
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 5]);
      const cx = sw / 2;
      const cy = sh / 2;
      ctx.beginPath();
      if (settings.symmetry === 'horizontal' || settings.symmetry === 'quad') {
        ctx.moveTo(cx, 0);
        ctx.lineTo(cx, sh);
      }
      if (settings.symmetry === 'vertical' || settings.symmetry === 'quad') {
        ctx.moveTo(0, cy);
        ctx.lineTo(sw, cy);
      }
      if (settings.symmetry === 'radial-6' || settings.symmetry === 'radial-8') {
        const folds = settings.symmetry === 'radial-6' ? 6 : 8;
        const maxR = Math.hypot(cx, cy);
        for (let i = 0; i < folds; i++) {
          const a = (i * 2 * Math.PI) / folds;
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(a) * maxR, cy + Math.sin(a) * maxR);
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    // 3. Active selection marching ants outline
    if (selection && selection.width === w && selection.height === h) {
      const m = selection.data;
      const step = zoom < 0.75 ? 2 : 1;
      ctx.save();
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          if (!m[y * w + x]) continue;
          const sx = x * zoom;
          const sy = y * zoom;
          const sz = step * zoom;
          if (y === 0 || !m[(y - 1) * w + x]) {
            ctx.moveTo(sx, sy);
            ctx.lineTo(sx + sz, sy);
          }
          if (y + step >= h || !m[Math.min(h - 1, y + step) * w + x]) {
            ctx.moveTo(sx, sy + sz);
            ctx.lineTo(sx + sz, sy + sz);
          }
          if (x === 0 || !m[y * w + (x - 1)]) {
            ctx.moveTo(sx, sy);
            ctx.lineTo(sx, sy + sz);
          }
          if (x + step >= w || !m[y * w + Math.min(w - 1, x + step)]) {
            ctx.moveTo(sx + sz, sy);
            ctx.lineTo(sx + sz, sy + sz);
          }
        }
      }
      ctx.strokeStyle = '#FFFFFF';
      ctx.setLineDash([]);
      ctx.stroke();
      ctx.strokeStyle = '#09090B';
      ctx.setLineDash([4, 4]);
      ctx.lineDashOffset = -antsOffsetRef.current;
      ctx.stroke();
      ctx.restore();
    }

    // 4. Interactive Crop rectangle overlay
    if (cropRect) {
      const rx = cropRect.x * zoom;
      const ry = cropRect.y * zoom;
      const rw = cropRect.width * zoom;
      const rh = cropRect.height * zoom;
      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
      ctx.beginPath();
      ctx.rect(0, 0, sw, sh);
      ctx.rect(rx, ry, rw, rh);
      ctx.fill('evenodd');
      ctx.strokeStyle = '#F97316';
      ctx.lineWidth = 2;
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.restore();
    }

    // 5. Live drag previews (shapes, selection marquee, lasso, gradient)
    const inter = interactionRef.current;
    if (inter && inter.active) {
      const s = inter.startDoc;
      const e = inter.previewShapeEnd ?? inter.lastDoc;
      ctx.save();
      if (inter.tool === 'select-rect') {
        const x = Math.min(s.x, e.x) * zoom;
        const y = Math.min(s.y, e.y) * zoom;
        const rw = Math.abs(e.x - s.x) * zoom;
        const rh = Math.abs(e.y - s.y) * zoom;
        ctx.strokeStyle = '#F97316';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x, y, rw, rh);
      } else if (inter.tool === 'select-ellipse') {
        const cx = ((s.x + e.x) / 2) * zoom;
        const cy = ((s.y + e.y) / 2) * zoom;
        const rx = (Math.abs(e.x - s.x) / 2) * zoom;
        const ry = (Math.abs(e.y - s.y) / 2) * zoom;
        ctx.strokeStyle = '#F97316';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (inter.tool === 'select-lasso' && inter.lassoPoints.length > 1) {
        ctx.strokeStyle = '#F97316';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(inter.lassoPoints[0].x * zoom, inter.lassoPoints[0].y * zoom);
        for (let i = 1; i < inter.lassoPoints.length; i++) {
          ctx.lineTo(inter.lassoPoints[i].x * zoom, inter.lassoPoints[i].y * zoom);
        }
        ctx.stroke();
      } else if (inter.tool === 'gradient') {
        ctx.strokeStyle = '#F97316';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(s.x * zoom, s.y * zoom);
        ctx.lineTo(e.x * zoom, e.y * zoom);
        ctx.stroke();
        ctx.fillStyle = fgColor;
        ctx.beginPath();
        ctx.arc(s.x * zoom, s.y * zoom, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = bgColor;
        ctx.beginPath();
        ctx.arc(e.x * zoom, e.y * zoom, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (isShapeTool(inter.tool)) {
        ctx.scale(zoom, zoom);
        ctx.globalAlpha = settings.opacity / 100;
        ctx.fillStyle = fgColor;
        ctx.strokeStyle = settings.shapeMode === 'both' ? bgColor : fgColor;
        ctx.lineWidth = settings.strokeWidth;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (inter.tool === 'line') {
          ctx.strokeStyle = fgColor;
          ctx.beginPath();
          ctx.moveTo(s.x, s.y);
          ctx.lineTo(e.x, e.y);
          ctx.stroke();
        } else if (inter.tool === 'rect') {
          drawRoundedRectPath(ctx, s.x, s.y, e.x - s.x, e.y - s.y, settings.cornerRadius);
          if (settings.shapeMode !== 'stroke') ctx.fill();
          if (settings.shapeMode !== 'fill') ctx.stroke();
        } else if (inter.tool === 'ellipse') {
          ctx.beginPath();
          ctx.ellipse(
            (s.x + e.x) / 2,
            (s.y + e.y) / 2,
            Math.max(1, Math.abs(e.x - s.x) / 2),
            Math.max(1, Math.abs(e.y - s.y) / 2),
            0,
            0,
            Math.PI * 2,
          );
          if (settings.shapeMode !== 'stroke') ctx.fill();
          if (settings.shapeMode !== 'fill') ctx.stroke();
        } else if (inter.tool === 'polygon') {
          const verts = buildPolygonVertices(
            (s.x + e.x) / 2,
            (s.y + e.y) / 2,
            Math.max(1, Math.abs(e.x - s.x) / 2),
            Math.max(1, Math.abs(e.y - s.y) / 2),
            settings.polygonSides,
            settings.polygonStar,
          );
          if (verts.length > 0) {
            ctx.beginPath();
            ctx.moveTo(verts[0].x, verts[0].y);
            for (let i = 1; i < verts.length; i++) ctx.lineTo(verts[i].x, verts[i].y);
            ctx.closePath();
            if (settings.shapeMode !== 'stroke') ctx.fill();
            if (settings.shapeMode !== 'fill') ctx.stroke();
          }
        }
      }
      ctx.restore();
    }
  }, [docSize, zoom, showPixelGrid, settings, activeTool, selection, cropRect, fgColor, bgColor]);

  useEffect(() => {
    drawOverlay();
  }, [drawOverlay]);

  // Animate marching ants when a selection is active
  useEffect(() => {
    if (!selection) return;
    const id = window.setInterval(() => {
      antsOffsetRef.current = (antsOffsetRef.current + 1) % 8;
      drawOverlay();
    }, 120);
    return () => window.clearInterval(id);
  }, [selection, drawOverlay]);

  // ── Undo / Redo ──
  const handleUndo = useCallback(() => {
    if (historyIdxRef.current <= 0) return;
    historyIdxRef.current -= 1;
    const snap = historyRef.current[historyIdxRef.current];
    const restored = restoreSnapshot(snap);
    setDocSize({ width: restored.width, height: restored.height });
    setLayers(restored.layers);
    setActiveLayerId(restored.activeLayerId);
    setSelection(restored.selection);
    setCropRect(null);
    setRenderVersion((v) => v + 1);
    setHistoryState({
      canUndo: historyIdxRef.current > 0,
      canRedo: historyIdxRef.current < historyRef.current.length - 1,
    });
    flashStatus(
      t('pixelEditor.status.undid', {
        label: historyRef.current[historyIdxRef.current + 1]?.label ?? '',
      }),
    );
  }, [flashStatus, t]);

  const handleRedo = useCallback(() => {
    if (historyIdxRef.current >= historyRef.current.length - 1) return;
    historyIdxRef.current += 1;
    const snap = historyRef.current[historyIdxRef.current];
    const restored = restoreSnapshot(snap);
    setDocSize({ width: restored.width, height: restored.height });
    setLayers(restored.layers);
    setActiveLayerId(restored.activeLayerId);
    setSelection(restored.selection);
    setCropRect(null);
    setRenderVersion((v) => v + 1);
    setHistoryState({
      canUndo: historyIdxRef.current > 0,
      canRedo: historyIdxRef.current < historyRef.current.length - 1,
    });
    flashStatus(t('pixelEditor.status.redid', { label: snap.label }));
  }, [flashStatus, t]);

  // ── Selection & Clipboard Actions ──
  const handleSelectAll = useCallback(() => {
    const mask = createRectMask(docSize.width, docSize.height, {
      x: 0,
      y: 0,
      width: docSize.width,
      height: docSize.height,
    });
    setSelection(mask);
    flashStatus(t('pixelEditor.status.selectedAll'));
  }, [docSize, flashStatus, t]);

  const handleDeselect = useCallback(() => {
    setSelection(null);
    setCropRect(null);
  }, []);

  const handleInvertSelection = useCallback(() => {
    if (!selection) return;
    setSelection(invertMask(selection));
    flashStatus(t('pixelEditor.status.invertedSelection'));
  }, [selection, flashStatus, t]);

  const handleClearSelection = useCallback(() => {
    if (!activeLayer || activeLayer.locked) return;
    const ctx = activeLayer.canvas.getContext('2d');
    if (!ctx) return;
    const imgData = ctx.getImageData(0, 0, docSize.width, docSize.height);
    clearMaskedPixels(imgData.data, selection?.data ?? null);
    ctx.putImageData(imgData, 0, 0);
    setRenderVersion((v) => v + 1);
    pushHistory(
      selection ? t('pixelEditor.history.clearSelection') : t('pixelEditor.history.clearLayer'),
    );
    flashStatus(
      selection
        ? t('pixelEditor.status.clearedSelection')
        : t('pixelEditor.status.clearedLayer'),
    );
  }, [activeLayer, docSize, selection, pushHistory, flashStatus, t]);

  const handleCopySelection = useCallback(
    (cut: boolean) => {
      if (!activeLayer) return;
      const bounds = getMaskBounds(selection) ?? {
        x: 0,
        y: 0,
        width: docSize.width,
        height: docSize.height,
      };
      const copyCanvas = createOffscreenCanvas(bounds.width, bounds.height);
      const cctx = copyCanvas.getContext('2d');
      const lctx = activeLayer.canvas.getContext('2d');
      if (!cctx || !lctx) return;

      const src = lctx.getImageData(bounds.x, bounds.y, bounds.width, bounds.height);
      const out = cctx.createImageData(bounds.width, bounds.height);
      for (let y = 0; y < bounds.height; y++) {
        for (let x = 0; x < bounds.width; x++) {
          const globalP = (bounds.y + y) * docSize.width + (bounds.x + x);
          if (!selection || selection.data[globalP]) {
            const i = (y * bounds.width + x) * 4;
            out.data[i] = src.data[i];
            out.data[i + 1] = src.data[i + 1];
            out.data[i + 2] = src.data[i + 2];
            out.data[i + 3] = src.data[i + 3];
          }
        }
      }
      cctx.putImageData(out, 0, 0);
      clipboardRef.current = copyCanvas;

      if (cut && !activeLayer.locked) {
        const full = lctx.getImageData(0, 0, docSize.width, docSize.height);
        clearMaskedPixels(full.data, selection?.data ?? null);
        lctx.putImageData(full, 0, 0);
        setRenderVersion((v) => v + 1);
        pushHistory(t('pixelEditor.history.cutSelection'));
        flashStatus(t('pixelEditor.status.cutSelection'));
      } else {
        flashStatus(t('pixelEditor.status.copiedSelection'));
      }
    },
    [activeLayer, selection, docSize, pushHistory, flashStatus, t],
  );

  const handlePasteAsLayer = useCallback(() => {
    const clip = clipboardRef.current;
    if (!clip) {
      flashStatus(t('pixelEditor.status.clipboardEmpty'));
      return;
    }
    const pasted = createLayer(
      docSize.width,
      docSize.height,
      t('pixelEditor.layers.pastedLayer'),
      null,
    );
    const pctx = pasted.canvas.getContext('2d');
    if (pctx) {
      const dx = Math.max(0, Math.round((docSize.width - clip.width) / 2));
      const dy = Math.max(0, Math.round((docSize.height - clip.height) / 2));
      pctx.drawImage(clip, dx, dy);
    }
    const nextLayers = [...layers, pasted];
    setLayers(nextLayers);
    setActiveLayerId(pasted.id);
    setRenderVersion((v) => v + 1);
    pushHistory(
      t('pixelEditor.history.pasteLayer'),
      nextLayers,
      docSize.width,
      docSize.height,
      pasted.id,
      selection,
    );
    flashStatus(t('pixelEditor.status.pastedLayer'));
  }, [docSize, layers, selection, pushHistory, flashStatus, t]);

  // ── Canvas & Document Transforms ──
  const handleCreateNew = useCallback(
    (w: number, h: number, bg: CanvasBackground, customColor: string) => {
      const nextLayers = createInitialLayers(w, h, bg, customColor);
      const nextId = nextLayers[nextLayers.length - 1].id;
      setDocSize({ width: w, height: h });
      setLayers(nextLayers);
      setActiveLayerId(nextId);
      setSelection(null);
      setCropRect(null);
      setRenderVersion((v) => v + 1);
      pushHistory(t('pixelEditor.history.newCanvas'), nextLayers, w, h, nextId, null);
      setTimeout(() => fitCanvasToViewport(w, h), 20);
      flashStatus(t('pixelEditor.status.createdCanvas', { width: w, height: h }));
    },
    [pushHistory, fitCanvasToViewport, flashStatus, t],
  );

  const handleOpenImage = useCallback(
    async (file: File) => {
      setError(null);
      try {
        const img = await loadImageElement(file);
        const w = Math.max(1, img.naturalWidth);
        const h = Math.max(1, img.naturalHeight);
        const baseName = file.name.replace(/\.[^.]+$/, '') || t('pixelEditor.layers.imageFallback');
        const imgLayer = createLayer(w, h, baseName, null);
        imgLayer.canvas.getContext('2d')?.drawImage(img, 0, 0);
        const nextLayers = [imgLayer];
        setDocSize({ width: w, height: h });
        setLayers(nextLayers);
        setActiveLayerId(imgLayer.id);
        setSelection(null);
        setCropRect(null);
        setRenderVersion((v) => v + 1);
        pushHistory(
          t('pixelEditor.history.openFile', { name: file.name }),
          nextLayers,
          w,
          h,
          imgLayer.id,
          null,
        );
        setTimeout(() => fitCanvasToViewport(w, h), 20);
        flashStatus(t('pixelEditor.status.openedImage', { name: file.name, width: w, height: h }));
      } catch (err) {
        setError(err);
      }
    },
    [pushHistory, fitCanvasToViewport, flashStatus, t],
  );

  useToolHandoff('img-paint', {
    onFiles: (files) => {
      const f = files[0];
      if (!f) return;
      const copy = new Uint8Array(f.bytes.byteLength);
      copy.set(f.bytes);
      const raw = new File([copy.buffer], f.name, { type: f.type || 'image/png' });
      void handleOpenImage(raw);
    },
  });

  const handleImportImageAsLayer = useCallback(
    async (file: File) => {
      setError(null);
      try {
        const img = await loadImageElement(file);
        const layer = createLayer(
          docSize.width,
          docSize.height,
          file.name.replace(/\.[^.]+$/, '') || t('pixelEditor.layers.importedLayer'),
          null,
        );
        const ctx = layer.canvas.getContext('2d');
        if (ctx) {
          const scale = Math.min(1, docSize.width / img.naturalWidth, docSize.height / img.naturalHeight);
          const dw = img.naturalWidth * scale;
          const dh = img.naturalHeight * scale;
          ctx.drawImage(img, (docSize.width - dw) / 2, (docSize.height - dh) / 2, dw, dh);
        }
        const nextLayers = [...layers, layer];
        setLayers(nextLayers);
        setActiveLayerId(layer.id);
        setRenderVersion((v) => v + 1);
        pushHistory(
          t('pixelEditor.history.importFile', { name: file.name }),
          nextLayers,
          docSize.width,
          docSize.height,
          layer.id,
          selection,
        );
        flashStatus(t('pixelEditor.status.importedLayer', { name: layer.name }));
      } catch (err) {
        setError(err);
      }
    },
    [docSize, layers, selection, pushHistory, flashStatus, t],
  );

  const handleResizeImage = useCallback(
    (w: number, h: number, interp: ResizeInterpolation) => {
      const nextLayers = layers.map((l) => ({
        ...l,
        canvas: resizeLayerCanvas(l.canvas, w, h, interp),
      }));
      setDocSize({ width: w, height: h });
      setLayers(nextLayers);
      setSelection(null);
      setCropRect(null);
      setRenderVersion((v) => v + 1);
      pushHistory(t('pixelEditor.history.resizeImage'), nextLayers, w, h, resolvedActiveLayerId, null);
      setTimeout(() => fitCanvasToViewport(w, h), 20);
      flashStatus(t('pixelEditor.status.resizedImage', { width: w, height: h }));
    },
    [layers, resolvedActiveLayerId, pushHistory, fitCanvasToViewport, flashStatus, t],
  );

  const handleResizeCanvas = useCallback(
    (w: number, h: number, anchor: AnchorPosition) => {
      const nextLayers = layers.map((l) => ({
        ...l,
        canvas: resizeCanvasLayer(l.canvas, w, h, anchor),
      }));
      setDocSize({ width: w, height: h });
      setLayers(nextLayers);
      setSelection(null);
      setCropRect(null);
      setRenderVersion((v) => v + 1);
      pushHistory(t('pixelEditor.history.resizeCanvas'), nextLayers, w, h, resolvedActiveLayerId, null);
      setTimeout(() => fitCanvasToViewport(w, h), 20);
      flashStatus(t('pixelEditor.status.resizedCanvas', { width: w, height: h }));
    },
    [layers, resolvedActiveLayerId, pushHistory, fitCanvasToViewport, flashStatus, t],
  );

  const applyCropRect = useCallback(
    (rect: Rect) => {
      const x = Math.max(0, Math.floor(rect.x));
      const y = Math.max(0, Math.floor(rect.y));
      const w = Math.max(1, Math.min(docSize.width - x, Math.round(rect.width)));
      const h = Math.max(1, Math.min(docSize.height - y, Math.round(rect.height)));
      const nextLayers = layers.map((l) => ({
        ...l,
        canvas: cropLayerCanvas(l.canvas, { x, y, width: w, height: h }),
      }));
      setDocSize({ width: w, height: h });
      setLayers(nextLayers);
      setSelection(null);
      setCropRect(null);
      setRenderVersion((v) => v + 1);
      pushHistory(t('pixelEditor.history.cropCanvas'), nextLayers, w, h, resolvedActiveLayerId, null);
      setTimeout(() => fitCanvasToViewport(w, h), 20);
      flashStatus(t('pixelEditor.status.cropped', { width: w, height: h }));
    },
    [docSize, layers, resolvedActiveLayerId, pushHistory, fitCanvasToViewport, flashStatus, t],
  );

  const handleCropToSelection = useCallback(() => {
    const bounds = getMaskBounds(selection);
    if (!bounds) return;
    applyCropRect(bounds);
  }, [selection, applyCropRect]);

  const handleRotateCanvas = useCallback(
    (deg: 90 | 180 | 270) => {
      const nextLayers = layers.map((l) => ({
        ...l,
        canvas: rotateLayerCanvas(l.canvas, deg),
      }));
      const nextW = deg === 90 || deg === 270 ? docSize.height : docSize.width;
      const nextH = deg === 90 || deg === 270 ? docSize.width : docSize.height;
      setDocSize({ width: nextW, height: nextH });
      setLayers(nextLayers);
      setSelection(null);
      setCropRect(null);
      setRenderVersion((v) => v + 1);
      pushHistory(
        t('pixelEditor.history.rotateCanvas', { degrees: deg }),
        nextLayers,
        nextW,
        nextH,
        resolvedActiveLayerId,
        null,
      );
      flashStatus(t('pixelEditor.status.rotatedCanvas', { degrees: deg }));
    },
    [layers, docSize, resolvedActiveLayerId, pushHistory, flashStatus, t],
  );

  const handleFlipCanvas = useCallback(
    (dir: 'horizontal' | 'vertical') => {
      const nextLayers = layers.map((l) => ({
        ...l,
        canvas: flipLayerCanvas(l.canvas, dir),
      }));
      setLayers(nextLayers);
      setSelection(null);
      setRenderVersion((v) => v + 1);
      pushHistory(
        dir === 'horizontal'
          ? t('pixelEditor.history.flipCanvasH')
          : t('pixelEditor.history.flipCanvasV'),
        nextLayers,
        docSize.width,
        docSize.height,
        resolvedActiveLayerId,
        null,
      );
      flashStatus(
        dir === 'horizontal'
          ? t('pixelEditor.status.flippedHorizontal')
          : t('pixelEditor.status.flippedVertical'),
      );
    },
    [layers, docSize, resolvedActiveLayerId, pushHistory, flashStatus, t],
  );

  // ── Layer Operations ──
  const handleAddLayer = useCallback(() => {
    const layer = createLayer(
      docSize.width,
      docSize.height,
      t('pixelEditor.layers.layerNumber', { number: layers.length + 1 }),
      null,
    );
    const idx = layers.findIndex((l) => l.id === resolvedActiveLayerId);
    const nextLayers = [...layers];
    nextLayers.splice(idx >= 0 ? idx + 1 : nextLayers.length, 0, layer);
    setLayers(nextLayers);
    setActiveLayerId(layer.id);
    setRenderVersion((v) => v + 1);
    pushHistory(
      t('pixelEditor.history.addLayer'),
      nextLayers,
      docSize.width,
      docSize.height,
      layer.id,
      selection,
    );
  }, [docSize, layers, resolvedActiveLayerId, selection, pushHistory, t]);

  const handleDuplicateLayer = useCallback(
    (id: string) => {
      const idx = layers.findIndex((l) => l.id === id);
      if (idx < 0) return;
      const dup = duplicateLayer(layers[idx]);
      const nextLayers = [...layers];
      nextLayers.splice(idx + 1, 0, dup);
      setLayers(nextLayers);
      setActiveLayerId(dup.id);
      setRenderVersion((v) => v + 1);
      pushHistory(
        t('pixelEditor.history.duplicateLayer'),
        nextLayers,
        docSize.width,
        docSize.height,
        dup.id,
        selection,
      );
    },
    [layers, docSize, selection, pushHistory, t],
  );

  const handleDeleteLayer = useCallback(
    (id: string) => {
      if (layers.length <= 1) return;
      const idx = layers.findIndex((l) => l.id === id);
      const nextLayers = layers.filter((l) => l.id !== id);
      const nextActive = nextLayers[Math.max(0, idx - 1)]?.id ?? nextLayers[0].id;
      setLayers(nextLayers);
      setActiveLayerId(nextActive);
      setRenderVersion((v) => v + 1);
      pushHistory(
        t('pixelEditor.history.deleteLayer'),
        nextLayers,
        docSize.width,
        docSize.height,
        nextActive,
        selection,
      );
    },
    [layers, docSize, selection, pushHistory, t],
  );

  const handleMoveLayerOrder = useCallback(
    (id: string, dir: 'up' | 'down') => {
      const idx = layers.findIndex((l) => l.id === id);
      if (idx < 0) return;
      const target = dir === 'up' ? idx + 1 : idx - 1;
      if (target < 0 || target >= layers.length) return;
      const nextLayers = [...layers];
      const [item] = nextLayers.splice(idx, 1);
      nextLayers.splice(target, 0, item);
      setLayers(nextLayers);
      setRenderVersion((v) => v + 1);
      pushHistory(
        t('pixelEditor.history.reorderLayer'),
        nextLayers,
        docSize.width,
        docSize.height,
        resolvedActiveLayerId,
        selection,
      );
    },
    [layers, docSize, resolvedActiveLayerId, selection, pushHistory, t],
  );

  const handleToggleLayerVisibility = useCallback((id: string) => {
    setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, visible: !l.visible } : l)));
    setRenderVersion((v) => v + 1);
  }, []);

  const handleToggleLayerLock = useCallback((id: string) => {
    setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, locked: !l.locked } : l)));
  }, []);

  const handleRenameLayer = useCallback((id: string, name: string) => {
    setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, name } : l)));
  }, []);

  const handleLayerOpacity = useCallback((id: string, opacity: number) => {
    setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, opacity } : l)));
    setRenderVersion((v) => v + 1);
  }, []);

  const handleLayerBlendMode = useCallback((id: string, blendMode: BlendMode) => {
    setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, blendMode } : l)));
    setRenderVersion((v) => v + 1);
  }, []);

  const handleMergeDown = useCallback(
    (id: string) => {
      const idx = layers.findIndex((l) => l.id === id);
      if (idx <= 0) return;
      const upper = layers[idx];
      const lower = layers[idx - 1];
      const mergedCanvas = createOffscreenCanvas(docSize.width, docSize.height);
      const ctx = mergedCanvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(lower.canvas, 0, 0);
        if (upper.visible && upper.opacity > 0) {
          ctx.save();
          ctx.globalAlpha = upper.opacity / 100;
          ctx.globalCompositeOperation = upper.blendMode;
          ctx.drawImage(upper.canvas, 0, 0);
          ctx.restore();
        }
      }
      const merged: Layer = { ...lower, canvas: mergedCanvas };
      const nextLayers = [...layers.slice(0, idx - 1), merged, ...layers.slice(idx + 1)];
      setLayers(nextLayers);
      setActiveLayerId(merged.id);
      setRenderVersion((v) => v + 1);
      pushHistory(
        t('pixelEditor.history.mergeDown'),
        nextLayers,
        docSize.width,
        docSize.height,
        merged.id,
        selection,
      );
      flashStatus(t('pixelEditor.status.mergedDown', { upper: upper.name, lower: lower.name }));
    },
    [layers, docSize, selection, pushHistory, flashStatus, t],
  );

  const handleFlattenAll = useCallback(() => {
    if (layers.length <= 1) return;
    const flatCanvas = flattenLayersToCanvas(layers, docSize.width, docSize.height);
    const flatLayer: Layer = {
      id: layers[0].id,
      name: t('pixelEditor.layers.flattened'),
      visible: true,
      locked: false,
      opacity: 100,
      blendMode: 'source-over',
      canvas: flatCanvas,
    };
    const nextLayers = [flatLayer];
    setLayers(nextLayers);
    setActiveLayerId(flatLayer.id);
    setRenderVersion((v) => v + 1);
    pushHistory(
      t('pixelEditor.history.flattenImage'),
      nextLayers,
      docSize.width,
      docSize.height,
      flatLayer.id,
      selection,
    );
    flashStatus(t('pixelEditor.status.flattenedAll'));
  }, [layers, docSize, selection, pushHistory, flashStatus, t]);

  const handleFlipActiveLayer = useCallback(
    (id: string, dir: 'horizontal' | 'vertical') => {
      const target = layers.find((l) => l.id === id);
      if (!target || target.locked) return;
      const nextLayers = layers.map((l) =>
        l.id === id ? { ...l, canvas: flipLayerCanvas(l.canvas, dir) } : l,
      );
      setLayers(nextLayers);
      setRenderVersion((v) => v + 1);
      pushHistory(
        t('pixelEditor.history.flipLayer'),
        nextLayers,
        docSize.width,
        docSize.height,
        resolvedActiveLayerId,
        selection,
      );
    },
    [layers, docSize, resolvedActiveLayerId, selection, pushHistory, t],
  );

  const handleRotateActiveLayer90 = useCallback(
    (id: string) => {
      const target = layers.find((l) => l.id === id);
      if (!target || target.locked) return;
      const rotated = rotateLayerCanvas(target.canvas, 90);
      const centered = createOffscreenCanvas(docSize.width, docSize.height);
      centered
        .getContext('2d')
        ?.drawImage(rotated, (docSize.width - rotated.width) / 2, (docSize.height - rotated.height) / 2);
      const nextLayers = layers.map((l) => (l.id === id ? { ...l, canvas: centered } : l));
      setLayers(nextLayers);
      setRenderVersion((v) => v + 1);
      pushHistory(
        t('pixelEditor.history.rotateLayer90'),
        nextLayers,
        docSize.width,
        docSize.height,
        resolvedActiveLayerId,
        selection,
      );
    },
    [layers, docSize, resolvedActiveLayerId, selection, pushHistory, t],
  );

  const handleApplyFilter = useCallback(
    (filteredPixels: Uint8ClampedArray, label: string) => {
      if (!activeLayer || activeLayer.locked) return;
      const ctx = activeLayer.canvas.getContext('2d');
      if (!ctx) return;
      const imgData = ctx.createImageData(docSize.width, docSize.height);
      imgData.data.set(filteredPixels);
      ctx.putImageData(imgData, 0, 0);
      setFiltersOpen(false);
      setRenderVersion((v) => v + 1);
      pushHistory(t('pixelEditor.history.filter', { label }));
      flashStatus(t('pixelEditor.status.appliedFilter', { label }));
    },
    [activeLayer, docSize, pushHistory, flashStatus, t],
  );

  // ── Export & Project Save/Load ──
  const renderExportBytes = useCallback(
    async (format: 'png' | 'jpeg' | 'webp' = 'png', quality = 0.92) => {
      const mime =
        format === 'jpeg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : 'image/png';
      const flat = flattenLayersToCanvas(
        layers,
        docSize.width,
        docSize.height,
        format === 'jpeg' ? '#FFFFFF' : undefined,
      );
      const bytes = await canvasToBlobBytes(flat, mime, quality);
      const filename = `ogun-drawing.${format === 'jpeg' ? 'jpg' : format}`;
      return { bytes, filename, mimeType: mime };
    },
    [layers, docSize],
  );

  const renderExportPngBytes = useCallback(
    () => renderExportBytes('png', 0.92),
    [renderExportBytes],
  );

  useWorkflowStepOutput('img-paint', async () => {
    const out = await renderExportPngBytes();
    if (!out) return null;
    return {
      kind: 'file',
      dataType: 'image',
      file: {
        name: out.filename,
        size: out.bytes.byteLength,
        type: out.mimeType,
        bytes: out.bytes,
      },
    };
  });

  const handleExportImage = useCallback(
    async (format: 'png' | 'jpeg' | 'webp', quality: number, share: boolean) => {
      setError(null);
      try {
        const { bytes, filename, mimeType } = await renderExportBytes(format, quality);
        if (share) {
          await shareFile(bytes, filename, mimeType, t('pixelEditor.share.title'));
        } else {
          await saveFile(bytes, filename, mimeType);
        }
        flashStatus(t('pixelEditor.status.exported', { filename }));
      } catch (err) {
        setError(err);
      }
    },
    [renderExportBytes, flashStatus, t],
  );

  const handleSaveProject = useCallback(() => {
    try {
      const json = serializeProject(docSize.width, docSize.height, layers, resolvedActiveLayerId);
      const bytes = new TextEncoder().encode(json);
      void saveFile(bytes, 'ogun-project.ogunpaint.json', 'application/json');
      flashStatus(t('pixelEditor.status.savedProject'));
    } catch (err) {
      setError(err);
    }
  }, [docSize, layers, resolvedActiveLayerId, flashStatus, t]);

  const handleLoadProjectFile = useCallback(
    async (file: File) => {
      setError(null);
      try {
        const text = await file.text();
        const loaded = await deserializeProject(text);
        setDocSize({ width: loaded.width, height: loaded.height });
        setLayers(loaded.layers);
        setActiveLayerId(loaded.activeLayerId);
        setSelection(null);
        setCropRect(null);
        setRenderVersion((v) => v + 1);
        pushHistory(
          t('pixelEditor.history.loadFile', { name: file.name }),
          loaded.layers,
          loaded.width,
          loaded.height,
          loaded.activeLayerId,
          null,
        );
        setTimeout(() => fitCanvasToViewport(loaded.width, loaded.height), 20);
        flashStatus(t('pixelEditor.status.loadedProject', { count: loaded.layers.length }));
      } catch (err) {
        setError(err);
      }
    },
    [pushHistory, fitCanvasToViewport, flashStatus, t],
  );

  // ── Keyboard Shortcuts ──
  useEffect(() => {
    if (!isToolActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (inInput) return;

      if (e.code === 'Space') {
        e.preventDefault();
        spaceHeldRef.current = true;
        return;
      }

      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
        return;
      }
      if ((mod && key === 'z' && e.shiftKey) || (mod && key === 'y')) {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (mod && key === 'a') {
        e.preventDefault();
        handleSelectAll();
        return;
      }
      if (mod && key === 'd') {
        e.preventDefault();
        handleDeselect();
        return;
      }
      if (mod && e.shiftKey && key === 'i') {
        e.preventDefault();
        handleInvertSelection();
        return;
      }
      if (mod && key === 'c') {
        e.preventDefault();
        handleCopySelection(false);
        return;
      }
      if (mod && key === 'x') {
        e.preventDefault();
        handleCopySelection(true);
        return;
      }
      if (mod && key === 'v') {
        e.preventDefault();
        handlePasteAsLayer();
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selection) {
          e.preventDefault();
          handleClearSelection();
        }
        return;
      }
      if (mod) return;

      const shortcutMap: Record<string, PixelToolId> = {
        v: 'move',
        h: 'hand',
        c: 'crop',
        m: 'select-rect',
        l: 'select-lasso',
        w: 'select-wand',
        p: 'pencil',
        b: 'brush',
        e: 'eraser',
        g: 'bucket',
        i: 'eyedropper',
        t: 'text',
      };
      if (shortcutMap[key]) {
        e.preventDefault();
        selectTool(shortcutMap[key]);
      } else if (key === '[') {
        setSettings((s) => ({ ...s, size: Math.max(1, s.size - (s.size > 20 ? 4 : 1)) }));
      } else if (key === ']') {
        setSettings((s) => ({ ...s, size: Math.min(160, s.size + (s.size >= 20 ? 4 : 1)) }));
      } else if (key === 'x') {
        setFgColor(bgColor);
        setBgColor(fgColor);
      } else if (key === 'd') {
        setFgColor('#000000');
        setBgColor('#FFFFFF');
      } else if (key === '+' || key === '=') {
        setZoom((z) => Math.min(MAX_ZOOM, +(z * 1.25).toFixed(2)));
      } else if (key === '-') {
        setZoom((z) => Math.max(MIN_ZOOM, +(z / 1.25).toFixed(2)));
      } else if (key === '0') {
        fitCanvasToViewport();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spaceHeldRef.current = false;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    isToolActive,
    handleUndo,
    handleRedo,
    handleSelectAll,
    handleDeselect,
    handleInvertSelection,
    handleCopySelection,
    handlePasteAsLayer,
    handleClearSelection,
    selection,
    fgColor,
    bgColor,
    fitCanvasToViewport,
    selectTool,
  ]);

  // ── Pointer Coordinate Helper ──
  const clientToDocPoint = useCallback(
    (clientX: number, clientY: number): Point => {
      const canvas = displayCanvasRef.current;
      if (!canvas) return { x: 0, y: 0 };
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((clientX - rect.left) / Math.max(1, rect.width)) * docSize.width,
        y: ((clientY - rect.top) / Math.max(1, rect.height)) * docSize.height,
      };
    },
    [docSize.width, docSize.height],
  );

  // ── Stroke Rasterizer Step ──
  const applyStrokeSegment = useCallback(
    (toolId: PixelToolId, from: Point, to: Point, imgData: ImageData) => {
      const w = docSize.width;
      const h = docSize.height;
      const mask = selection?.data ?? null;
      const rgba = hexToRgba(fgColor, 255);
      const fromPts = getSymmetryPoints(from, w, h, settings.symmetry);
      const toPts = getSymmetryPoints(to, w, h, settings.symmetry);

      for (let s = 0; s < fromPts.length; s++) {
        const a = fromPts[s];
        const b = toPts[s];
        if (toolId === 'pencil') {
          const line = bresenhamLine(a.x, a.y, b.x, b.y);
          for (const pt of line) {
            stampHardPixelDab(
              imgData.data,
              w,
              h,
              pt.x,
              pt.y,
              settings.size,
              rgba,
              settings.opacity,
              false,
              mask,
            );
          }
        } else {
          const dist = Math.hypot(b.x - a.x, b.y - a.y);
          const spacing =
            toolId === 'spray'
              ? Math.max(2, settings.size * 0.35)
              : Math.max(1, settings.size * 0.18);
          const steps = Math.max(1, Math.ceil(dist / spacing));
          let prevX = a.x;
          let prevY = a.y;
          for (let i = 0; i <= steps; i++) {
            const t = steps === 0 ? 1 : i / steps;
            const px = a.x + (b.x - a.x) * t;
            const py = a.y + (b.y - a.y) * t;
            if (toolId === 'brush') {
              stampSoftBrushDab(
                imgData.data,
                w,
                h,
                px,
                py,
                settings.size,
                settings.hardness,
                rgba,
                settings.opacity,
                false,
                mask,
              );
            } else if (toolId === 'eraser') {
              if (settings.hardness >= 98) {
                stampHardPixelDab(
                  imgData.data,
                  w,
                  h,
                  px,
                  py,
                  settings.size,
                  rgba,
                  settings.opacity,
                  true,
                  mask,
                );
              } else {
                stampSoftBrushDab(
                  imgData.data,
                  w,
                  h,
                  px,
                  py,
                  settings.size,
                  settings.hardness,
                  rgba,
                  settings.opacity,
                  true,
                  mask,
                );
              }
            } else if (toolId === 'marker') {
              stampMarkerDab(
                imgData.data,
                w,
                h,
                px,
                py,
                settings.size,
                settings.markerAngle,
                rgba,
                settings.opacity,
                mask,
              );
            } else if (toolId === 'spray') {
              stampSprayDab(
                imgData.data,
                w,
                h,
                px,
                py,
                settings.size,
                settings.sprayDensity,
                rgba,
                settings.opacity,
                mask,
              );
            } else if (toolId === 'smudge') {
              if (i > 0 || dist > 0.5) {
                applySmudgeStep(
                  imgData.data,
                  w,
                  h,
                  prevX,
                  prevY,
                  px,
                  py,
                  settings.size,
                  settings.smudgeStrength,
                  mask,
                );
              }
            } else if (toolId === 'blur-brush') {
              applyLocalBlurDab(
                imgData.data,
                w,
                h,
                px,
                py,
                settings.size,
                settings.opacity,
                mask,
              );
            }
            prevX = px;
            prevY = py;
          }
        }
      }
    },
    [docSize.width, docSize.height, selection, fgColor, settings],
  );

  // ── Pointer Handlers ──
  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setColorPickerOpen(false);
    setFloatingColorPickerOpen(false);

    const effectiveTool: PixelToolId = spaceHeldRef.current ? 'hand' : activeTool;
    const pt = clientToDocPoint(e.clientX, e.clientY);
    setCursorPos({ x: Math.floor(pt.x), y: Math.floor(pt.y) });

    // Eyedropper samples merged display canvas immediately
    if (effectiveTool === 'eyedropper') {
      const flat = flattenLayersToCanvas(layers, docSize.width, docSize.height);
      const ctx = flat.getContext('2d');
      const sx = Math.max(0, Math.min(docSize.width - 1, Math.floor(pt.x)));
      const sy = Math.max(0, Math.min(docSize.height - 1, Math.floor(pt.y)));
      const px = ctx?.getImageData(sx, sy, 1, 1).data;
      if (px) {
        const sampled = rgbaToHex(px[0], px[1], px[2]).toUpperCase();
        if (e.altKey) {
          setBgColor(sampled);
          flashStatus(t('pixelEditor.status.sampledSecondary', { color: sampled }));
        } else {
          setFgColor(sampled);
          flashStatus(t('pixelEditor.status.sampledPrimary', { color: sampled }));
        }
      }
      return;
    }

    // Magic Wand selection on merged or active layer
    if (effectiveTool === 'select-wand') {
      const source = activeLayer ? activeLayer.canvas : flattenLayersToCanvas(layers, docSize.width, docSize.height);
      const ctx = source.getContext('2d');
      if (!ctx) return;
      const pixels = ctx.getImageData(0, 0, docSize.width, docSize.height).data;
      const incoming = createMagicWandMask(
        pixels,
        docSize.width,
        docSize.height,
        pt.x,
        pt.y,
        settings.tolerance,
        settings.contiguous,
      );
      const mode = e.shiftKey ? 'add' : e.altKey ? 'subtract' : settings.selectionMode;
      setSelection(combineMasks(selection, incoming, mode));
      flashStatus(t('pixelEditor.status.wandUpdated'));
      return;
    }

    // Check layer lock for mutating tools
    const mutatesPixels =
      isDrawingTool(effectiveTool) ||
      isShapeTool(effectiveTool) ||
      effectiveTool === 'bucket' ||
      effectiveTool === 'gradient' ||
      effectiveTool === 'text' ||
      effectiveTool === 'move';
    if (mutatesPixels && (!activeLayer || activeLayer.locked)) {
      flashStatus(t('pixelEditor.status.layerLocked'));
      return;
    }

    // Paint Bucket Flood Fill
    if (effectiveTool === 'bucket' && activeLayer) {
      const ctx = activeLayer.canvas.getContext('2d');
      if (!ctx) return;
      const imgData = ctx.getImageData(0, 0, docSize.width, docSize.height);
      const rgba = hexToRgba(fgColor, 255);
      const filled = floodFillPixels(
        imgData.data,
        docSize.width,
        docSize.height,
        pt.x,
        pt.y,
        rgba,
        settings.opacity,
        settings.tolerance,
        settings.contiguous,
        selection?.data ?? null,
      );
      if (filled > 0) {
        ctx.putImageData(imgData, 0, 0);
        redrawDisplay();
        setRenderVersion((v) => v + 1);
        pushHistory(t('pixelEditor.history.bucketFill'));
      }
      return;
    }

    // Text Stamp Tool
    if (effectiveTool === 'text' && activeLayer) {
      const text = settings.textValue.trim();
      if (!text) {
        flashStatus(t('pixelEditor.status.textEmpty'));
        return;
      }
      const overlay = createOffscreenCanvas(docSize.width, docSize.height);
      const octx = overlay.getContext('2d');
      if (octx) {
        octx.globalAlpha = settings.opacity / 100;
        octx.fillStyle = fgColor;
        const style = `${settings.fontItalic ? 'italic ' : ''}${settings.fontBold ? 'bold ' : ''}${settings.fontSize}px ${settings.fontFamily}`;
        octx.font = style;
        octx.textBaseline = 'middle';
        octx.fillText(text, pt.x, pt.y);
      }
      applyCanvasOntoLayerWithMask(activeLayer, overlay, selection?.data ?? null);
      redrawDisplay();
      setRenderVersion((v) => v + 1);
      pushHistory(t('pixelEditor.history.text', { text: text.slice(0, 16) }));
      return;
    }

    // Drawing tools: load active layer ImageData once for smooth 60fps stroke
    let strokeImageData: ImageData | null = null;
    if (isDrawingTool(effectiveTool) && activeLayer) {
      const ctx = activeLayer.canvas.getContext('2d');
      if (ctx) {
        strokeImageData = ctx.getImageData(0, 0, docSize.width, docSize.height);
        applyStrokeSegment(effectiveTool, pt, pt, strokeImageData);
        ctx.putImageData(strokeImageData, 0, 0);
        redrawDisplay();
      }
    }

    // Move tool: snapshot active layer before dragging
    let moveSnapshotCanvas: HTMLCanvasElement | null = null;
    if (effectiveTool === 'move' && activeLayer) {
      moveSnapshotCanvas = createOffscreenCanvas(docSize.width, docSize.height);
      moveSnapshotCanvas.getContext('2d')?.drawImage(activeLayer.canvas, 0, 0);
    }

    interactionRef.current = {
      active: true,
      pointerId: e.pointerId,
      tool: effectiveTool,
      startDoc: pt,
      lastDoc: pt,
      startClient: { x: e.clientX, y: e.clientY },
      startPan: { ...pan },
      shiftKey: e.shiftKey,
      altKey: e.altKey,
      lassoPoints: [pt],
      strokeImageData,
      moveSnapshotCanvas,
      previewShapeEnd: pt,
      dirty: isDrawingTool(effectiveTool),
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const pt = clientToDocPoint(e.clientX, e.clientY);
    setCursorPos({ x: Math.floor(pt.x), y: Math.floor(pt.y) });

    const inter = interactionRef.current;
    if (!inter || !inter.active) return;

    if (inter.tool === 'hand') {
      setPan({
        x: inter.startPan.x + (e.clientX - inter.startClient.x),
        y: inter.startPan.y + (e.clientY - inter.startClient.y),
      });
      return;
    }

    if (isDrawingTool(inter.tool) && inter.strokeImageData && activeLayer) {
      applyStrokeSegment(inter.tool, inter.lastDoc, pt, inter.strokeImageData);
      const ctx = activeLayer.canvas.getContext('2d');
      ctx?.putImageData(inter.strokeImageData, 0, 0);
      redrawDisplay();
      inter.lastDoc = pt;
      inter.dirty = true;
      return;
    }

    if (inter.tool === 'move' && inter.moveSnapshotCanvas && activeLayer) {
      const dx = pt.x - inter.startDoc.x;
      const dy = pt.y - inter.startDoc.y;
      const moved = translateLayerCanvas(inter.moveSnapshotCanvas, dx, dy);
      const ctx = activeLayer.canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, docSize.width, docSize.height);
        ctx.drawImage(moved, 0, 0);
      }
      redrawDisplay();
      inter.lastDoc = pt;
      inter.dirty = true;
      return;
    }

    if (inter.tool === 'select-lasso') {
      const last = inter.lassoPoints[inter.lassoPoints.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 2) {
        inter.lassoPoints.push(pt);
      }
      inter.lastDoc = pt;
      drawOverlay();
      return;
    }

    if (inter.tool === 'crop') {
      const x = Math.max(0, Math.min(inter.startDoc.x, pt.x));
      const y = Math.max(0, Math.min(inter.startDoc.y, pt.y));
      const x2 = Math.min(docSize.width, Math.max(inter.startDoc.x, pt.x));
      const y2 = Math.min(docSize.height, Math.max(inter.startDoc.y, pt.y));
      setCropRect({ x: Math.floor(x), y: Math.floor(y), width: Math.max(1, Math.round(x2 - x)), height: Math.max(1, Math.round(y2 - y)) });
      inter.lastDoc = pt;
      return;
    }

    // Shift-constrain squares, circles, and 45° lines
    let constrained = pt;
    if (e.shiftKey && (isShapeTool(inter.tool) || inter.tool === 'select-rect' || inter.tool === 'select-ellipse')) {
      const dx = pt.x - inter.startDoc.x;
      const dy = pt.y - inter.startDoc.y;
      if (inter.tool === 'line') {
        const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
        const len = Math.hypot(dx, dy);
        constrained = {
          x: inter.startDoc.x + Math.cos(angle) * len,
          y: inter.startDoc.y + Math.sin(angle) * len,
        };
      } else {
        const side = Math.max(Math.abs(dx), Math.abs(dy));
        constrained = {
          x: inter.startDoc.x + Math.sign(dx || 1) * side,
          y: inter.startDoc.y + Math.sign(dy || 1) * side,
        };
      }
    }
    inter.previewShapeEnd = constrained;
    inter.lastDoc = constrained;
    drawOverlay();
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const inter = interactionRef.current;
    if (!inter || !inter.active) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const s = inter.startDoc;
    const end = inter.previewShapeEnd ?? inter.lastDoc;
    interactionRef.current = null;

    if (inter.tool === 'hand') return;

    if (isDrawingTool(inter.tool) || inter.tool === 'move') {
      if (inter.dirty) {
        setRenderVersion((v) => v + 1);
        const match = TOOLS.find((item) => item.id === inter.tool);
        const label = match ? t(match.labelKey) : t('pixelEditor.history.draw');
        pushHistory(label);
      }
      return;
    }

    if (inter.tool === 'select-rect' || inter.tool === 'select-ellipse') {
      const w = Math.abs(end.x - s.x);
      const h = Math.abs(end.y - s.y);
      if (w < 2 && h < 2) {
        setSelection(null);
      } else {
        const rect: Rect = { x: Math.min(s.x, end.x), y: Math.min(s.y, end.y), width: w, height: h };
        const incoming =
          inter.tool === 'select-rect'
            ? createRectMask(docSize.width, docSize.height, rect)
            : createEllipseMask(docSize.width, docSize.height, rect);
        const mode = inter.shiftKey ? 'add' : inter.altKey ? 'subtract' : settings.selectionMode;
        setSelection(combineMasks(selection, incoming, mode));
      }
      drawOverlay();
      return;
    }

    if (inter.tool === 'select-lasso') {
      if (inter.lassoPoints.length >= 3) {
        const incoming = createLassoMask(docSize.width, docSize.height, inter.lassoPoints);
        const mode = inter.shiftKey ? 'add' : inter.altKey ? 'subtract' : settings.selectionMode;
        setSelection(combineMasks(selection, incoming, mode));
      }
      drawOverlay();
      return;
    }

    if (inter.tool === 'gradient' && activeLayer) {
      const overlay = createOffscreenCanvas(docSize.width, docSize.height);
      const octx = overlay.getContext('2d');
      if (octx) {
        octx.globalAlpha = settings.opacity / 100;
        const dist = Math.max(1, Math.hypot(end.x - s.x, end.y - s.y));
        const grad =
          settings.gradientKind === 'radial'
            ? octx.createRadialGradient(s.x, s.y, 0, s.x, s.y, dist)
            : octx.createLinearGradient(s.x, s.y, end.x, end.y);
        grad.addColorStop(0, fgColor);
        grad.addColorStop(1, bgColor);
        octx.fillStyle = grad;
        octx.fillRect(0, 0, docSize.width, docSize.height);
      }
      applyCanvasOntoLayerWithMask(activeLayer, overlay, selection?.data ?? null);
      redrawDisplay();
      setRenderVersion((v) => v + 1);
      pushHistory(t('pixelEditor.history.gradientFill'));
      drawOverlay();
      return;
    }

    if (isShapeTool(inter.tool) && activeLayer) {
      const overlay = createOffscreenCanvas(docSize.width, docSize.height);
      const octx = overlay.getContext('2d');
      if (octx) {
        octx.globalAlpha = settings.opacity / 100;
        octx.fillStyle = fgColor;
        octx.strokeStyle = settings.shapeMode === 'both' ? bgColor : fgColor;
        octx.lineWidth = settings.strokeWidth;
        octx.lineCap = 'round';
        octx.lineJoin = 'round';
        if (inter.tool === 'line') {
          octx.strokeStyle = fgColor;
          octx.beginPath();
          octx.moveTo(s.x, s.y);
          octx.lineTo(end.x, end.y);
          octx.stroke();
        } else if (inter.tool === 'rect') {
          drawRoundedRectPath(octx, s.x, s.y, end.x - s.x, end.y - s.y, settings.cornerRadius);
          if (settings.shapeMode !== 'stroke') octx.fill();
          if (settings.shapeMode !== 'fill') octx.stroke();
        } else if (inter.tool === 'ellipse') {
          octx.beginPath();
          octx.ellipse(
            (s.x + end.x) / 2,
            (s.y + end.y) / 2,
            Math.max(1, Math.abs(end.x - s.x) / 2),
            Math.max(1, Math.abs(end.y - s.y) / 2),
            0,
            0,
            Math.PI * 2,
          );
          if (settings.shapeMode !== 'stroke') octx.fill();
          if (settings.shapeMode !== 'fill') octx.stroke();
        } else if (inter.tool === 'polygon') {
          const verts = buildPolygonVertices(
            (s.x + end.x) / 2,
            (s.y + end.y) / 2,
            Math.max(1, Math.abs(end.x - s.x) / 2),
            Math.max(1, Math.abs(end.y - s.y) / 2),
            settings.polygonSides,
            settings.polygonStar,
          );
          if (verts.length > 0) {
            octx.beginPath();
            octx.moveTo(verts[0].x, verts[0].y);
            for (let i = 1; i < verts.length; i++) octx.lineTo(verts[i].x, verts[i].y);
            octx.closePath();
            if (settings.shapeMode !== 'stroke') octx.fill();
            if (settings.shapeMode !== 'fill') octx.stroke();
          }
        }
      }
      applyCanvasOntoLayerWithMask(activeLayer, overlay, selection?.data ?? null);
      redrawDisplay();
      setRenderVersion((v) => v + 1);
      const match = TOOLS.find((item) => item.id === inter.tool);
      pushHistory(match ? t(match.labelKey) : t('pixelEditor.history.shape'));
      drawOverlay();
    }
  };

  const selectionBounds = useMemo(() => getMaskBounds(selection), [selection]);
  const cycleSymmetry = () => {
    const idx = SYMMETRY_OPTIONS.findIndex((o) => o.value === settings.symmetry);
    const nextOpt = SYMMETRY_OPTIONS[(idx + 1) % SYMMETRY_OPTIONS.length];
    setSettings((s) => ({ ...s, symmetry: nextOpt.value }));
    flashStatus(t('pixelEditor.status.symmetry', { mode: t(nextOpt.labelKey) }));
  };

  const canvasCursor =
    activeTool === 'hand'
      ? 'cursor-grab'
      : activeTool === 'move'
        ? 'cursor-move'
        : activeTool === 'text'
          ? 'cursor-text'
          : 'cursor-crosshair';

  const showContextOptions =
    optionsOpen ||
    activeTool === 'text' ||
    activeTool === 'crop' ||
    activeTool === 'bucket' ||
    activeTool === 'gradient' ||
    isShapeTool(activeTool) ||
    selection !== null;

  const visibleLruTools = useMemo(
    () => lruTools.slice(0, LRU_VISIBLE_COUNT),
    [lruTools],
  );

  const studioContent = (
    <div
      data-testid="pixel-studio-root"
      className={
        fullscreen
          ? 'flex flex-1 min-h-0 flex-col gap-0 overflow-hidden'
          : 'flex flex-col gap-0'
      }
    >
      <ErrorBanner error={error} onDismiss={() => setError(null)} />

      {/* Single Unified Borderless Top Panel: Undo/Redo + Color Choice + LRU Tools (+ collapsible Tool Options) */}
      <div
        ref={topPanelRef}
        data-testid="pixel-top-panel"
        role="toolbar"
        aria-label={t('pixelEditor.toolbar.ariaLabel')}
        className={`relative flex flex-col bg-surface-card ${
          fullscreen ? 'shrink-0 pt-[env(safe-area-inset-top)]' : ''
        }`}
      >
        <div className="flex items-center gap-1.5 px-2 py-1.5">
          {/* Undo / Redo */}
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={handleUndo}
              disabled={!historyState.canUndo}
              title={t('pixelEditor.toolbar.undoTitle')}
              aria-label={t('pixelEditor.toolbar.undo')}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-text-primary transition-colors hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-35"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={!historyState.canRedo}
              title={t('pixelEditor.toolbar.redoTitle')}
              aria-label={t('pixelEditor.toolbar.redo')}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-text-primary transition-colors hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-35"
            >
              <Redo2 className="h-4 w-4" />
            </button>
          </div>

          {/* Color Choice */}
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setAllToolsOpen(false);
                setImageMenuOpen(false);
                setColorPickerOpen((o) => !o);
              }}
              aria-expanded={colorPickerOpen}
              aria-label={t('pixelEditor.toolbar.colorPickerAria', { fg: fgColor, bg: bgColor })}
              title={t('pixelEditor.toolbar.colorPickerTitle')}
              className={`relative h-9 w-9 shrink-0 rounded-lg bg-surface-subtle/70 p-0.5 transition-colors hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                colorPickerOpen ? 'ring-2 ring-accent' : ''
              }`}
            >
              <span
                className="absolute bottom-1 right-1 h-4 w-4 rounded-sm shadow-xs"
                style={{ backgroundColor: bgColor }}
              />
              <span
                className="absolute left-1 top-1 h-5 w-5 rounded-sm shadow-sm ring-2 ring-surface-card"
                style={{ backgroundColor: fgColor }}
              />
            </button>
            <button
              type="button"
              onClick={() => {
                setFgColor(bgColor);
                setBgColor(fgColor);
              }}
              title={t('pixelEditor.toolbar.swapColorsTitle')}
              aria-label={t('pixelEditor.toolbar.swapColors')}
              className="inline-flex h-8 w-7 shrink-0 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-surface-subtle hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
            </button>
            <div
              aria-label={t('pixelEditor.toolbar.quickColorSwatchesAria')}
              className="hidden items-center gap-1 xl:flex"
            >
              {QUICK_COLORS.slice(0, 8).map((hex) => {
                const activeHex = (colorSlot === 'fg' ? fgColor : bgColor).toUpperCase();
                const isSelected = activeHex === hex;
                return (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => {
                      if (colorSlot === 'fg') setFgColor(hex);
                      else setBgColor(hex);
                    }}
                    aria-label={t('pixelEditor.toolbar.quickColorAria', { hex })}
                    title={
                      colorSlot === 'fg'
                        ? t('pixelEditor.toolbar.setPrimaryColorTo', { hex })
                        : t('pixelEditor.toolbar.setSecondaryColorTo', { hex })
                    }
                    className={`h-5 w-5 rounded-full transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      isSelected ? 'ring-2 ring-accent ring-offset-1 ring-offset-surface-card' : ''
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                );
              })}
            </div>
          </div>

          {/* LRU Tools Strip */}
          <div
            data-testid="pixel-lru-tools"
            className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto"
          >
            {visibleLruTools.map((id) => {
              const meta = TOOLS_BY_ID[id];
              if (!meta) return null;
              const { labelKey, shortcut, Icon } = meta;
              const label = t(labelKey);
              const active = activeTool === id;
              return (
                <button
                  key={id}
                  type="button"
                  data-tool-id={id}
                  onClick={() => selectTool(id)}
                  aria-pressed={active}
                  aria-label={label}
                  title={
                    shortcut
                      ? t('pixelEditor.toolbar.toolShortcutTitle', { label, shortcut })
                      : label
                  }
                  className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    active
                      ? 'bg-accent text-accent-foreground shadow-xs'
                      : 'text-text-primary hover:bg-surface-subtle'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </button>
              );
            })}
          </div>

          {/* All Tools & Tool Options toggles */}
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setColorPickerOpen(false);
                setImageMenuOpen(false);
                setAllToolsOpen((o) => !o);
              }}
              aria-expanded={allToolsOpen}
              aria-label={t('pixelEditor.toolbar.allToolsAria')}
              title={t('pixelEditor.toolbar.allToolsTitle')}
              className={`inline-flex h-9 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                allToolsOpen
                  ? 'bg-accent-soft text-accent'
                  : 'bg-surface-subtle/70 text-text-primary hover:bg-surface-subtle'
              }`}
            >
              <LayoutGrid className="h-4 w-4" />
              <span className="hidden sm:inline">{t('pixelEditor.toolbar.allToolsLabel')}</span>
              <ChevronDown className={`h-3 w-3 transition-transform ${allToolsOpen ? 'rotate-180' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => setOptionsOpen((o) => !o)}
              aria-expanded={showContextOptions}
              aria-label={t('pixelEditor.toolbar.toolOptionsAria')}
              title={t('pixelEditor.toolbar.toolOptionsTitle')}
              className={`inline-flex h-9 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                showContextOptions
                  ? 'bg-accent-soft text-accent'
                  : 'bg-surface-subtle/70 text-text-primary hover:bg-surface-subtle'
              }`}
            >
              <Settings2 className="h-4 w-4" />
              {isDrawingTool(activeTool) && (
                <span className="hidden font-mono text-[11px] sm:inline">{settings.size}px</span>
              )}
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={
                fullscreen
                  ? t('pixelEditor.toolbar.exitFullscreen')
                  : t('pixelEditor.toolbar.fullscreen')
              }
              aria-pressed={fullscreen}
              title={
                fullscreen
                  ? t('pixelEditor.toolbar.exitFullscreenTitle')
                  : t('pixelEditor.toolbar.enterFullscreenTitle')
              }
              className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                fullscreen
                  ? 'bg-accent-soft text-accent'
                  : 'bg-surface-subtle/70 text-text-primary hover:bg-surface-subtle'
              }`}
            >
              {fullscreen ? (
                <Minimize className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Maximize className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Floating Full Color Picker Popover */}
        {colorPickerOpen && (
          <div className="absolute left-2 top-full z-40 mt-1">
            <ColorPickerPopover
              fgColor={fgColor}
              bgColor={bgColor}
              activeSlot={colorSlot}
              onChangeSlot={setColorSlot}
              onChangeFg={setFgColor}
              onChangeBg={setBgColor}
              onSwap={() => {
                setFgColor(bgColor);
                setBgColor(fgColor);
              }}
              onReset={() => {
                setFgColor('#000000');
                setBgColor('#FFFFFF');
              }}
              onClose={() => setColorPickerOpen(false)}
            />
          </div>
        )}

        {/* Floating All Tools Popover */}
        {allToolsOpen && (
          <div
            role="dialog"
            aria-label={t('pixelEditor.toolbar.allToolsDialogAria')}
            className="absolute right-2 top-full z-40 mt-1 w-80 max-w-[calc(100vw-1rem)] rounded-2xl bg-surface-card p-3 shadow-2xl ring-1 ring-border-default/60"
          >
            <div className="flex flex-col gap-2.5">
              {TOOL_GROUPS.map(({ group, labelKey: groupLabelKey }) => {
                const items = TOOLS.filter((item) => item.group === group);
                return (
                  <div key={group} className="flex flex-col gap-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                      {t(groupLabelKey)}
                    </span>
                    <div className="grid grid-cols-2 gap-1">
                      {items.map(({ id, labelKey, shortcut, Icon }) => {
                        const active = activeTool === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => selectTool(id)}
                            aria-pressed={active}
                            className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                              active
                                ? 'bg-accent text-accent-foreground'
                                : 'bg-surface-subtle/50 text-text-primary hover:bg-surface-subtle'
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5 shrink-0" />
                            <span className="min-w-0 flex-1 truncate">{t(labelKey)}</span>
                            {shortcut && (
                              <span
                                className={`font-mono text-[10px] ${
                                  active ? 'text-accent-foreground/80' : 'text-text-muted'
                                }`}
                              >
                                {shortcut}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Integrated Borderless Context-Sensitive Tool Options Strip */}
        {showContextOptions && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 bg-surface-subtle/50 px-2.5 py-1.5 text-xs">
            <span className="font-semibold text-accent">
              {TOOLS_BY_ID[activeTool] ? t(TOOLS_BY_ID[activeTool].labelKey) : ''}
            </span>

            {/* Drawing / Painting options */}
            {isDrawingTool(activeTool) && (
              <>
                <label className="inline-flex items-center gap-2 text-text-muted">
                  {t('pixelEditor.options.size')}
                  <input
                    type="range"
                    aria-label={t('pixelEditor.options.brushSizeAria')}
                    min={1}
                    max={160}
                    value={settings.size}
                    onChange={(e) => setSettings((s) => ({ ...s, size: Number(e.target.value) }))}
                    className="w-24 accent-accent"
                  />
                  <span className="w-9 font-mono text-text-primary">{settings.size}px</span>
                </label>
                <label className="inline-flex items-center gap-2 text-text-muted">
                  {t('pixelEditor.options.opacity')}
                  <input
                    type="range"
                    aria-label={t('pixelEditor.options.toolOpacityAria')}
                    min={1}
                    max={100}
                    value={settings.opacity}
                    onChange={(e) => setSettings((s) => ({ ...s, opacity: Number(e.target.value) }))}
                    className="w-20 accent-accent"
                  />
                  <span className="w-9 font-mono text-text-primary">{settings.opacity}%</span>
                </label>
                {(activeTool === 'brush' || activeTool === 'eraser') && (
                  <label className="inline-flex items-center gap-2 text-text-muted">
                    {t('pixelEditor.options.hardness')}
                    <input
                      type="range"
                      aria-label={t('pixelEditor.options.brushHardnessAria')}
                      min={0}
                      max={100}
                      value={settings.hardness}
                      onChange={(e) => setSettings((s) => ({ ...s, hardness: Number(e.target.value) }))}
                      className="w-20 accent-accent"
                    />
                    <span className="w-9 font-mono text-text-primary">{settings.hardness}%</span>
                  </label>
                )}
                {activeTool === 'marker' && (
                  <label className="inline-flex items-center gap-2 text-text-muted">
                    {t('pixelEditor.options.angle')}
                    <input
                      type="range"
                      min={0}
                      max={180}
                      value={settings.markerAngle}
                      onChange={(e) =>
                        setSettings((s) => ({ ...s, markerAngle: Number(e.target.value) }))
                      }
                      className="w-20 accent-accent"
                    />
                    <span className="w-8 font-mono text-text-primary">{settings.markerAngle}°</span>
                  </label>
                )}
                {activeTool === 'spray' && (
                  <label className="inline-flex items-center gap-2 text-text-muted">
                    {t('pixelEditor.options.density')}
                    <input
                      type="range"
                      min={10}
                      max={100}
                      value={settings.sprayDensity}
                      onChange={(e) =>
                        setSettings((s) => ({ ...s, sprayDensity: Number(e.target.value) }))
                      }
                      className="w-20 accent-accent"
                    />
                    <span className="w-9 font-mono text-text-primary">{settings.sprayDensity}%</span>
                  </label>
                )}
                {activeTool === 'smudge' && (
                  <label className="inline-flex items-center gap-2 text-text-muted">
                    {t('pixelEditor.options.strength')}
                    <input
                      type="range"
                      min={10}
                      max={95}
                      value={settings.smudgeStrength}
                      onChange={(e) =>
                        setSettings((s) => ({ ...s, smudgeStrength: Number(e.target.value) }))
                      }
                      className="w-20 accent-accent"
                    />
                    <span className="w-9 font-mono text-text-primary">{settings.smudgeStrength}%</span>
                  </label>
                )}
                <label className="inline-flex items-center gap-1.5 text-text-muted">
                  {t('pixelEditor.options.symmetry')}
                  <select
                    aria-label={t('pixelEditor.options.symmetryModeAria')}
                    value={settings.symmetry}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, symmetry: e.target.value as SymmetryMode }))
                    }
                    className="min-h-7 rounded-md bg-surface-card px-2 text-xs text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    {SYMMETRY_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {t(o.labelKey)}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}

            {/* Bucket & Magic Wand options */}
            {(activeTool === 'bucket' || activeTool === 'select-wand') && (
              <>
                <label className="inline-flex items-center gap-2 text-text-muted">
                  {t('pixelEditor.options.tolerance')}
                  <input
                    type="range"
                    aria-label={t('pixelEditor.options.colorToleranceAria')}
                    min={0}
                    max={200}
                    value={settings.tolerance}
                    onChange={(e) => setSettings((s) => ({ ...s, tolerance: Number(e.target.value) }))}
                    className="w-24 accent-accent"
                  />
                  <span className="w-7 font-mono text-text-primary">{settings.tolerance}</span>
                </label>
                <label className="inline-flex items-center gap-1.5 text-text-primary">
                  <input
                    type="checkbox"
                    checked={settings.contiguous}
                    onChange={(e) => setSettings((s) => ({ ...s, contiguous: e.target.checked }))}
                    className="accent-accent"
                  />
                  {t('pixelEditor.options.contiguous')}
                </label>
              </>
            )}

            {/* Selection options & actions */}
            {(isSelectionTool(activeTool) || selection) && (
              <div className="flex flex-wrap items-center gap-1">
                {isSelectionTool(activeTool) && (
                  <div className="inline-flex rounded-md bg-surface-card p-0.5">
                    {(['replace', 'add', 'subtract'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setSettings((s) => ({ ...s, selectionMode: m }))}
                        className={`rounded-sm px-2 py-0.5 capitalize ${
                          settings.selectionMode === m
                            ? 'bg-accent text-accent-foreground'
                            : 'text-text-muted hover:text-text-primary'
                        }`}
                      >
                        {t(`pixelEditor.selectionModes.${m}`)}
                      </button>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  onClick={handleSelectAll}
                  className="rounded-md bg-surface-card px-2 py-1 text-text-primary hover:bg-surface-subtle"
                >
                  {t('pixelEditor.options.all')}
                </button>
                {selection && (
                  <>
                    <button
                      type="button"
                      onClick={handleDeselect}
                      className="rounded-md bg-surface-card px-2 py-1 text-text-primary hover:bg-surface-subtle"
                    >
                      {t('pixelEditor.options.deselect')}
                    </button>
                    <button
                      type="button"
                      onClick={handleInvertSelection}
                      className="rounded-md bg-surface-card px-2 py-1 text-text-primary hover:bg-surface-subtle"
                    >
                      {t('pixelEditor.options.invert')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopySelection(false)}
                      title={t('pixelEditor.options.copyTitle')}
                      className="inline-flex items-center gap-1 rounded-md bg-surface-card px-2 py-1 text-text-primary hover:bg-surface-subtle"
                    >
                      <Copy className="h-3 w-3" />
                      {t('pixelEditor.options.copy')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopySelection(true)}
                      title={t('pixelEditor.options.cutTitle')}
                      className="inline-flex items-center gap-1 rounded-md bg-surface-card px-2 py-1 text-text-primary hover:bg-surface-subtle"
                    >
                      <Scissors className="h-3 w-3" />
                      {t('pixelEditor.options.cut')}
                    </button>
                    <button
                      type="button"
                      onClick={handleClearSelection}
                      title={t('pixelEditor.options.clearTitle')}
                      className="inline-flex items-center gap-1 rounded-md bg-surface-card px-2 py-1 text-status-danger hover:bg-surface-subtle"
                    >
                      <Trash2 className="h-3 w-3" />
                      {t('pixelEditor.options.clear')}
                    </button>
                    <button
                      type="button"
                      onClick={handleCropToSelection}
                      className="inline-flex items-center gap-1 rounded-md bg-accent-soft px-2 py-1 font-medium text-accent hover:opacity-90"
                    >
                      <Crop className="h-3 w-3" />
                      {t('pixelEditor.options.crop')}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={handlePasteAsLayer}
                  title={t('pixelEditor.options.pasteTitle')}
                  className="inline-flex items-center gap-1 rounded-md bg-surface-card px-2 py-1 text-text-primary hover:bg-surface-subtle"
                >
                  <ClipboardPaste className="h-3 w-3" />
                  {t('pixelEditor.options.paste')}
                </button>
              </div>
            )}

            {/* Gradient options */}
            {activeTool === 'gradient' && (
              <div className="flex items-center gap-2">
                {(['linear', 'radial'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setSettings((s) => ({ ...s, gradientKind: k }))}
                    className={`rounded-md px-2.5 py-1 capitalize ${
                      settings.gradientKind === k
                        ? 'bg-accent-soft text-accent'
                        : 'bg-surface-card text-text-primary hover:bg-surface-subtle'
                    }`}
                  >
                    {t(`pixelEditor.gradientKinds.${k}`)}
                  </button>
                ))}
                <span className="text-text-muted">{t('pixelEditor.options.gradientHint')}</span>
              </div>
            )}

            {/* Shape options */}
            {isShapeTool(activeTool) && (
              <>
                {activeTool !== 'line' && (
                  <div className="inline-flex rounded-md bg-surface-card p-0.5">
                    {(['fill', 'stroke', 'both'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setSettings((s) => ({ ...s, shapeMode: m }))}
                        className={`rounded-sm px-2 py-0.5 capitalize ${
                          settings.shapeMode === m
                            ? 'bg-accent text-accent-foreground'
                            : 'text-text-muted hover:text-text-primary'
                        }`}
                      >
                        {t(`pixelEditor.shapeModes.${m}`)}
                      </button>
                    ))}
                  </div>
                )}
                <label className="inline-flex items-center gap-1.5 text-text-muted">
                  {t('pixelEditor.options.stroke')}
                  <input
                    type="range"
                    min={1}
                    max={48}
                    value={settings.strokeWidth}
                    onChange={(e) => setSettings((s) => ({ ...s, strokeWidth: Number(e.target.value) }))}
                    className="w-20 accent-accent"
                  />
                  <span className="w-8 font-mono text-text-primary">{settings.strokeWidth}px</span>
                </label>
                {activeTool === 'rect' && (
                  <label className="inline-flex items-center gap-1.5 text-text-muted">
                    {t('pixelEditor.options.radius')}
                    <input
                      type="range"
                      min={0}
                      max={64}
                      value={settings.cornerRadius}
                      onChange={(e) =>
                        setSettings((s) => ({ ...s, cornerRadius: Number(e.target.value) }))
                      }
                      className="w-16 accent-accent"
                    />
                    <span className="w-7 font-mono text-text-primary">{settings.cornerRadius}</span>
                  </label>
                )}
                {activeTool === 'polygon' && (
                  <>
                    <label className="inline-flex items-center gap-1.5 text-text-muted">
                      {t('pixelEditor.options.sides')}
                      <input
                        type="number"
                        min={3}
                        max={12}
                        value={settings.polygonSides}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            polygonSides: Math.max(3, Math.min(12, Number(e.target.value) || 5)),
                          }))
                        }
                        className="w-14 rounded-md bg-surface-card px-2 py-0.5 font-mono text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      />
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-text-primary">
                      <input
                        type="checkbox"
                        checked={settings.polygonStar}
                        onChange={(e) => setSettings((s) => ({ ...s, polygonStar: e.target.checked }))}
                        className="accent-accent"
                      />
                      {t('pixelEditor.options.star')}
                    </label>
                  </>
                )}
              </>
            )}

            {/* Text options */}
            {activeTool === 'text' && (
              <>
                <input
                  type="text"
                  aria-label={t('pixelEditor.options.textAria')}
                  value={settings.textValue}
                  onChange={(e) => setSettings((s) => ({ ...s, textValue: e.target.value }))}
                  placeholder={t('pixelEditor.options.textPlaceholder')}
                  className="min-h-7 w-40 rounded-md bg-surface-card px-2.5 text-xs text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                />
                <label className="inline-flex items-center gap-1.5 text-text-muted">
                  {t('pixelEditor.options.size')}
                  <input
                    type="number"
                    min={8}
                    max={200}
                    value={settings.fontSize}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        fontSize: Math.max(8, Math.min(200, Number(e.target.value) || 24)),
                      }))
                    }
                    className="w-16 rounded-md bg-surface-card px-2 py-0.5 font-mono text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  />
                </label>
                <button
                  type="button"
                  aria-pressed={settings.fontBold}
                  onClick={() => setSettings((s) => ({ ...s, fontBold: !s.fontBold }))}
                  className={`rounded-md px-2 py-0.5 font-bold ${
                    settings.fontBold
                      ? 'bg-accent-soft text-accent'
                      : 'bg-surface-card text-text-primary hover:bg-surface-subtle'
                  }`}
                >
                  {t('pixelEditor.options.bold')}
                </button>
                <button
                  type="button"
                  aria-pressed={settings.fontItalic}
                  onClick={() => setSettings((s) => ({ ...s, fontItalic: !s.fontItalic }))}
                  className={`rounded-md px-2 py-0.5 italic ${
                    settings.fontItalic
                      ? 'bg-accent-soft text-accent'
                      : 'bg-surface-card text-text-primary hover:bg-surface-subtle'
                  }`}
                >
                  {t('pixelEditor.options.italic')}
                </button>
                <span className="text-text-muted">{t('pixelEditor.options.textHint')}</span>
              </>
            )}

            {/* Crop confirmation */}
            {activeTool === 'crop' && (
              <div className="flex items-center gap-2">
                {cropRect ? (
                  <>
                    <span className="font-mono text-text-primary">
                      {t('pixelEditor.options.cropDimensions', {
                        width: cropRect.width,
                        height: cropRect.height,
                      })}
                    </span>
                    <button
                      type="button"
                      onClick={() => applyCropRect(cropRect)}
                      className="rounded-md bg-accent px-2.5 py-1 font-semibold text-accent-foreground"
                    >
                      {t('pixelEditor.options.applyCrop')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCropRect(null)}
                      className="rounded-md bg-surface-card px-2.5 py-1 text-text-primary hover:bg-surface-subtle"
                    >
                      {t('pixelEditor.options.cancel')}
                    </button>
                  </>
                ) : (
                  <span className="text-text-muted">{t('pixelEditor.options.cropHint')}</span>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Borderless Drawing Pane: Canvas Stage + Docked Layers Panel */}
      <div
        data-testid="pixel-drawing-pane"
        className={
          fullscreen
            ? 'relative flex flex-1 min-h-0 flex-col gap-0 overflow-hidden lg:flex-row'
            : 'relative flex flex-col gap-0 lg:flex-row'
        }
      >
        {/* Interactive Pixel Canvas Viewport */}
        <div
          data-testid="pixel-canvas-stage"
          className={
            fullscreen
              ? 'relative flex flex-1 min-h-0 flex-col overflow-hidden bg-zinc-900/95'
              : 'relative flex min-h-[55vh] flex-1 flex-col overflow-hidden bg-zinc-900/95 lg:min-h-[66vh]'
          }
        >
          <div
            ref={viewportRef}
            data-testid="pixel-canvas-viewport"
            onPointerDown={(e) => {
              if (e.target !== e.currentTarget) return;
              if (e.button !== 0 && e.pointerType === 'mouse') return;
              e.currentTarget.setPointerCapture?.(e.pointerId);
              setColorPickerOpen(false);
              setFloatingColorPickerOpen(false);
              viewportPanRef.current = {
                pointerId: e.pointerId,
                startClient: { x: e.clientX, y: e.clientY },
                startPan: { ...pan },
              };
            }}
            onPointerMove={(e) => {
              const vpPan = viewportPanRef.current;
              if (!vpPan || vpPan.pointerId !== e.pointerId) return;
              setPan({
                x: vpPan.startPan.x + (e.clientX - vpPan.startClient.x),
                y: vpPan.startPan.y + (e.clientY - vpPan.startClient.y),
              });
            }}
            onPointerUp={(e) => {
              if (viewportPanRef.current?.pointerId === e.pointerId) {
                viewportPanRef.current = null;
              }
            }}
            onPointerCancel={() => {
              viewportPanRef.current = null;
            }}
            onWheel={(e) => {
              if (e.ctrlKey || e.metaKey) {
                e.preventDefault();
                const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
                setZoom((z) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, +(z * factor).toFixed(2))));
              }
            }}
            style={{ touchAction: 'none' }}
            className="relative flex flex-1 cursor-grab items-center justify-center overflow-hidden p-8 select-none active:cursor-grabbing sm:p-12"
          >
            {/* Floating Sumo-Paint-style Right Quick Controls (Size, Symmetry, Opacity) */}
            {isDrawingTool(activeTool) && (
              <div
                aria-label={t('pixelEditor.floating.quickBrushControlsAria')}
                className="absolute right-1.5 top-1/2 z-20 flex -translate-y-1/2 flex-col items-center gap-2 rounded-xl bg-zinc-950/80 px-1 py-2.5 text-[10px] text-zinc-200 shadow-lg backdrop-blur-xs"
              >
                <span className="font-mono">{settings.size}</span>
                <input
                  type="range"
                  aria-label={t('pixelEditor.floating.quickBrushSizeAria')}
                  min={1}
                  max={120}
                  value={settings.size}
                  onChange={(e) => setSettings((s) => ({ ...s, size: Number(e.target.value) }))}
                  className="h-24 w-4 cursor-pointer accent-accent [writing-mode:vertical-lr] [direction:rtl]"
                />
                <button
                  type="button"
                  onClick={cycleSymmetry}
                  title={t('pixelEditor.floating.cycleSymmetryTitle', { mode: settings.symmetry })}
                  aria-label={t('pixelEditor.floating.cycleSymmetryAria')}
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-lg ${
                    settings.symmetry !== 'none'
                      ? 'bg-accent/25 text-accent'
                      : 'text-zinc-300 hover:bg-zinc-800/80'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                </button>
                <input
                  type="range"
                  aria-label={t('pixelEditor.floating.quickBrushOpacityAria')}
                  min={1}
                  max={100}
                  value={settings.opacity}
                  onChange={(e) => setSettings((s) => ({ ...s, opacity: Number(e.target.value) }))}
                  className="h-20 w-4 cursor-pointer accent-accent [writing-mode:vertical-lr] [direction:rtl]"
                />
                <span className="font-mono">{settings.opacity}%</span>
              </div>
            )}

            {/* Transformed Canvas Frame */}
            <div
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px)`,
                width: Math.max(1, Math.round(docSize.width * zoom)),
                height: Math.max(1, Math.round(docSize.height * zoom)),
              }}
              className="relative shrink-0 shadow-2xl bg-[repeating-conic-gradient(#d4d4d8_0%_25%,#ffffff_0%_50%)] bg-[length:16px_16px] dark:bg-[repeating-conic-gradient(#3f3f46_0%_25%,#27272a_0%_50%)]"
            >
              <canvas
                ref={displayCanvasRef}
                width={docSize.width}
                height={docSize.height}
                data-testid="pixel-editor-canvas"
                aria-label={t('pixelEditor.canvas.ariaLabel')}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={() => setCursorPos(null)}
                style={{
                  width: '100%',
                  height: '100%',
                  imageRendering: zoom >= 2 || activeTool === 'pencil' ? 'pixelated' : 'auto',
                  touchAction: 'none',
                }}
                className={`block ${canvasCursor}`}
              />
              <canvas
                ref={overlayCanvasRef}
                className="pointer-events-none absolute inset-0 h-full w-full"
              />
            </div>

            {/* Always-visible floating quick bar: Pan, Last Used Drawing Tool, Color Picker */}
            <div
              ref={floatingBarRef}
              data-testid="pixel-floating-bar"
              aria-label={t('pixelEditor.floating.quickDrawingBarAria')}
              className="absolute bottom-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 rounded-2xl border border-zinc-700/70 bg-zinc-950/85 p-1.5 shadow-xl backdrop-blur-xs"
            >
              {(() => {
                const lastDrawMeta = TOOLS_BY_ID[lastDrawingTool] ?? TOOLS_BY_ID.brush;
                const LastDrawIcon = lastDrawMeta.Icon;
                const lastDrawLabel = t(lastDrawMeta.labelKey);
                return (
                  <>
                    <button
                      type="button"
                      data-tool-id="hand"
                      aria-label={t('pixelEditor.floating.panToolAria')}
                      aria-pressed={activeTool === 'hand'}
                      title={t('pixelEditor.floating.panToolTitle')}
                      onClick={() => selectTool('hand')}
                      className={`inline-flex h-10 w-10 items-center justify-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                        activeTool === 'hand'
                          ? 'bg-accent text-accent-foreground shadow-xs'
                          : 'text-zinc-200 hover:bg-zinc-800'
                      }`}
                    >
                      <Hand className="h-4.5 w-4.5" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      data-tool-id={lastDrawMeta.id}
                      aria-label={t('pixelEditor.floating.lastDrawingToolAria', {
                        tool: lastDrawLabel,
                      })}
                      aria-pressed={activeTool === lastDrawMeta.id}
                      title={lastDrawLabel}
                      onClick={() => selectTool(lastDrawMeta.id)}
                      className={`inline-flex h-10 w-10 items-center justify-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                        activeTool === lastDrawMeta.id
                          ? 'bg-accent text-accent-foreground shadow-xs'
                          : 'text-zinc-200 hover:bg-zinc-800'
                      }`}
                    >
                      <LastDrawIcon className="h-4.5 w-4.5" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      aria-label={t('pixelEditor.floating.quickColorPickerAria', {
                        fg: fgColor,
                        bg: bgColor,
                      })}
                      aria-expanded={floatingColorPickerOpen}
                      title={t('pixelEditor.floating.quickColorPickerTitle')}
                      onClick={() => {
                        setColorPickerOpen(false);
                        setFloatingColorPickerOpen((o) => !o);
                      }}
                      className={`relative h-10 w-10 shrink-0 rounded-xl bg-zinc-900/90 p-1 transition-colors hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                        floatingColorPickerOpen ? 'ring-2 ring-accent' : ''
                      }`}
                    >
                      <span
                        className="absolute bottom-1.5 right-1.5 h-4 w-4 rounded-sm shadow-xs"
                        style={{ backgroundColor: bgColor }}
                      />
                      <span
                        className="absolute left-1.5 top-1.5 h-5 w-5 rounded-sm shadow-sm ring-2 ring-zinc-950"
                        style={{ backgroundColor: fgColor }}
                      />
                    </button>
                  </>
                );
              })()}

              {floatingColorPickerOpen && (
                <div className="absolute bottom-full left-1/2 z-40 mb-2 -translate-x-1/2">
                  <ColorPickerPopover
                    fgColor={fgColor}
                    bgColor={bgColor}
                    activeSlot={colorSlot}
                    onChangeSlot={setColorSlot}
                    onChangeFg={setFgColor}
                    onChangeBg={setBgColor}
                    onSwap={() => {
                      setFgColor(bgColor);
                      setBgColor(fgColor);
                    }}
                    onReset={() => {
                      setFgColor('#000000');
                      setBgColor('#FFFFFF');
                    }}
                    onClose={() => setFloatingColorPickerOpen(false)}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Integrated Borderless Canvas Status & View Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-zinc-950/90 px-2.5 py-1 font-mono text-[11px] text-zinc-300">
            <div className="flex flex-wrap items-center gap-3">
              <span>
                {t('pixelEditor.statusBar.dimensions', {
                  width: docSize.width,
                  height: docSize.height,
                })}
              </span>
              <span>
                {cursorPos
                  ? t('pixelEditor.statusBar.cursor', { x: cursorPos.x, y: cursorPos.y })
                  : t('pixelEditor.statusBar.cursorEmpty')}
              </span>
              {activeLayer && (
                <span className="hidden text-zinc-400 sm:inline">
                  {t('pixelEditor.statusBar.layer')}{' '}
                  <strong className="text-zinc-100">{activeLayer.name}</strong>
                </span>
              )}
              {selectionBounds && (
                <span className="text-accent">
                  {t('pixelEditor.statusBar.selection', {
                    width: selectionBounds.width,
                    height: selectionBounds.height,
                  })}
                </span>
              )}
              {statusMessage && <span className="text-accent">{statusMessage}</span>}
            </div>

            <div className="flex items-center gap-0.5">
              <button
                type="button"
                disabled={zoom <= MIN_ZOOM}
                onClick={() => setZoom((z) => Math.max(MIN_ZOOM, +(z / 1.25).toFixed(2)))}
                title={t('pixelEditor.statusBar.zoomOutTitle')}
                aria-label={t('pixelEditor.statusBar.zoomOut')}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-40"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => fitCanvasToViewport()}
                title={t('pixelEditor.statusBar.fitTitle')}
                className="inline-flex h-7 items-center gap-1 rounded-md px-1.5 tabular-nums text-zinc-200 hover:bg-zinc-800"
              >
                <Maximize2 className="h-3 w-3 text-zinc-400" />
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                disabled={zoom >= MAX_ZOOM}
                onClick={() => setZoom((z) => Math.min(MAX_ZOOM, +(z * 1.25).toFixed(2)))}
                title={t('pixelEditor.statusBar.zoomInTitle')}
                aria-label={t('pixelEditor.statusBar.zoomIn')}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-40"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setShowPixelGrid((v) => !v)}
                aria-pressed={showPixelGrid}
                title={t('pixelEditor.statusBar.pixelGridTitle')}
                aria-label={t('pixelEditor.statusBar.pixelGridAria')}
                className={`inline-flex h-7 w-7 items-center justify-center rounded-md ${
                  showPixelGrid ? 'bg-accent/25 text-accent' : 'text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                <Grid3x3 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setLayersOpen((v) => !v)}
                aria-pressed={layersOpen}
                title={t('pixelEditor.statusBar.layersTitle')}
                className={`inline-flex h-7 items-center gap-1 rounded-md px-2 font-sans text-xs font-medium ${
                  layersOpen ? 'bg-accent/25 text-accent' : 'text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                <LayersIcon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t('pixelEditor.statusBar.layers')}</span>
                <span className="font-mono text-[10px]">({layers.length})</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right Layers Panel */}
        {layersOpen && (
          <div className="h-[320px] w-full lg:h-auto lg:w-72 lg:shrink-0">
            <LayersPanel
              layers={layers}
              activeLayerId={resolvedActiveLayerId}
              renderVersion={renderVersion}
              onSelectLayer={setActiveLayerId}
              onAddLayer={handleAddLayer}
              onDuplicateLayer={handleDuplicateLayer}
              onDeleteLayer={handleDeleteLayer}
              onMoveLayer={handleMoveLayerOrder}
              onToggleVisibility={handleToggleLayerVisibility}
              onToggleLock={handleToggleLayerLock}
              onRenameLayer={handleRenameLayer}
              onChangeOpacity={handleLayerOpacity}
              onChangeBlendMode={handleLayerBlendMode}
              onMergeDown={handleMergeDown}
              onFlattenAll={handleFlattenAll}
              onClearLayer={handleClearSelection}
              onFlipLayer={handleFlipActiveLayer}
              onRotateLayer90={handleRotateActiveLayer90}
              onImportImageAsLayer={(f) => void handleImportImageAsLayer(f)}
              onClose={() => setLayersOpen(false)}
            />
          </div>
        )}
      </div>

      {/* Bottom Action Panel below the image: Save, Export, Open with Tool + File/Image Actions */}
      <div
        data-testid="pixel-bottom-panel"
        className={`relative flex flex-wrap items-center justify-between gap-2 bg-surface-card px-2.5 py-2 ${
          fullscreen ? 'shrink-0 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]' : ''
        }`}
      >
        {/* Primary Output Actions */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleExportImage('png', 0.92, false)}
            title={t('pixelEditor.bottomBar.saveTitle')}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-semibold text-accent-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{t('pixelEditor.bottomBar.save')}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveModal('export')}
            title={t('pixelEditor.bottomBar.exportTitle')}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-surface-subtle px-3 text-xs font-semibold text-text-primary transition-colors hover:bg-surface-subtle/80 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{t('pixelEditor.bottomBar.export')}</span>
          </button>
          <OpenWithToolMenu
            sourceToolId="img-paint"
            dataType="image"
            getBinary={renderExportPngBytes}
            placement="top"
            borderless
            label={t('pixelEditor.bottomBar.openWithTool')}
          />
        </div>

        {/* File & Image Transform Actions */}
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => setActiveModal('new')}
            title={t('pixelEditor.bottomBar.newTitle')}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-surface-subtle/70 px-2.5 text-xs font-medium text-text-primary hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <FilePlus2 className="h-3.5 w-3.5 text-accent" />
            <span className="hidden sm:inline">{t('pixelEditor.bottomBar.new')}</span>
          </button>
          <button
            type="button"
            onClick={() => openImageInputRef.current?.click()}
            title={t('pixelEditor.bottomBar.openTitle')}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-surface-subtle/70 px-2.5 text-xs font-medium text-text-primary hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <FolderOpen className="h-3.5 w-3.5 text-accent" />
            <span className="hidden sm:inline">{t('pixelEditor.bottomBar.open')}</span>
          </button>
          <input
            ref={openImageInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            aria-label={t('pixelEditor.bottomBar.openAria')}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleOpenImage(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => setFiltersOpen(true)}
            disabled={!activeLayer || activeLayer.locked}
            title={t('pixelEditor.bottomBar.filtersTitle')}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-surface-subtle/70 px-2.5 text-xs font-medium text-text-primary hover:bg-surface-subtle hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t('pixelEditor.bottomBar.filters')}</span>
          </button>

          <div ref={imageMenuRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setColorPickerOpen(false);
                setAllToolsOpen(false);
                setImageMenuOpen((o) => !o);
              }}
              aria-expanded={imageMenuOpen}
              aria-label={t('pixelEditor.bottomBar.imageActionsAria')}
              className={`inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                imageMenuOpen
                  ? 'bg-accent-soft text-accent'
                  : 'bg-surface-subtle/70 text-text-primary hover:bg-surface-subtle'
              }`}
            >
              <span>{t('pixelEditor.bottomBar.image')}</span>
              <ChevronDown className={`h-3 w-3 transition-transform ${imageMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            {imageMenuOpen && (
              <div
                role="menu"
                aria-label={t('pixelEditor.bottomBar.imageMenuAria')}
                className="absolute bottom-full right-0 z-50 mb-1.5 flex w-56 flex-col gap-0.5 rounded-2xl bg-surface-card p-1.5 shadow-2xl ring-1 ring-border-default/60"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setImageMenuOpen(false);
                    setActiveModal('resize-image');
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-text-primary hover:bg-surface-subtle"
                >
                  {t('pixelEditor.bottomBar.resizeImage')}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setImageMenuOpen(false);
                    setActiveModal('resize-canvas');
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-text-primary hover:bg-surface-subtle"
                >
                  {t('pixelEditor.bottomBar.resizeCanvas')}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setImageMenuOpen(false);
                    handleRotateCanvas(90);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-text-primary hover:bg-surface-subtle"
                >
                  <RotateCw className="h-3.5 w-3.5 text-text-muted" />
                  <span>{t('pixelEditor.bottomBar.rotate90')}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setImageMenuOpen(false);
                    handleFlipCanvas('horizontal');
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-text-primary hover:bg-surface-subtle"
                >
                  <FlipHorizontal className="h-3.5 w-3.5 text-text-muted" />
                  <span>{t('pixelEditor.bottomBar.flipHorizontal')}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setImageMenuOpen(false);
                    handleFlipCanvas('vertical');
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-text-primary hover:bg-surface-subtle"
                >
                  <FlipVertical className="h-3.5 w-3.5 text-text-muted" />
                  <span>{t('pixelEditor.bottomBar.flipVertical')}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setImageMenuOpen(false);
                    handleSaveProject();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-text-primary hover:bg-surface-subtle"
                >
                  <Save className="h-3.5 w-3.5 text-text-muted" />
                  <span>{t('pixelEditor.bottomBar.saveProject')}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Filters & Adjustments Modal */}
      {filtersOpen && activeLayer && (
        <FiltersDialog
          layer={activeLayer}
          selection={selection}
          onApply={handleApplyFilter}
          onClose={() => setFiltersOpen(false)}
        />
      )}

      {/* New / Resize / Canvas / Export Modals */}
      <CanvasModals
        modal={activeModal}
        width={docSize.width}
        height={docSize.height}
        onClose={() => setActiveModal(null)}
        onCreateNew={handleCreateNew}
        onResizeImage={handleResizeImage}
        onResizeCanvas={handleResizeCanvas}
        onExportImage={handleExportImage}
        onSaveProject={handleSaveProject}
        onLoadProjectFile={(f) => void handleLoadProjectFile(f)}
      />
    </div>
  );

  return (
    <ToolShell
      tool={tool}
      layout="studio"
      fixedViewport={fullscreen}
      inputPanel={studioContent}
      outputPanel={null}
    />
  );
}
