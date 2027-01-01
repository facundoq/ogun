import { ArrowLeftRight, Pause, Play, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HexColorPicker } from 'react-colorful';
import {
  ErrorBanner,
  OptionGroup,
  ResultStatBar,
  SliderField,
  ToolShell,
} from '../../components/ui';
import {
  engines,
  type AspectRatioResult,
  type ContrastResult,
  type SplitBillResult,
} from '../../engines';
import { useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';

const CONTRAST_TOOL = getToolById('design-contrast');
const ASPECT_TOOL = getToolById('design-aspect');
const BILL_TOOL = getToolById('calc-bill');
const POMODORO_TOOL = getToolById('calc-pomodoro');
const POMO_KEY = 'ogun-pomodoro-sessions';

export function DesignContrastTool() {
  const { t } = useTranslation('tools-calc');
  const [fg, setFg] = useState('#0F172A');
  const [bg, setBg] = useState('#F8FAFC');
  const [contrast, setContrast] = useState<ContrastResult | null>(null);
  const [error, setError] = useState<unknown>(null);

  useToolHandoff('design-contrast', {
    onText: (incoming) => {
      const t = incoming.trim();
      if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(t)) setFg(t.toUpperCase());
    },
  });

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        setError(null);
        setContrast(await engines.util.checkWcagContrast(fg, bg));
      } catch (err) {
        setError(err);
      }
    }, 80);
    return () => clearTimeout(timer);
  }, [fg, bg]);

  const safeHex = (val: string, fallback: string) =>
    /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(val.trim()) ? val.trim() : fallback;

  const handleSwap = () => {
    setFg(bg);
    setBg(fg);
  };

  return (
    <ToolShell
      tool={CONTRAST_TOOL}
      cliCommand={CONTRAST_TOOL.cliTemplate({ fg, bg })}
      inputPanel={
        <OptionGroup title={t('calcDesignEveryday.contrast.title')}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="contrast-fg-hex"
                  className="text-xs font-semibold text-text-muted"
                >
                  {t('calcDesignEveryday.contrast.foreground')}
                </label>
                <span
                  aria-hidden="true"
                  className="h-5 w-5 rounded-md border border-border-default"
                  style={{ backgroundColor: safeHex(fg, '#0F172A') }}
                />
              </div>
              <HexColorPicker
                color={safeHex(fg, '#0F172A')}
                onChange={(next) => setFg(next.toUpperCase())}
                style={{ width: '100%', height: '164px' }}
              />
              <input
                id="contrast-fg-hex"
                type="text"
                aria-label={t('calcDesignEveryday.contrast.foregroundHexAria')}
                value={fg}
                onChange={(e) => setFg(e.target.value)}
                className="min-h-10 w-full rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-xs text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="contrast-bg-hex"
                  className="text-xs font-semibold text-text-muted"
                >
                  {t('calcDesignEveryday.contrast.background')}
                </label>
                <span
                  aria-hidden="true"
                  className="h-5 w-5 rounded-md border border-border-default"
                  style={{ backgroundColor: safeHex(bg, '#F8FAFC') }}
                />
              </div>
              <HexColorPicker
                color={safeHex(bg, '#F8FAFC')}
                onChange={(next) => setBg(next.toUpperCase())}
                style={{ width: '100%', height: '164px' }}
              />
              <input
                id="contrast-bg-hex"
                type="text"
                aria-label={t('calcDesignEveryday.contrast.backgroundHexAria')}
                value={bg}
                onChange={(e) => setBg(e.target.value)}
                className="min-h-10 w-full rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-xs text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={handleSwap}
            className="inline-flex min-h-10 items-center justify-center gap-1.5 self-start rounded-xl border border-border-default bg-surface-subtle px-3.5 text-xs font-semibold text-text-primary hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <ArrowLeftRight className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            {t('calcDesignEveryday.contrast.swapColors')}
          </button>
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {contrast && (
            <>
              <ResultStatBar
                items={[
                  {
                    label: t('calcDesignEveryday.contrast.ratio'),
                    value: `${contrast.ratio}:1`,
                    tone: contrast.aaNormal ? 'success' : 'danger',
                  },
                  {
                    label: t('calcDesignEveryday.contrast.aaNormal'),
                    value: contrast.aaNormal
                      ? t('calcDesignEveryday.contrast.pass')
                      : t('calcDesignEveryday.contrast.fail'),
                    tone: contrast.aaNormal ? 'success' : 'danger',
                  },
                  {
                    label: t('calcDesignEveryday.contrast.aaaNormal'),
                    value: contrast.aaaNormal
                      ? t('calcDesignEveryday.contrast.pass')
                      : t('calcDesignEveryday.contrast.fail'),
                    tone: contrast.aaaNormal ? 'success' : 'warning',
                  },
                ]}
              />
              <div
                className="rounded-2xl border border-border-default p-6 text-center"
                style={{ backgroundColor: contrast.background, color: contrast.foreground }}
              >
                <p className="text-2xl font-bold">
                  {t('calcDesignEveryday.contrast.previewHeading')}
                </p>
                <p className="mt-2 text-sm">
                  {t('calcDesignEveryday.contrast.previewBody')}
                </p>
              </div>
            </>
          )}
        </>
      }
    />
  );
}

