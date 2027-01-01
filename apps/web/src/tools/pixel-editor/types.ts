import type { ParseKeys } from 'i18next';

export type PixelToolId =
  | 'move'
  | 'hand'
  | 'select-rect'
  | 'select-ellipse'
  | 'select-lasso'
  | 'select-wand'
  | 'crop'
  | 'pencil'
  | 'brush'
  | 'marker'
  | 'spray'
  | 'eraser'
  | 'smudge'
  | 'blur-brush'
  | 'bucket'
  | 'gradient'
  | 'eyedropper'
  | 'line'
  | 'rect'
  | 'ellipse'
  | 'polygon'
  | 'text';

export type BlendMode = GlobalCompositeOperation;

export interface BlendModeOption {
  value: BlendMode;
  labelKey: ParseKeys<'tools-image'>;
}

export const BLEND_MODES: readonly BlendModeOption[] = [
  { value: 'source-over', labelKey: 'pixelEditor.blendModes.normal' },
  { value: 'multiply', labelKey: 'pixelEditor.blendModes.multiply' },
  { value: 'screen', labelKey: 'pixelEditor.blendModes.screen' },
  { value: 'overlay', labelKey: 'pixelEditor.blendModes.overlay' },
  { value: 'darken', labelKey: 'pixelEditor.blendModes.darken' },
  { value: 'lighten', labelKey: 'pixelEditor.blendModes.lighten' },
  { value: 'color-dodge', labelKey: 'pixelEditor.blendModes.colorDodge' },
  { value: 'color-burn', labelKey: 'pixelEditor.blendModes.colorBurn' },
  { value: 'hard-light', labelKey: 'pixelEditor.blendModes.hardLight' },
  { value: 'soft-light', labelKey: 'pixelEditor.blendModes.softLight' },
  { value: 'difference', labelKey: 'pixelEditor.blendModes.difference' },
  { value: 'exclusion', labelKey: 'pixelEditor.blendModes.exclusion' },
  { value: 'hue', labelKey: 'pixelEditor.blendModes.hue' },
  { value: 'saturation', labelKey: 'pixelEditor.blendModes.saturation' },
  { value: 'color', labelKey: 'pixelEditor.blendModes.color' },
  { value: 'luminosity', labelKey: 'pixelEditor.blendModes.luminosity' },
] as const;

export type SymmetryMode = 'none' | 'horizontal' | 'vertical' | 'quad' | 'radial-6' | 'radial-8';

export const SYMMETRY_OPTIONS: readonly {
  value: SymmetryMode;
  labelKey: ParseKeys<'tools-image'>;
}[] = [
  { value: 'none', labelKey: 'pixelEditor.symmetry.off' },
  { value: 'horizontal', labelKey: 'pixelEditor.symmetry.mirrorH' },
  { value: 'vertical', labelKey: 'pixelEditor.symmetry.mirrorV' },
  { value: 'quad', labelKey: 'pixelEditor.symmetry.quad' },
  { value: 'radial-6', labelKey: 'pixelEditor.symmetry.radial6' },
  { value: 'radial-8', labelKey: 'pixelEditor.symmetry.radial8' },
];

export type SelectionCombineMode = 'replace' | 'add' | 'subtract';
export type ShapeDrawMode = 'stroke' | 'fill' | 'both';
export type GradientKind = 'linear' | 'radial';
export type CanvasBackground = 'white' | 'transparent' | 'black' | 'custom';
export type ResizeInterpolation = 'smooth' | 'pixelated';
export type AnchorPosition =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'middle-left'
  | 'center'
  | 'middle-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

export interface Layer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number; // 0..100
  blendMode: BlendMode;
  canvas: HTMLCanvasElement;
}

