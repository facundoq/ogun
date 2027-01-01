import { ArrowLeftRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ErrorBanner,
  OptionGroup,
  ResultStatBar,
  SegmentedControl,
  ToolShell,
} from '../../components/ui';
import { engines, type ProgrammerBases, type UnitConversionResult } from '../../engines';
import { useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';

const SCIENTIFIC_TOOL = getToolById('calc-scientific');
const PROGRAMMER_TOOL = getToolById('calc-programmer');
const UNITS_TOOL = getToolById('calc-units');

const UNIT_CATEGORIES: Record<string, string[]> = {
  length: ['m', 'km', 'cm', 'mm', 'mi', 'yd', 'ft', 'in', 'nmi'],
  weight: ['kg', 'g', 'mg', 'lb', 'oz', 't'],
  temperature: ['c', 'f', 'k'],
  volume: ['l', 'ml', 'gal', 'qt', 'pt', 'cup', 'floz', 'm3'],
  speed: ['m/s', 'km/h', 'mph', 'kn'],
  area: ['m2', 'km2', 'cm2', 'ft2', 'yd2', 'acre', 'ha'],
  data: ['b', 'kb', 'mb', 'gb', 'tb', 'kib', 'mib', 'gib', 'tib', 'bit'],
  time: ['ms', 's', 'min', 'h', 'd', 'wk', 'yr'],
};

export function CalcScientificTool() {
  const { t } = useTranslation('tools-calc');
  const [expr, setExpr] = useState('sqrt(144) + 2^8 - pi * 2');
  const [evalRes, setEvalRes] = useState<number | null>(null);
  const [error, setError] = useState<unknown>(null);

  useToolHandoff('calc-scientific', {
    onText: (incoming) => setExpr(incoming.trim()),
  });

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        setError(null);
        if (!expr.trim()) return setEvalRes(null);
        setEvalRes(await engines.util.evalExpression(expr));
      } catch (err) {
        setError(err);
      }
    }, 80);
    return () => clearTimeout(timer);
  }, [expr]);

  return (
    <ToolShell
      tool={SCIENTIFIC_TOOL}
      cliCommand={SCIENTIFIC_TOOL.cliTemplate({ expr })}
      inputPanel={
        <OptionGroup title={t('calcMathUnits.scientific.title')}>
          <div className="flex flex-col gap-2">
            <label htmlFor="calc-math-expr" className="text-sm font-medium">
              {t('calcMathUnits.scientific.expressionLabel')}
            </label>
            <input
              id="calc-math-expr"
              type="text"
              value={expr}
              onChange={(e) => setExpr(e.target.value)}
              placeholder={t('calcMathUnits.scientific.expressionPlaceholder')}
              className="min-h-12 rounded-xl border border-border-default bg-surface-subtle px-3.5 font-mono text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
            <p className="text-xs text-text-muted">
              {t('calcMathUnits.scientific.supportedHint')}
            </p>
          </div>
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {evalRes !== null && (
            <OptionGroup title={t('calcMathUnits.scientific.resultTitle')}>
              <p className="font-mono text-3xl font-bold tabular-nums text-accent break-all">
                {Number(evalRes.toPrecision(12))}
              </p>
            </OptionGroup>
          )}
        </>
      }
    />
  );
}

export function CalcProgrammerTool() {
  const { t } = useTranslation('tools-calc');
  const [progA, setProgA] = useState('0xFF');
  const [progOp, setProgOp] = useState<'none' | 'and' | 'or' | 'xor' | 'shl' | 'shr' | 'not'>('none');
  const [progB, setProgB] = useState('0x0F');
  const [progRes, setProgRes] = useState<ProgrammerBases | null>(null);
  const [error, setError] = useState<unknown>(null);

  useToolHandoff('calc-programmer', {
    onText: (incoming) => setProgA(incoming.trim()),
  });

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        setError(null);
        if (progOp === 'none') {
          setProgRes(await engines.util.programmerConvert(progA));
        } else {
          setProgRes(await engines.util.programmerBitwise(progA, progOp, progB));
        }
      } catch (err) {
        setError(err);
      }
    }, 80);
    return () => clearTimeout(timer);
  }, [progA, progOp, progB]);

  const opSymbol: Record<string, string> = {
    and: '&',
    or: '|',
    xor: '^',
    shl: '<<',
    shr: '>>',
  };
  const cliExpr =
    progOp === 'none'
      ? progA
      : progOp === 'not'
        ? `~${progA}`
        : `${progA} ${opSymbol[progOp]} ${progB}`;

  return (
    <ToolShell
      tool={PROGRAMMER_TOOL}
      cliCommand={PROGRAMMER_TOOL.cliTemplate({ expr: cliExpr })}
      inputPanel={
        <OptionGroup title={t('calcMathUnits.programmer.title')}>
          <div className="flex flex-col gap-3">
            <input
              type="text"
              aria-label={t('calcMathUnits.programmer.valueALabel')}
              value={progA}
              onChange={(e) => setProgA(e.target.value)}
              placeholder={t('calcMathUnits.programmer.valueAPlaceholder')}
              className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3.5 font-mono text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
            <SegmentedControl
              label={t('calcMathUnits.programmer.bitwiseLabel')}
              options={[
                { value: 'none', label: t('calcMathUnits.programmer.opConvert') },
                { value: 'and', label: t('calcMathUnits.programmer.opAnd') },
                { value: 'or', label: t('calcMathUnits.programmer.opOr') },
                { value: 'xor', label: t('calcMathUnits.programmer.opXor') },
                { value: 'shl', label: '<<' },
                { value: 'shr', label: '>>' },
                { value: 'not', label: t('calcMathUnits.programmer.opNot') },
              ]}
              value={progOp}
              onChange={setProgOp}
            />
            {progOp !== 'none' && progOp !== 'not' && (
              <input
                type="text"
                aria-label={t('calcMathUnits.programmer.valueBLabel')}
                value={progB}
                onChange={(e) => setProgB(e.target.value)}
                placeholder={t('calcMathUnits.programmer.valueBPlaceholder')}
                className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3.5 font-mono text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
            )}
          </div>
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {progRes && (
            <OptionGroup title={t('calcMathUnits.programmer.basesTitle')}>
              <dl className="flex flex-col gap-2.5 font-mono text-sm tabular-nums">
                {[
                  [t('calcMathUnits.programmer.decSigned'), progRes.decimal],
                  [t('calcMathUnits.programmer.decUnsigned'), progRes.unsigned],
                  [t('calcMathUnits.programmer.hex'), progRes.hex],
                  [t('calcMathUnits.programmer.bin'), progRes.binary],
                  [t('calcMathUnits.programmer.oct'), progRes.octal],
                ].map(([label, val]) => (
                  <div
                    key={label}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-default bg-surface-subtle px-3.5 py-2.5"
                  >
                    <dt className="text-xs font-semibold text-text-muted">{label}</dt>
                    <dd className="break-all font-semibold text-text-primary">{val}</dd>
                  </div>
                ))}
              </dl>
            </OptionGroup>
          )}
        </>
      }
    />
  );
}