export function DesignAspectTool() {
  const { t } = useTranslation('tools-calc');
  const [width, setWidth] = useState(1920);
  const [height, setHeight] = useState(1080);
  const [diag, setDiag] = useState(27);
  const [aspect, setAspect] = useState<AspectRatioResult | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        setError(null);
        setAspect(await engines.util.computeAspectRatio(width, height, diag));
      } catch (err) {
        setError(err);
      }
    }, 80);
    return () => clearTimeout(timer);
  }, [width, height, diag]);

  return (
    <ToolShell
      tool={ASPECT_TOOL}
      cliCommand={ASPECT_TOOL.cliTemplate({ width, height })}
      inputPanel={
        <OptionGroup title={t('calcDesignEveryday.aspect.title')}>
          <SliderField
            label={t('calcDesignEveryday.aspect.width')}
            value={width}
            min={100}
            max={7680}
            step={10}
            defaultValue={1920}
            onChange={setWidth}
          />
          <SliderField
            label={t('calcDesignEveryday.aspect.height')}
            value={height}
            min={100}
            max={4320}
            step={10}
            defaultValue={1080}
            onChange={setHeight}
          />
          <SliderField
            label={t('calcDesignEveryday.aspect.screenDiagonal')}
            value={diag}
            min={4}
            max={85}
            step={0.5}
            defaultValue={27}
            unit="in"
            onChange={setDiag}
          />
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {aspect && (() => {
            const maxW = 264;
            const maxH = 166;
            const scale = Math.min(maxW / width, maxH / height);
            const screenW = Math.max(28, width * scale);
            const screenH = Math.max(28, height * scale);
            const cx = 210;
            const cy = 122;
            const sx = cx - screenW / 2;
            const sy = cy - screenH / 2;
            const bezel = 7;
            const isMobileForm = diag <= 8.5;
            const hypot = Math.hypot(width, height) || 1;
            const physWIn = (diag * width) / hypot;
            const physHIn = (diag * height) / hypot;
            const physWCm = physWIn * 2.54;
            const physHCm = physHIn * 2.54;

            return (
              <>
                <ResultStatBar
                  items={[
                    {
                      label: t('calcDesignEveryday.aspect.aspectRatio'),
                      value: `${aspect.ratioW}:${aspect.ratioH}`,
                      tone: 'success',
                    },
                    { label: t('calcDesignEveryday.aspect.decimal'), value: String(aspect.decimal) },
                    ...(aspect.ppi
                      ? [{ label: t('calcDesignEveryday.aspect.pixelDensity'), value: `${aspect.ppi} PPI` }]
                      : []),
                  ]}
                />
                <OptionGroup title={t('calcDesignEveryday.aspect.previewTitle')}>
                  <div className="flex flex-col items-center gap-3">
                    <svg
                      viewBox="0 0 420 260"
                      role="img"
                      aria-label={t('calcDesignEveryday.aspect.svgAria', {
                        width,
                        height,
                        ratioW: aspect.ratioW,
                        ratioH: aspect.ratioH,
                        diag,
                      })}
                      className="w-full max-w-md rounded-xl border border-border-default bg-surface-subtle"
                    >
                      <defs>
                        <linearGradient id="ogun-screen-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                          <stop offset="0%" stopColor="var(--cat-design-soft)" />
                          <stop offset="100%" stopColor="var(--surface-card)" />
                        </linearGradient>
                      </defs>

                      {/* Monitor stand (hidden for phone/tablet diagonals) */}
                      {!isMobileForm && (
                        <g className="text-text-muted">
                          <rect
                            x={cx - 10}
                            y={sy + screenH + bezel}
                            width={20}
                            height={20}
                            rx={2}
                            fill="currentColor"
                            opacity="0.35"
                          />
                          <rect
                            x={cx - Math.min(48, Math.max(26, screenW * 0.28))}
                            y={sy + screenH + bezel + 18}
                            width={Math.min(96, Math.max(52, screenW * 0.56))}
                            height={6}
                            rx={3}
                            fill="currentColor"
                            opacity="0.45"
                          />
                        </g>
                      )}

                      {/* Outer display bezel */}
                      <rect
                        x={sx - bezel}
                        y={sy - bezel}
                        width={screenW + bezel * 2}
                        height={screenH + bezel * 2}
                        rx={isMobileForm ? 12 : 8}
                        fill="var(--text-primary)"
                        opacity="0.9"
                      />

                      {/* Active screen area */}
                      <rect
                        x={sx}
                        y={sy}
                        width={screenW}
                        height={screenH}
                        rx={isMobileForm ? 6 : 3}
                        fill="url(#ogun-screen-grad)"
                        stroke="var(--cat-design)"
                        strokeWidth="1.5"
                      />

                      {/* Diagonal line */}
                      <line
                        x1={sx + 4}
                        y1={sy + screenH - 4}
                        x2={sx + screenW - 4}
                        y2={sy + 4}
                        stroke="var(--cat-design)"
                        strokeWidth="1.25"
                        strokeDasharray="4 4"
                        opacity="0.7"
                      />

                      {/* Center aspect ratio & diagonal badge */}
                      <text
                        x={cx}
                        y={cy - (aspect.ppi ? 4 : -4)}
                        textAnchor="middle"
                        fontSize="15"
                        fontWeight="700"
                        fontFamily="var(--font-mono, monospace)"
                        fill="var(--text-primary)"
                      >
                        {aspect.ratioW}:{aspect.ratioH}
                      </text>
                      {aspect.ppi && (
                        <text
                          x={cx}
                          y={cy + 14}
                          textAnchor="middle"
                          fontSize="11"
                          fontFamily="var(--font-mono, monospace)"
                          fill="var(--cat-design)"
                        >
                          {diag}" · {aspect.ppi} PPI
                        </text>
                      )}

                      {/* Width label along top */}
                      <text
                        x={cx}
                        y={Math.max(16, sy - bezel - 8)}
                        textAnchor="middle"
                        fontSize="11"
                        fontFamily="var(--font-mono, monospace)"
                        fill="var(--text-muted)"
                      >
                        {width} px ({physWIn.toFixed(1)}")
                      </text>

                      {/* Height label along right */}
                      <text
                        x={Math.min(410, sx + screenW + bezel + 8)}
                        y={cy + 4}
                        textAnchor="start"
                        fontSize="11"
                        fontFamily="var(--font-mono, monospace)"
                        fill="var(--text-muted)"
                      >
                        {height} px
                      </text>
                    </svg>

                    <p className="font-mono text-xs text-text-muted tabular-nums">
                      {t('calcDesignEveryday.aspect.physicalSize', {
                        wIn: physWIn.toFixed(1),
                        hIn: physHIn.toFixed(1),
                        wCm: physWCm.toFixed(1),
                        hCm: physHCm.toFixed(1),
                      })}
                    </p>
                  </div>
                </OptionGroup>
              </>
            );
          })()}
        </>
      }
    />
  );
}