export interface SelectionMask {
  width: number;
  height: number;
  /** 0 = unselected, 255 = selected */
  data: Uint8Array;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface ToolSettings {
  size: number; // 1..160
  opacity: number; // 1..100
  hardness: number; // 0..100
  symmetry: SymmetryMode;
  tolerance: number; // 0..255 (bucket / wand)
  contiguous: boolean;
  selectionMode: SelectionCombineMode;
  shapeMode: ShapeDrawMode;
  strokeWidth: number; // 1..60
  cornerRadius: number; // 0..100
  polygonSides: number; // 3..12
  polygonStar: boolean;
  gradientKind: GradientKind;
  markerAngle: number; // degrees
  sprayDensity: number; // 10..100
  smudgeStrength: number; // 10..95
  fontSize: number; // 8..200
  fontFamily: string;
  fontBold: boolean;
  fontItalic: boolean;
  textValue: string;
}

export interface HistoryLayerSnapshot {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
  blendMode: BlendMode;
  pixels: Uint8ClampedArray;
}

export interface HistorySnapshot {
  label: string;
  width: number;
  height: number;
  activeLayerId: string;
  layers: HistoryLayerSnapshot[];
  selection: Uint8Array | null;
}

export interface PixelFilterParams {
  kind:
    | 'brightness-contrast'
    | 'hsl'
    | 'blur'
    | 'sharpen'
    | 'pixelate'
    | 'posterize'
    | 'threshold'
    | 'grayscale'
    | 'sepia'
    | 'invert'
    | 'emboss'
    | 'edge-detect'
    | 'noise';
  brightness: number; // -100..100
  contrast: number; // -100..100
  hue: number; // -180..180
  saturation: number; // -100..100
  lightness: number; // -100..100
  radius: number; // 1..20 (blur)
  blockSize: number; // 2..64 (pixelate)
  levels: number; // 2..16 (posterize)
  threshold: number; // 0..255
  amount: number; // 1..100 (sharpen / noise)
}

export interface CanvasPreset {
  labelKey: ParseKeys<'tools-image'>;
  width: number;
  height: number;
}

export const CANVAS_PRESETS: readonly CanvasPreset[] = [
  { labelKey: 'pixelEditor.canvasPresets.default', width: 800, height: 600 },
  { labelKey: 'pixelEditor.canvasPresets.square', width: 1024, height: 1024 },
  { labelKey: 'pixelEditor.canvasPresets.hd720p', width: 1280, height: 720 },
  { labelKey: 'pixelEditor.canvasPresets.fullHd', width: 1920, height: 1080 },
  { labelKey: 'pixelEditor.canvasPresets.portrait', width: 720, height: 1080 },
  { labelKey: 'pixelEditor.canvasPresets.sprite', width: 256, height: 256 },
  { labelKey: 'pixelEditor.canvasPresets.pixelArt', width: 64, height: 64 },
  { labelKey: 'pixelEditor.canvasPresets.icon', width: 32, height: 32 },
];

export const SWATCH_PALETTE: readonly string[] = [
  '#000000',
  '#3F3F46',
  '#71717A',
  '#D4D4D8',
  '#FFFFFF',
  '#EF4444',
  '#F97316',
  '#F59E0B',
  '#EAB308',
  '#84CC16',
  '#22C55E',
  '#10B981',
  '#06B6D4',
  '#0EA5E9',
  '#3B82F6',
  '#6366F1',
  '#8B5CF6',
  '#A855F7',
  '#EC4899',
  '#F43F5E',
  '#92400E',
  '#78350F',
  '#1E3A8A',
  '#14532D',
];

export const DEFAULT_TOOL_SETTINGS: ToolSettings = {
  size: 12,
  opacity: 100,
  hardness: 85,
  symmetry: 'none',
  tolerance: 32,
  contiguous: true,
  selectionMode: 'replace',
  shapeMode: 'both',
  strokeWidth: 4,
  cornerRadius: 0,
  polygonSides: 5,
  polygonStar: false,
  gradientKind: 'linear',
  markerAngle: 35,
  sprayDensity: 50,
  smudgeStrength: 65,
  fontSize: 36,
  fontFamily: 'Inter, system-ui, sans-serif',
  fontBold: true,
  fontItalic: false,
  textValue: 'ogun',
};