export function CalcUnitsTool() {
  const { t } = useTranslation('tools-calc');
  const [unitCat, setUnitCat] = useState<string>('length');
  const [unitVal, setUnitVal] = useState('1');
  const [unitFrom, setUnitFrom] = useState('km');
  const [unitTo, setUnitTo] = useState('mi');
  const [unitRes, setUnitRes] = useState<UnitConversionResult | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        setError(null);
        const v = Number(unitVal);
        if (!Number.isFinite(v)) return;
        setUnitRes(await engines.util.convertUnit(unitCat, v, unitFrom, unitTo));
      } catch (err) {
        setError(err);
      }
    }, 80);
    return () => clearTimeout(timer);
  }, [unitCat, unitVal, unitFrom, unitTo]);

  const handleInvert = () => {
    setUnitFrom(unitTo);
    setUnitTo(unitFrom);
    if (unitRes && Number.isFinite(unitRes.output)) {
      setUnitVal(String(Number(unitRes.output.toPrecision(10))));
    }
  };

  return (
    <ToolShell
      tool={UNITS_TOOL}
      cliCommand={UNITS_TOOL.cliTemplate({ unitCat, unitVal, unitFrom, unitTo })}
      inputPanel={
        <OptionGroup title={t('calcMathUnits.units.title')}>
          <div className="flex flex-col gap-3">
            <select
              value={unitCat}
              onChange={(e) => {
                const next = e.target.value;
                setUnitCat(next);
                const list = UNIT_CATEGORIES[next];
                setUnitFrom(list[0]);
                setUnitTo(list[1] ?? list[0]);
              }}
              aria-label={t('calcMathUnits.units.categoryAria')}
              className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3 text-sm text-text-primary"
            >
              {Object.keys(UNIT_CATEGORIES).map((c) => (
                <option key={c} value={c}>
                  {t(`calcMathUnits.unitCategories.${c as keyof typeof UNIT_CATEGORIES}`, {
                    defaultValue: c.toUpperCase(),
                  })}
                </option>
              ))}
            </select>
            <input
              type="number"
              aria-label={t('calcMathUnits.units.valueAria')}
              value={unitVal}
              onChange={(e) => setUnitVal(e.target.value)}
              className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3.5 font-mono text-sm tabular-nums text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
            <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
              <select
                value={unitFrom}
                onChange={(e) => setUnitFrom(e.target.value)}
                aria-label={t('calcMathUnits.units.fromAria')}
                className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-sm text-text-primary"
              >
                {UNIT_CATEGORIES[unitCat].map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleInvert}
                aria-label={t('calcMathUnits.units.invertAria')}
                title={t('calcMathUnits.units.invertTitle')}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-border-default bg-surface-card px-3 text-xs font-semibold text-text-primary hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <ArrowLeftRight className="h-4 w-4 text-accent" aria-hidden="true" />
                <span>{t('calcMathUnits.units.invert')}</span>
              </button>
              <select
                value={unitTo}
                onChange={(e) => setUnitTo(e.target.value)}
                aria-label={t('calcMathUnits.units.toAria')}
                className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-sm text-text-primary"
              >
                {UNIT_CATEGORIES[unitCat].map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {unitRes && (
            <>
              <ResultStatBar
                items={[
                  {
                    label: t('calcMathUnits.units.categoryStat'),
                    value: t(
                      `calcMathUnits.unitCategories.${unitRes.category as keyof typeof UNIT_CATEGORIES}`,
                      { defaultValue: unitRes.category.toUpperCase() },
                    ),
                  },
                  { label: t('calcMathUnits.units.pairStat'), value: `${unitRes.from} → ${unitRes.to}` },
                ]}
              />
              <OptionGroup title={t('calcMathUnits.units.convertedTitle')}>
                <p className="font-mono text-3xl font-bold tabular-nums text-accent break-all">
                  {Number(unitRes.output.toPrecision(10))} {unitRes.to}
                </p>
              </OptionGroup>
            </>
          )}
        </>
      }
    />
  );
}

export default CalcScientificTool;