export function CalcBillTool() {
  const { t } = useTranslation('tools-calc');
  const [subtotal, setSubtotal] = useState(120);
  const [tax, setTax] = useState(0);
  const [tip, setTip] = useState(0);
  const [discount, setDiscount] = useState(0);
  const [people, setPeople] = useState(4);
  const [bill, setBill] = useState<SplitBillResult | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        setError(null);
        setBill(
          await engines.util.computeSplitBill({
            subtotal,
            taxPercent: tax,
            tipPercent: tip,
            discountPercent: discount,
            people,
          }),
        );
      } catch (err) {
        setError(err);
      }
    }, 80);
    return () => clearTimeout(timer);
  }, [subtotal, tax, tip, discount, people]);

  return (
    <ToolShell
      tool={BILL_TOOL}
      cliCommand={BILL_TOOL.cliTemplate()}
      inputPanel={
        <OptionGroup title={t('calcDesignEveryday.bill.title')}>
          <SliderField
            label={t('calcDesignEveryday.bill.subtotal')}
            value={subtotal}
            min={1}
            max={2000}
            step={1}
            defaultValue={120}
            unit="$"
            onChange={setSubtotal}
          />
          <SliderField
            label={t('calcDesignEveryday.bill.tax')}
            value={tax}
            min={0}
            max={30}
            step={0.5}
            defaultValue={0}
            unit="%"
            onChange={setTax}
          />
          <SliderField
            label={t('calcDesignEveryday.bill.tip')}
            value={tip}
            min={0}
            max={40}
            step={1}
            defaultValue={0}
            unit="%"
            onChange={setTip}
          />
          <SliderField
            label={t('calcDesignEveryday.bill.discount')}
            value={discount}
            min={0}
            max={90}
            step={1}
            defaultValue={0}
            unit="%"
            onChange={setDiscount}
          />
          <SliderField
            label={t('calcDesignEveryday.bill.people')}
            value={people}
            min={1}
            max={30}
            step={1}
            defaultValue={4}
            onChange={setPeople}
          />
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {bill && (
            <OptionGroup title={t('calcDesignEveryday.bill.summaryTitle')}>
              <dl className="grid grid-cols-2 gap-3 font-mono text-sm tabular-nums">
                <div className="rounded-xl border border-border-default bg-surface-subtle p-3">
                  <dt className="text-xs text-text-muted">{t('calcDesignEveryday.bill.perPerson')}</dt>
                  <dd className="mt-1 text-2xl font-bold text-accent">
                    ${bill.perPerson.toFixed(2)}
                  </dd>
                </div>
                <div className="rounded-xl border border-border-default bg-surface-subtle p-3">
                  <dt className="text-xs text-text-muted">{t('calcDesignEveryday.bill.grandTotal')}</dt>
                  <dd className="mt-1 text-2xl font-bold text-text-primary">
                    ${bill.grandTotal.toFixed(2)}
                  </dd>
                </div>
                <div className="rounded-xl border border-border-default bg-surface-subtle p-3">
                  <dt className="text-xs text-text-muted">{t('calcDesignEveryday.bill.tax')}</dt>
                  <dd className="mt-1 font-semibold">${bill.taxAmount.toFixed(2)}</dd>
                </div>
                <div className="rounded-xl border border-border-default bg-surface-subtle p-3">
                  <dt className="text-xs text-text-muted">{t('calcDesignEveryday.bill.tip')}</dt>
                  <dd className="mt-1 font-semibold">${bill.tipAmount.toFixed(2)}</dd>
                </div>
              </dl>
            </OptionGroup>
          )}
        </>
      }
    />
  );
}

