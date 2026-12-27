export type GradientKind = 'linear' | 'radial' | 'conic';

export interface GradientConfig {
  kind: GradientKind;
  angle: number;
  stops: Array<{ color: string; position: number }>;
}

export interface ShadowConfig {
  offsetX: number;
  offsetY: number;
  blur: number;
  spread: number;
  color: string;
  opacity: number;
  inset: boolean;
}

export interface GlassConfig {
  tintHex: string;
  tintOpacity: number;
  blurPx: number;
  borderOpacity: number;
  radiusPx: number;
}

export interface RadiusConfig {
  topLeft: number;
  topRight: number;
  bottomRight: number;
  bottomLeft: number;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = Number.parseInt(clean[0] + clean[0], 16) || 0;
    const g = Number.parseInt(clean[1] + clean[1], 16) || 0;
    const b = Number.parseInt(clean[2] + clean[2], 16) || 0;
    return { r, g, b };
  }
  const num = Number.parseInt(clean.slice(0, 6), 16);
  if (!Number.isFinite(num)) return { r: 15, g: 23, b: 42 };
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

export function buildGradientCss(cfg: GradientConfig): string {
  const stopsStr = cfg.stops
    .slice()
    .sort((a, b) => a.position - b.position)
    .map((s) => `${s.color} ${Math.max(0, Math.min(100, s.position))}%`)
    .join(', ');
  if (cfg.kind === 'radial') {
    return `radial-gradient(circle at center, ${stopsStr})`;
  }
  if (cfg.kind === 'conic') {
    return `conic-gradient(from ${Math.round(cfg.angle)}deg at 50% 50%, ${stopsStr})`;
  }
  return `linear-gradient(${Math.round(cfg.angle)}deg, ${stopsStr})`;
}

export function buildShadowCss(cfg: ShadowConfig): string {
  const { r, g, b } = hexToRgb(cfg.color);
  const alpha = Math.max(0, Math.min(1, cfg.opacity)).toFixed(2);
  const prefix = cfg.inset ? 'inset ' : '';
  return `${prefix}${Math.round(cfg.offsetX)}px ${Math.round(cfg.offsetY)}px ${Math.max(0, Math.round(cfg.blur))}px ${Math.round(cfg.spread)}px rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function buildGlassCss(cfg: GlassConfig): string {
  const { r, g, b } = hexToRgb(cfg.tintHex);
  const tintA = Math.max(0, Math.min(1, cfg.tintOpacity)).toFixed(2);
  const borderA = Math.max(0, Math.min(1, cfg.borderOpacity)).toFixed(2);
  const blur = Math.max(0, Math.min(48, Math.round(cfg.blurPx)));
  const rad = Math.max(0, Math.min(80, Math.round(cfg.radiusPx)));
  return [
    `background: rgba(${r}, ${g}, ${b}, ${tintA});`,
    `backdrop-filter: blur(${blur}px);`,
    `-webkit-backdrop-filter: blur(${blur}px);`,
    `border: 1px solid rgba(255, 255, 255, ${borderA});`,
    `border-radius: ${rad}px;`,
  ].join('\n');
}

export function buildRadiusCss(cfg: RadiusConfig): string {
  const tl = Math.max(0, Math.round(cfg.topLeft));
  const tr = Math.max(0, Math.round(cfg.topRight));
  const br = Math.max(0, Math.round(cfg.bottomRight));
  const bl = Math.max(0, Math.round(cfg.bottomLeft));
  if (tl === tr && tr === br && br === bl) {
    return `${tl}px`;
  }
  return `${tl}px ${tr}px ${br}px ${bl}px`;
}

export function buildTailwindSnippet(
  mode: 'gradient' | 'shadow' | 'glass' | 'radius',
  cssValue: string,
): string {
  const compact = cssValue.replace(/\s+/g, '_').replace(/,/g, ',');
  switch (mode) {
    case 'gradient':
      return `bg-[${compact}]`;
    case 'shadow':
      return `shadow-[${compact}]`;
    case 'radius':
      return `rounded-[${compact}]`;
    case 'glass':
      return 'backdrop-blur-md bg-white/15 border border-white/25 rounded-2xl';
  }
}
