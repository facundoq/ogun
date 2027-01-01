import { Download } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActionBar,
  ErrorBanner,
  OptionGroup,
  ResultStatBar,
  SegmentedControl,
  SliderField,
  ToolShell,
} from '../../components/ui';
import {
  COMPOUNDING_OPTIONS,
  compoundScheduleToCsv,
  computeCompoundInterest,
  CURRENCY_SYMBOLS,
  formatMoney,
  type CompoundingFrequency,
  type ContributionFrequency,
  type ContributionTiming,
  type CurrencyCode,
} from '../../engines/compoundInterest';
import { saveFile, useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';
import { CompoundChart, type CompoundChartMode } from './CompoundChart';

const COMPOUND_TOOL = getToolById('calc-compound');

const PRINCIPAL_PRESETS = [1000, 10000, 50000, 100000] as const;

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border-default bg-surface-subtle p-2.5">
      <dt className="text-[11px] font-medium text-text-muted">{label}</dt>
      <dd className="mt-0.5 break-all font-mono text-sm font-semibold tabular-nums text-text-primary">
        {value}
      </dd>
    </div>
  );
}

export function CalcCompoundTool() {
  const { t } = useTranslation('tools-calc');
  const [currency, setCurrency] = useState<CurrencyCode>('USD');

  const currencyOptions = useMemo(
    () =>
      [
        { value: 'USD', label: t('calcCompound.currencyOptions.USD') },
        { value: 'EUR', label: t('calcCompound.currencyOptions.EUR') },
        { value: 'GBP', label: t('calcCompound.currencyOptions.GBP') },
        { value: 'JPY', label: t('calcCompound.currencyOptions.JPY') },
      ] as const,
    [t],
  );
  const contributionFreqOptions = useMemo(
    () =>
      [
        { value: 'none', label: t('calcCompound.contributionFreq.none') },
        { value: 'monthly', label: t('calcCompound.contributionFreq.monthly') },
        { value: 'quarterly', label: t('calcCompound.contributionFreq.quarterly') },
        { value: 'annually', label: t('calcCompound.contributionFreq.annually') },
      ] as const,
    [t],
  );
  const timingOptions = useMemo(
    () =>
      [
        { value: 'end', label: t('calcCompound.timing.end') },
        { value: 'beginning', label: t('calcCompound.timing.beginning') },
      ] as const,
    [t],
  );
  const chartModeOptions = useMemo(
    () =>
      [
        { value: 'stacked', label: t('calcCompound.chartModes.stacked') },
        { value: 'curve', label: t('calcCompound.chartModes.curve') },
      ] as const,
    [t],
  );
  const [principalText, setPrincipalText] = useState('10000');
  const [annualRate, setAnnualRate] = useState(7);
  const [years, setYears] = useState(10);
  const [compoundingFrequency, setCompoundingFrequency] =
    useState<CompoundingFrequency>('monthly');
  const [contributionText, setContributionText] = useState('200');
  const [contributionFrequency, setContributionFrequency] =
    useState<ContributionFrequency>('monthly');
  const [contributionTiming, setContributionTiming] = useState<ContributionTiming>('end');
  const [inflationRate, setInflationRate] = useState(0);
  const [chartMode, setChartMode] = useState<CompoundChartMode>('stacked');

  useToolHandoff('calc-compound', {
    onText: (incoming) => {
      const cleaned = incoming.replace(/[$€£¥,\s]/g, '');
      const parsed = Number(cleaned);
      if (Number.isFinite(parsed) && parsed > 0) {
        setPrincipalText(String(parsed));
      }
    },
  });

  const analysis = useMemo(() => {
    try {
      const principal = principalText.trim() === '' ? NaN : Number(principalText);
      const contributionAmount =
        contributionFrequency === 'none'
          ? 0
          : contributionText.trim() === ''
            ? NaN
            : Number(contributionText);

      const result = computeCompoundInterest({
        principal,
        annualRatePercent: annualRate,
        years,
        compoundingFrequency,
        contributionAmount,
        contributionFrequency,
        contributionTiming,
        inflationRatePercent: inflationRate,
      });
      return { result, error: null };
    } catch (err) {
      return { result: null, error: err };
    }
  }, [
    principalText,
    annualRate,
    years,
    compoundingFrequency,
    contributionText,
    contributionFrequency,
    contributionTiming,
    inflationRate,
  ]);

  const result = analysis.result;

  const csvText = useMemo(() => (result ? compoundScheduleToCsv(result) : null), [result]);

  const summaryJson = useMemo(() => {
    if (!result) return null;
    return JSON.stringify(
      {
        currency,
        input: result.input,
        finalBalance: Number(result.finalBalance.toFixed(2)),
        totalPrincipal: Number(result.totalPrincipal.toFixed(2)),
        totalContributions: Number(result.totalContributions.toFixed(2)),
        totalInvested: Number(result.totalInvested.toFixed(2)),
        totalInterest: Number(result.totalInterest.toFixed(2)),
        interestSharePercent: Number(result.interestSharePercent.toFixed(2)),
        effectiveAnnualRatePercent: Number(result.effectiveAnnualRatePercent.toFixed(4)),
        realFinalBalance: Number(result.realFinalBalance.toFixed(2)),
        growthMultiple: Number(result.growthMultiple.toFixed(4)),
        ruleOf72Years: result.ruleOf72Years ? Number(result.ruleOf72Years.toFixed(2)) : null,
        exactDoublingYears: result.exactDoublingYears
          ? Number(result.exactDoublingYears.toFixed(2))
          : null,
        schedule: result.schedule.map((r) => ({
          year: r.year,
          startingBalance: Number(r.startingBalance.toFixed(2)),
          yearContributions: Number(r.yearContributions.toFixed(2)),
          yearInterest: Number(r.yearInterest.toFixed(2)),
          cumulativeInvested: Number(r.cumulativeInvested.toFixed(2)),
          cumulativeInterest: Number(r.cumulativeInterest.toFixed(2)),
          endingBalance: Number(r.endingBalance.toFixed(2)),
          realEndingBalance: Number(r.realEndingBalance.toFixed(2)),
        })),
      },
      null,
      2,
    );
  }, [result, currency]);

  const csvBytes = useMemo(
    () => (csvText ? new TextEncoder().encode(csvText) : null),
    [csvText],
  );

  const handleDownloadJson = async () => {
    if (!summaryJson) return;
    await saveFile(
      new TextEncoder().encode(summaryJson),
      'compound-interest-summary.json',
      'application/json',
    );
  };

  const symbol = CURRENCY_SYMBOLS[currency];
  const showReal = inflationRate > 0;

  return (
    <ToolShell
      tool={COMPOUND_TOOL}
      cliCommand={COMPOUND_TOOL.cliTemplate()}
      inputPanel={
        <>
          <OptionGroup title={t('calcCompound.params.investmentTitle')}>
            <SegmentedControl
              label={t('calcCompound.params.currency')}
              options={currencyOptions}
              value={currency}
              onChange={setCurrency}
            />

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="compound-principal"
                className="text-sm font-medium text-text-primary"
              >
                {t('calcCompound.params.initialPrincipalLabel', { symbol })}
              </label>
              <input
                id="compound-principal"
                type="number"
                step={100}
                value={principalText}
                onChange={(e) => setPrincipalText(e.target.value)}
                className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3.5 font-mono text-sm tabular-nums text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
              <div className="flex flex-wrap gap-1.5">
                {PRINCIPAL_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setPrincipalText(String(preset))}
                    className="inline-flex min-h-8 items-center rounded-lg border border-border-default bg-surface-subtle px-2.5 font-mono text-xs text-text-primary hover:border-accent"
                  >
                    {symbol}
                    {preset.toLocaleString('en-US')}
                  </button>
                ))}
              </div>
            </div>

            <SliderField
              label={t('calcCompound.params.annualRate')}
              value={annualRate}
              min={0}
              max={50}
              step={0.1}
              defaultValue={7}
              unit="%"
              onChange={setAnnualRate}
            />

            <SliderField
              label={t('calcCompound.params.timeHorizon')}
              value={years}
              min={1}
              max={60}
              step={1}
              defaultValue={10}
              unit="yr"
              onChange={setYears}
            />

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="compound-frequency"
                className="text-sm font-medium text-text-primary"
              >
                {t('calcCompound.params.compoundingFrequency')}
              </label>
              <select
                id="compound-frequency"
                value={compoundingFrequency}
                onChange={(e) => setCompoundingFrequency(e.target.value as CompoundingFrequency)}
                className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3 text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
              >
                {COMPOUNDING_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {t(`calcCompound.compounding.${opt.value}`)}
                  </option>
                ))}
              </select>
            </div>
          </OptionGroup>

          <OptionGroup title={t('calcCompound.params.contributionsTitle')}>
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="compound-contribution"
                className="text-sm font-medium text-text-primary"
              >
                {t('calcCompound.params.regularContributionLabel', { symbol })}
              </label>
              <input
                id="compound-contribution"
                type="number"
                step={50}
                value={contributionText}
                onChange={(e) => setContributionText(e.target.value)}
                disabled={contributionFrequency === 'none'}
                className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3.5 font-mono text-sm tabular-nums text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40 disabled:opacity-50"
              />
            </div>

            <SegmentedControl
              label={t('calcCompound.params.contributionFrequency')}
              options={contributionFreqOptions}
              value={contributionFrequency}
              onChange={setContributionFrequency}
            />

            {contributionFrequency !== 'none' && (
              <SegmentedControl
                label={t('calcCompound.params.contributionTiming')}
                options={timingOptions}
                value={contributionTiming}
                onChange={setContributionTiming}
              />
            )}

            <SliderField
              label={t('calcCompound.params.annualInflationRate')}
              value={inflationRate}
              min={0}
              max={20}
              step={0.1}
              defaultValue={0}
              unit="%"
              onChange={setInflationRate}
            />
          </OptionGroup>
        </>
      }
      outputPanel={
        <>
          <ErrorBanner error={analysis.error} />
          {result && (
            <>
              <ResultStatBar
                items={[
                  {
                    label: t('calcCompound.results.finalBalance'),
                    value: formatMoney(result.finalBalance, currency),
                    tone: 'success',
                  },
                  {
                    label: t('calcCompound.results.totalInterest'),
                    value: formatMoney(result.totalInterest, currency),
                    tone: 'success',
                  },
                  {
                    label: t('calcCompound.results.totalInvested'),
                    value: formatMoney(result.totalInvested, currency),
                  },
                  {
                    label: t('calcCompound.results.effectiveApy'),
                    value: `${result.effectiveAnnualRatePercent.toFixed(2)}%`,
                  },
                  ...(showReal
                    ? [
                        {
                          label: t('calcCompound.results.realValue'),
                          value: formatMoney(result.realFinalBalance, currency),
                        },
                      ]
                    : []),
                ]}
              />

              <OptionGroup title={t('calcCompound.results.growthTitle')}>
                <SegmentedControl
                  label={t('calcCompound.results.chartType')}
                  options={chartModeOptions}
                  value={chartMode}
                  onChange={setChartMode}
                />
                <CompoundChart result={result} currency={currency} mode={chartMode} />
              </OptionGroup>

              <OptionGroup title={t('calcCompound.results.summaryTitle')}>
                <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  <MetricCard
                    label={t('calcCompound.results.initialPrincipal')}
                    value={formatMoney(result.totalPrincipal, currency)}
                  />
                  <MetricCard
                    label={t('calcCompound.results.regularContributions')}
                    value={formatMoney(result.totalContributions, currency)}
                  />
                  <MetricCard
                    label={t('calcCompound.results.totalInterest')}
                    value={formatMoney(result.totalInterest, currency)}
                  />
                  <MetricCard
                    label={t('calcCompound.results.interestShare')}
                    value={`${result.interestSharePercent.toFixed(1)}%`}
                  />
                  <MetricCard
                    label={t('calcCompound.results.growthMultiple')}
                    value={`${result.growthMultiple.toFixed(2)}×`}
                  />
                  <MetricCard
                    label={t('calcCompound.results.doublingTime')}
                    value={
                      result.exactDoublingYears !== null && result.ruleOf72Years !== null
                        ? t('calcCompound.results.doublingTimeValue', {
                            exact: result.exactDoublingYears.toFixed(1),
                            rule: result.ruleOf72Years.toFixed(1),
                          })
                        : '—'
                    }
                  />
                  {showReal && (
                    <MetricCard
                      label={t('calcCompound.results.realFinalBalance')}
                      value={formatMoney(result.realFinalBalance, currency)}
                    />
                  )}
                </dl>
              </OptionGroup>

              <OptionGroup title={t('calcCompound.results.scheduleTitle')}>
                <div className="max-h-80 overflow-auto rounded-xl border border-border-default">
                  <table className="w-full text-left font-mono text-xs tabular-nums">
                    <thead className="sticky top-0 bg-surface-subtle text-text-muted">
                      <tr>
                        <th className="px-3 py-2 font-sans font-semibold">
                          {t('calcCompound.results.colYear')}
                        </th>
                        <th className="px-3 py-2 text-right font-sans font-semibold">
                          {t('calcCompound.results.colStart')}
                        </th>
                        <th className="px-3 py-2 text-right font-sans font-semibold">
                          {t('calcCompound.results.colContributions')}
                        </th>
                        <th className="px-3 py-2 text-right font-sans font-semibold">
                          {t('calcCompound.results.colInterest')}
                        </th>
                        <th className="px-3 py-2 text-right font-sans font-semibold">
                          {t('calcCompound.results.colEndingBalance')}
                        </th>
                        {showReal && (
                          <th className="px-3 py-2 text-right font-sans font-semibold">
                            {t('calcCompound.results.realValue')}
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-default">
                      {result.schedule.map((row) => (
                        <tr key={row.year} className="bg-surface-card">
                          <td className="px-3 py-2 font-sans font-medium text-text-muted">
                            {row.year}
                          </td>
                          <td className="px-3 py-2 text-right text-text-primary">
                            {formatMoney(row.startingBalance, currency)}
                          </td>
                          <td className="px-3 py-2 text-right text-text-primary">
                            {formatMoney(row.yearContributions, currency)}
                          </td>
                          <td className="px-3 py-2 text-right text-status-success">
                            {formatMoney(row.yearInterest, currency)}
                          </td>
                          <td className="px-3 py-2 text-right font-semibold text-text-primary">
                            {formatMoney(row.endingBalance, currency)}
                          </td>
                          {showReal && (
                            <td className="px-3 py-2 text-right text-text-muted">
                              {formatMoney(row.realEndingBalance, currency)}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </OptionGroup>

              {csvText && csvBytes && (
                <ActionBar
                  copyValue={csvText}
                  outputDataType="data"
                  binary={{
                    bytes: csvBytes,
                    filename: 'compound-interest-schedule.csv',
                    mimeType: 'text/csv',
                  }}
                  extra={
                    <button
                      type="button"
                      onClick={() => void handleDownloadJson()}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border-default bg-surface-subtle px-3.5 text-xs font-semibold text-text-primary hover:border-accent"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('calcCompound.results.jsonSummary')}
                    </button>
                  }
                />
              )}
            </>
          )}
        </>
      }
    />
  );
}

export default CalcCompoundTool;
