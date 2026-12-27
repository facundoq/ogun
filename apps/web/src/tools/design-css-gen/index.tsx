import { Plus, RotateCw, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { HexColorPicker } from 'react-colorful';
import {
  ActionBar,
  OptionGroup,
  ResultStatBar,
  SegmentedControl,
  TextWorkbench,
  ToolShell,
} from '../../components/ui';
import {
  buildGlassCss,
  buildGradientCss,
  buildRadiusCss,
  buildShadowCss,
  buildTailwindSnippet,
  type GradientKind,
} from '../../engines/cssGen';
import { getToolById } from '../../registry/tools';

const TOOL = getToolById('design-css-gen');

type Mode = 'gradient' | 'shadow' | 'radius' | 'glass';

const MODES = [
  { value: 'gradient', label: 'Gradient' },
  { value: 'shadow', label: 'Box Shadow' },
  { value: 'radius', label: 'Border Radius' },
  { value: 'glass', label: 'Glassmorphism' },
] as const;

const GRADIENT_KINDS = [
  { value: 'linear', label: 'Linear' },
  { value: 'radial', label: 'Radial' },
  { value: 'conic', label: 'Conic' },
] as const;

export default function DesignCssGenTool() {
  const [mode, setMode] = useState<Mode>('gradient');

  // Gradient
  const [gradKind, setGradKind] = useState<GradientKind>('linear');
  const [angle, setAngle] = useState(135);
  const [stops, setStops] = useState<Array<{ color: string; position: number }>>([
    { color: '#ea580c', position: 0 },
    { color: '#7c3aed', position: 100 },
  ]);
  const [activeStop, setActiveStop] = useState(0);

  // Shadow
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(16);
  const [blur, setBlur] = useState(32);
  const [spread, setSpread] = useState(-4);
  const [shadowColor, setShadowColor] = useState('#0f172a');
  const [shadowOpacity, setShadowOpacity] = useState(0.28);
  const [inset, setInset] = useState(false);

  // Radius
  const [linkedRadius, setLinkedRadius] = useState(true);
  const [tl, setTl] = useState(24);
  const [tr, setTr] = useState(24);
  const [br, setBr] = useState(24);
  const [bl, setBl] = useState(24);

  // Glass
  const [tintHex, setTintHex] = useState('#ffffff');
  const [tintOpacity, setTintOpacity] = useState(0.18);
  const [glassBlur, setGlassBlur] = useState(16);
  const [borderOpacity, setBorderOpacity] = useState(0.32);
  const [glassRadius, setGlassRadius] = useState(20);

  useEffect(() => {
    if (activeStop >= stops.length) {
      setActiveStop(Math.max(0, stops.length - 1));
    }
  }, [activeStop, stops.length]);

  const gradientVal = buildGradientCss({ kind: gradKind, angle, stops });
  const shadowVal = buildShadowCss({
    offsetX,
    offsetY,
    blur,
    spread,
    color: shadowColor,
    opacity: shadowOpacity,
    inset,
  });
  const radiusVal = buildRadiusCss({ topLeft: tl, topRight: tr, bottomRight: br, bottomLeft: bl });
  const glassCss = buildGlassCss({
    tintHex,
    tintOpacity,
    blurPx: glassBlur,
    borderOpacity,
    radiusPx: glassRadius,
  });

  const cssBlock =
    mode === 'gradient'
      ? `background: ${gradientVal};`
      : mode === 'shadow'
        ? `box-shadow: ${shadowVal};`
        : mode === 'radius'
          ? `border-radius: ${radiusVal};`
          : glassCss;

  const tailwindSnippet = buildTailwindSnippet(
    mode,
    mode === 'gradient'
      ? gradientVal
      : mode === 'shadow'
        ? shadowVal
        : mode === 'radius'
          ? radiusVal
          : glassCss,
  );

  const updateRadius = (corner: 'tl' | 'tr' | 'br' | 'bl', val: number) => {
    if (linkedRadius) {
      setTl(val);
      setTr(val);
      setBr(val);
      setBl(val);
    } else if (corner === 'tl') setTl(val);
    else if (corner === 'tr') setTr(val);
    else if (corner === 'br') setBr(val);
    else setBl(val);
  };

  return (
    <ToolShell
      tool={TOOL}
      inputPanel={
        <OptionGroup
          title="Style Controls"
          description="Live CSS & Tailwind visual generator — 100% local."
        >
          <SegmentedControl label="Generator" options={MODES} value={mode} onChange={setMode} />

          {mode === 'gradient' && (
            <div className="flex flex-col gap-3">
              <SegmentedControl
                label="Type"
                options={GRADIENT_KINDS}
                value={gradKind}
                onChange={setGradKind}
              />
              {gradKind !== 'radial' && (
                <label className="flex flex-col gap-1 text-xs font-medium text-text-muted">
                  Angle ({angle}°)
                  <input
                    type="range"
                    min={0}
                    max={360}
                    value={angle}
                    onChange={(e) => setAngle(Number(e.target.value))}
                  />
                </label>
              )}
              <div className="flex flex-wrap items-center gap-2">
                {stops.map((s, idx) => (
                  <div
                    key={idx}
                    className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs ${
                      activeStop === idx
                        ? 'border-accent bg-accent-soft'
                        : 'border-border-default bg-surface-subtle'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveStop(idx)}
                      className="flex items-center gap-1.5"
                    >
                      <span
                        className="h-4 w-4 rounded border border-border-default"
                        style={{ backgroundColor: s.color }}
                      />
                      <span className="font-mono">{s.position}%</span>
                    </button>
                    {stops.length > 2 && (
                      <button
                        type="button"
                        aria-label={`Remove stop ${idx + 1}`}
                        onClick={() => setStops((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-text-muted hover:text-status-danger"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
                {stops.length < 5 && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = [...stops, { color: '#0ea5e9', position: 50 }];
                      setStops(next);
                      setActiveStop(next.length - 1);
                    }}
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border-default bg-surface-card px-2 text-xs hover:border-accent"
                  >
                    <Plus className="h-3.5 w-3.5" /> Stop
                  </button>
                )}
              </div>
              {stops[activeStop] && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <HexColorPicker
                    color={stops[activeStop].color}
                    onChange={(hex) =>
                      setStops((prev) =>
                        prev.map((s, i) => (i === activeStop ? { ...s, color: hex } : s)),
                      )
                    }
                  />
                  <div className="flex flex-col gap-2 text-xs">
                    <label className="flex flex-col gap-1 font-medium text-text-muted">
                      Color Hex
                      <input
                        type="text"
                        value={stops[activeStop].color}
                        onChange={(e) =>
                          setStops((prev) =>
                            prev.map((s, i) =>
                              i === activeStop ? { ...s, color: e.target.value } : s,
                            ),
                          )
                        }
                        className="min-h-9 rounded-lg border border-border-default bg-surface-subtle px-2.5 font-mono text-text-primary"
                      />
                    </label>
                    <label className="flex flex-col gap-1 font-medium text-text-muted">
                      Position ({stops[activeStop].position}%)
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={stops[activeStop].position}
                        onChange={(e) =>
                          setStops((prev) =>
                            prev.map((s, i) =>
                              i === activeStop ? { ...s, position: Number(e.target.value) } : s,
                            ),
                          )
                        }
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>
          )}

          {mode === 'shadow' && (
            <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-text-muted">
                Offset X ({offsetX}px)
                <input type="range" min={-64} max={64} value={offsetX} onChange={(e) => setOffsetX(Number(e.target.value))} />
              </label>
              <label className="flex flex-col gap-1 text-text-muted">
                Offset Y ({offsetY}px)
                <input type="range" min={-64} max={64} value={offsetY} onChange={(e) => setOffsetY(Number(e.target.value))} />
              </label>
              <label className="flex flex-col gap-1 text-text-muted">
                Blur ({blur}px)
                <input type="range" min={0} max={96} value={blur} onChange={(e) => setBlur(Number(e.target.value))} />
              </label>
              <label className="flex flex-col gap-1 text-text-muted">
                Spread ({spread}px)
                <input type="range" min={-32} max={48} value={spread} onChange={(e) => setSpread(Number(e.target.value))} />
              </label>
              <label className="flex flex-col gap-1 text-text-muted">
                Opacity ({shadowOpacity.toFixed(2)})
                <input type="range" min={0} max={1} step={0.02} value={shadowOpacity} onChange={(e) => setShadowOpacity(Number(e.target.value))} />
              </label>
              <label className="flex flex-col gap-1 text-text-muted">
                Color
                <input type="color" value={shadowColor} onChange={(e) => setShadowColor(e.target.value)} className="h-9 w-full rounded border border-border-default bg-surface-subtle" />
              </label>
              <label className="flex items-center gap-2 text-text-primary">
                <input type="checkbox" checked={inset} onChange={(e) => setInset(e.target.checked)} />
                Inset shadow
              </label>
            </div>
          )}

          {mode === 'radius' && (
            <div className="flex flex-col gap-2.5 text-xs">
              <label className="flex items-center gap-2 text-text-primary">
                <input
                  type="checkbox"
                  checked={linkedRadius}
                  onChange={(e) => setLinkedRadius(e.target.checked)}
                />
                Link all four corners
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="flex flex-col gap-1 text-text-muted">
                  Top Left ({tl}px)
                  <input type="range" min={0} max={120} value={tl} onChange={(e) => updateRadius('tl', Number(e.target.value))} />
                </label>
                <label className="flex flex-col gap-1 text-text-muted">
                  Top Right ({tr}px)
                  <input type="range" min={0} max={120} value={tr} onChange={(e) => updateRadius('tr', Number(e.target.value))} />
                </label>
                <label className="flex flex-col gap-1 text-text-muted">
                  Bottom Left ({bl}px)
                  <input type="range" min={0} max={120} value={bl} onChange={(e) => updateRadius('bl', Number(e.target.value))} />
                </label>
                <label className="flex flex-col gap-1 text-text-muted">
                  Bottom Right ({br}px)
                  <input type="range" min={0} max={120} value={br} onChange={(e) => updateRadius('br', Number(e.target.value))} />
                </label>
              </div>
            </div>
          )}

          {mode === 'glass' && (
            <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-text-muted">
                Tint Opacity ({tintOpacity.toFixed(2)})
                <input type="range" min={0} max={0.9} step={0.02} value={tintOpacity} onChange={(e) => setTintOpacity(Number(e.target.value))} />
              </label>
              <label className="flex flex-col gap-1 text-text-muted">
                Backdrop Blur ({glassBlur}px)
                <input type="range" min={0} max={40} value={glassBlur} onChange={(e) => setGlassBlur(Number(e.target.value))} />
              </label>
              <label className="flex flex-col gap-1 text-text-muted">
                Border Opacity ({borderOpacity.toFixed(2)})
                <input type="range" min={0} max={1} step={0.02} value={borderOpacity} onChange={(e) => setBorderOpacity(Number(e.target.value))} />
              </label>
              <label className="flex flex-col gap-1 text-text-muted">
                Radius ({glassRadius}px)
                <input type="range" min={0} max={48} value={glassRadius} onChange={(e) => setGlassRadius(Number(e.target.value))} />
              </label>
              <label className="flex flex-col gap-1 text-text-muted">
                Tint Color
                <input type="color" value={tintHex} onChange={(e) => setTintHex(e.target.value)} className="h-9 w-full rounded border border-border-default bg-surface-subtle" />
              </label>
            </div>
          )}
        </OptionGroup>
      }
      outputPanel={
        <div className="flex flex-col gap-3">
          <div
            className="flex min-h-48 items-center justify-center rounded-2xl border border-border-default p-6"
            style={{
              background:
                mode === 'glass'
                  ? 'linear-gradient(135deg, #ea580c 0%, #6366f1 55%, #0ea5e9 100%)'
                  : 'var(--surface-subtle)',
            }}
          >
            {mode === 'glass' ? (
              <div
                className="flex h-32 w-64 items-center justify-center px-4 text-center text-sm font-semibold text-white"
                style={{
                  backgroundColor: `${tintHex}${Math.round(tintOpacity * 255)
                    .toString(16)
                    .padStart(2, '0')}`,
                  backdropFilter: `blur(${glassBlur}px)`,
                  WebkitBackdropFilter: `blur(${glassBlur}px)`,
                  border: `1px solid rgba(255,255,255,${borderOpacity})`,
                  borderRadius: `${glassRadius}px`,
                }}
              >
                Frosted Glass Preview
              </div>
            ) : (
              <div
                className="flex h-36 w-56 items-center justify-center bg-surface-card text-sm font-semibold text-text-primary"
                style={{
                  background: mode === 'gradient' ? gradientVal : undefined,
                  color: mode === 'gradient' ? '#ffffff' : undefined,
                  boxShadow: mode === 'shadow' ? shadowVal : undefined,
                  borderRadius: mode === 'radius' ? radiusVal : '16px',
                  border: mode !== 'gradient' ? '1px solid var(--border-default)' : undefined,
                }}
              >
                Live Preview
              </div>
            )}
          </div>
          <ResultStatBar
            items={[
              { label: 'Mode', value: mode.toUpperCase() },
              { label: 'Tailwind', value: tailwindSnippet.slice(0, 28) + (tailwindSnippet.length > 28 ? '…' : '') },
            ]}
          />
          <TextWorkbench
            singlePane
            readOnlyInput
            inputLabel="CSS Code"
            inputValue={cssBlock}
            downloadFilename={`ogun-${mode}.css`}
            rows={mode === 'glass' ? 6 : 3}
          />
          <TextWorkbench
            singlePane
            readOnlyInput
            inputLabel="Tailwind Class Snippet"
            inputValue={tailwindSnippet}
            rows={2}
          />
          <ActionBar
            copyValue={`${cssBlock}\n\n/* Tailwind */\n${tailwindSnippet}`}
            primaryLabel="Reset Preset"
            primaryIcon={<RotateCw className="h-4 w-4" />}
            onPrimary={() => {
              setGradKind('linear');
              setAngle(135);
              setStops([
                { color: '#ea580c', position: 0 },
                { color: '#7c3aed', position: 100 },
              ]);
              setOffsetX(0);
              setOffsetY(16);
              setBlur(32);
              setSpread(-4);
              setShadowColor('#0f172a');
              setShadowOpacity(0.28);
              setInset(false);
              setLinkedRadius(true);
              setTl(24);
              setTr(24);
              setBr(24);
              setBl(24);
              setTintHex('#ffffff');
              setTintOpacity(0.18);
              setGlassBlur(16);
              setBorderOpacity(0.32);
              setGlassRadius(20);
            }}
          />
        </div>
      }
    />
  );
}