export function CalcPomodoroTool() {
  const { t } = useTranslation('tools-calc');
  const [pomoMins, setPomoMins] = useState(25);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [sessions, setSessions] = useState<number>(() => {
    try {
      return Number(localStorage.getItem(POMO_KEY) || '0');
    } catch {
      return 0;
    }
  });

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          setSessions((s) => {
            const next = s + 1;
            try {
              localStorage.setItem(POMO_KEY, String(next));
            } catch {
              // ignore
            }
            return next;
          });
          return pomoMins * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [running, pomoMins]);

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  return (
    <ToolShell
      tool={POMODORO_TOOL}
      cliCommand={POMODORO_TOOL.cliTemplate()}
      inputPanel={
        <OptionGroup title={t('calcDesignEveryday.pomodoro.settingsTitle')}>
          <SliderField
            label={t('calcDesignEveryday.pomodoro.focusInterval')}
            value={pomoMins}
            min={5}
            max={60}
            step={5}
            defaultValue={25}
            unit="min"
            onChange={(m) => {
              setPomoMins(m);
              setRunning(false);
              setSecondsLeft(m * 60);
            }}
          />
        </OptionGroup>
      }
      outputPanel={
        <OptionGroup title={t('calcDesignEveryday.pomodoro.timerTitle')}>
          <div className="flex flex-col items-center gap-4 py-4">
            <p className="font-mono text-6xl font-bold tabular-nums text-accent">
              {mm}:{ss}
            </p>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setRunning((r) => !r)}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-accent-foreground"
              >
                {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                {running
                  ? t('calcDesignEveryday.pomodoro.pause')
                  : t('calcDesignEveryday.pomodoro.startFocus')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setRunning(false);
                  setSecondsLeft(pomoMins * 60);
                }}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-default bg-surface-subtle px-4 text-sm font-medium text-text-primary"
              >
                <RotateCcw className="h-4 w-4" />
                {t('calcDesignEveryday.pomodoro.reset')}
              </button>
            </div>
            <p className="font-mono text-xs tabular-nums text-text-muted">
              {t('calcDesignEveryday.pomodoro.completedSessions', { count: sessions })}
            </p>
          </div>
        </OptionGroup>
      }
    />
  );
}

export default DesignContrastTool;
