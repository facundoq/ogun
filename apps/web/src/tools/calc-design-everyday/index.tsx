import { Pause, Play, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  ErrorBanner,
  OptionGroup,
  ResultStatBar,
  SegmentedControl,
  SliderField,
  ToolShell,
} from '../../components/ui';
import {
  engines,
  type AspectRatioResult,
  type ContrastResult,
  type SplitBillResult,
} from '../../engines';
import { getToolById } from '../../registry/tools';

const TOOL = getToolById('calc-design-everyday');
const POMO_KEY = 'ogun-pomodoro-sessions';

export default function CalcDesignEverydayTool() {
  const [tab, setTab] = useState<'wcag' | 'aspect' | 'bill' | 'pomodoro'>('wcag');

  // WCAG
  const [fg, setFg] = useState('#0F172A');
  const [bg, setBg] = useState('#F8FAFC');
  const [contrast, setContrast] = useState<ContrastResult | null>(null);

  // Aspect Ratio
  const [width, setWidth] = useState(1920);
  const [height, setHeight] = useState(1080);
  const [diag, setDiag] = useState(27);
  const [aspect, setAspect] = useState<AspectRatioResult | null>(null);

  // Split Bill
  const [subtotal, setSubtotal] = useState(120);
  const [tax, setTax] = useState(8);
  const [tip, setTip] = useState(15);
  const [discount, setDiscount] = useState(0);
  const [people, setPeople] = useState(4);
  const [bill, setBill] = useState<SplitBillResult | null>(null);

  // Pomodoro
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

  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        setError(null);
        if (tab === 'wcag') {
          setContrast(await engines.util.checkWcagContrast(fg, bg));
        } else if (tab === 'aspect') {
          setAspect(await engines.util.computeAspectRatio(width, height, diag));
        } else if (tab === 'bill') {
          setBill(
            await engines.util.computeSplitBill({
              subtotal,
              taxPercent: tax,
              tipPercent: tip,
              discountPercent: discount,
              people,
            }),
          );
        }
      } catch (err) {
        setError(err);
      }
    }, 80);
    return () => clearTimeout(timer);
  }, [tab, fg, bg, width, height, diag, subtotal, tax, tip, discount, people]);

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

  const inputPanel = (
    <OptionGroup title="Design & Everyday Utility">
      <SegmentedControl
        options={[
          { value: 'wcag', label: 'WCAG' },
          { value: 'aspect', label: 'Aspect/DPI' },
          { value: 'bill', label: 'Split Bill' },
          { value: 'pomodoro', label: 'Pomodoro' },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'wcag' && (
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5 text-xs font-semibold text-text-muted">
            Foreground
            <div className="flex items-center gap-2">
              <input type="color" value={fg} onChange={(e) => setFg(e.target.value)} className="h-11 w-12 rounded-lg border border-border-default" />
              <input type="text" value={fg} onChange={(e) => setFg(e.target.value)} className="min-h-11 w-full rounded-xl border border-border-default bg-surface-subtle px-2.5 font-mono text-xs text-text-primary" />
            </div>
          </label>
          <label className="flex flex-col gap-1.5 text-xs font-semibold text-text-muted">
            Background
            <div className="flex items-center gap-2">
              <input type="color" value={bg} onChange={(e) => setBg(e.target.value)} className="h-11 w-12 rounded-lg border border-border-default" />
              <input type="text" value={bg} onChange={(e) => setBg(e.target.value)} className="min-h-11 w-full rounded-xl border border-border-default bg-surface-subtle px-2.5 font-mono text-xs text-text-primary" />
            </div>
          </label>
        </div>
      )}

      {tab === 'aspect' && (
        <>
          <SliderField label="Width (px)" value={width} min={100} max={7680} step={10} defaultValue={1920} onChange={setWidth} />
          <SliderField label="Height (px)" value={height} min={100} max={4320} step={10} defaultValue={1080} onChange={setHeight} />
          <SliderField label="Screen Diagonal" value={diag} min={4} max={85} step={0.5} defaultValue={27} unit="in" onChange={setDiag} />
        </>
      )}

      {tab === 'bill' && (
        <>
          <SliderField label="Subtotal" value={subtotal} min={1} max={2000} step={1} defaultValue={120} unit="$" onChange={setSubtotal} />
          <SliderField label="Tax" value={tax} min={0} max={30} step={0.5} defaultValue={8} unit="%" onChange={setTax} />
          <SliderField label="Tip" value={tip} min={0} max={40} step={1} defaultValue={15} unit="%" onChange={setTip} />
          <SliderField label="Discount" value={discount} min={0} max={90} step={1} defaultValue={0} unit="%" onChange={setDiscount} />
          <SliderField label="People" value={people} min={1} max={30} step={1} defaultValue={4} onChange={setPeople} />
        </>
      )}

      {tab === 'pomodoro' && (
        <SliderField
          label="Focus Interval"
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
      )}
    </OptionGroup>
  );

  const outputPanel = (
    <>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      {tab === 'wcag' && contrast && (
        <>
          <ResultStatBar
            items={[
              { label: 'Ratio', value: `${contrast.ratio}:1`, tone: contrast.aaNormal ? 'success' : 'danger' },
              { label: 'AA Normal', value: contrast.aaNormal ? 'PASS' : 'FAIL', tone: contrast.aaNormal ? 'success' : 'danger' },
              { label: 'AAA Normal', value: contrast.aaaNormal ? 'PASS' : 'FAIL', tone: contrast.aaaNormal ? 'success' : 'warning' },
            ]}
          />
          <div
            className="rounded-2xl border border-border-default p-6 text-center"
            style={{ backgroundColor: contrast.background, color: contrast.foreground }}
          >
            <p className="text-2xl font-bold">Precision Contrast Preview</p>
            <p className="mt-2 text-sm">
              Body text requires at least 4.5:1 for WCAG AA and 7.0:1 for WCAG AAA.
            </p>
          </div>
        </>
      )}

      {tab === 'aspect' && aspect && (
        <ResultStatBar
          items={[
            { label: 'Aspect Ratio', value: `${aspect.ratioW}:${aspect.ratioH}`, tone: 'success' },
            { label: 'Decimal', value: String(aspect.decimal) },
            ...(aspect.ppi ? [{ label: 'Pixel Density', value: `${aspect.ppi} PPI` }] : []),
          ]}
        />
      )}

      {tab === 'bill' && bill && (
        <OptionGroup title="Bill Summary">
          <dl className="grid grid-cols-2 gap-3 font-mono text-sm tabular-nums">
            <div className="rounded-xl border border-border-default bg-surface-subtle p-3">
              <dt className="text-xs text-text-muted">Per Person</dt>
              <dd className="mt-1 text-2xl font-bold text-accent">${bill.perPerson.toFixed(2)}</dd>
            </div>
            <div className="rounded-xl border border-border-default bg-surface-subtle p-3">
              <dt className="text-xs text-text-muted">Grand Total</dt>
              <dd className="mt-1 text-2xl font-bold text-text-primary">${bill.grandTotal.toFixed(2)}</dd>
            </div>
            <div className="rounded-xl border border-border-default bg-surface-subtle p-3">
              <dt className="text-xs text-text-muted">Tax</dt>
              <dd className="mt-1 font-semibold">${bill.taxAmount.toFixed(2)}</dd>
            </div>
            <div className="rounded-xl border border-border-default bg-surface-subtle p-3">
              <dt className="text-xs text-text-muted">Tip</dt>
              <dd className="mt-1 font-semibold">${bill.tipAmount.toFixed(2)}</dd>
            </div>
          </dl>
        </OptionGroup>
      )}

      {tab === 'pomodoro' && (
        <OptionGroup title="Offline Focus Timer">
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
                {running ? 'Pause' : 'Start Focus'}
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
                Reset
              </button>
            </div>
            <p className="font-mono text-xs tabular-nums text-text-muted">
              Completed local focus sessions: {sessions}
            </p>
          </div>
        </OptionGroup>
      )}
    </>
  );

  return (
    <ToolShell
      tool={TOOL}
      cliCommand={TOOL.cliTemplate({ tab, fg, bg, width, height })}
      inputPanel={inputPanel}
      outputPanel={outputPanel}
    />
  );
}
