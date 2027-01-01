import { Upload } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActionBar,
  ErrorBanner,
  OptionGroup,
  ResultStatBar,
  SegmentedControl,
  SliderField,
  ToggleField,
  ToolShell,
} from '../../components/ui';
import {
  computeBivariateStats,
  computeUnivariateStats,
  extractDataset,
  formatStatNumber,
  parseNumericTable,
  type DimensionPreference,
  type HistogramRule,
  type UnivariateStats,
} from '../../engines/statistics';
import { useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';
import { Plot1DView, Plot2DView, type Plot1DKind, type Plot2DKind } from './StatPlots';

const STATS_TOOL = getToolById('calc-stats');

const SAMPLE_1D = [
  'ResponseTimeMs',
  '118',
  '124',
  '127',
  '131',
  '134',
  '136',
  '139',
  '141',
  '142',
  '145',
  '148',
  '151',
  '154',
  '159',
  '163',
  '168',
  '174',
  '215',
].join('\n');

const SAMPLE_2D = [
  'StudyHours,ExamScore',
  '1.0,46',
  '1.5,52',
  '2.0,55',
  '2.5,60',
  '3.0,63',
  '3.5,68',
  '4.0,71',
  '4.5,74',
  '5.0,79',
  '5.5,82',
  '6.0,85',
  '6.5,88',
  '7.0,91',
  '7.5,94',
  '8.0,96',
].join('\n');

function StatCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border-default bg-surface-subtle p-2.5">
      <dt className="text-[11px] font-medium text-text-muted">{label}</dt>
      <dd className="mt-0.5 break-all font-mono text-sm font-semibold tabular-nums text-text-primary">
        {value}
      </dd>
    </div>
  );
}

function formatModes(stats: UnivariateStats, noneUniqueLabel: string): string {
  if (stats.modes.length === 0) return noneUniqueLabel;
  const shown = stats.modes.slice(0, 3).map((m) => formatStatNumber(m));
  const suffix = stats.modes.length > 3 ? ` (+${stats.modes.length - 3})` : '';
  return `${shown.join(', ')}${suffix} (×${stats.modeFrequency})`;
}

export function CalcStatsTool() {
  const { t } = useTranslation('tools-calc');
  const [rawInput, setRawInput] = useState(SAMPLE_1D);
  const [dimPref, setDimPref] = useState<DimensionPreference>('auto');
  const [xCol, setXCol] = useState(0);
  const [yCol, setYCol] = useState(1);
  const [plot1d, setPlot1d] = useState<Plot1DKind>('histogram');
  const [plot2d, setPlot2d] = useState<Plot2DKind>('scatter');
  const [histRule, setHistRule] = useState<HistogramRule>('fd');
  const [customBins, setCustomBins] = useState(10);
  const [showKde, setShowKde] = useState(true);
  const [showRegression, setShowRegression] = useState(true);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useToolHandoff('calc-stats', {
    onText: (incoming) => {
      setRawInput(incoming);
      setDimPref('auto');
      setXCol(0);
      setYCol(1);
    },
    onFiles: (files) => {
      if (!files[0]) return;
      const decoded = new TextDecoder('utf-8', { fatal: false }).decode(files[0].bytes);
      setRawInput(decoded);
      setDimPref('auto');
      setXCol(0);
      setYCol(1);
    },
  });

  const analysis = useMemo(() => {
    try {
      const table = parseNumericTable(rawInput);
      const dataset = extractDataset(table, dimPref, xCol, yCol);
      if (dataset.dimension === '1d') {
        const stats1d = computeUnivariateStats(dataset.values1d);
        return { dataset, stats1d, stats2d: null, error: null };
      }
      const stats2d = computeBivariateStats(dataset.points2d);
      return { dataset, stats1d: null, stats2d, error: null };
    } catch (err) {
      return { dataset: null, stats1d: null, stats2d: null, error: err };
    }
  }, [rawInput, dimPref, xCol, yCol]);

  const summaryJson = useMemo(() => {
    if (!analysis.dataset) return null;
    if (analysis.stats1d) {
      const { sorted: _sorted, ...rest } = analysis.stats1d;
      return JSON.stringify(
        {
          dimension: '1d',
          variable: analysis.dataset.xLabel,
          statistics: rest,
        },
        null,
        2,
      );
    }
    if (analysis.stats2d) {
      const { sorted: _sx, ...xRest } = analysis.stats2d.x;
      const { sorted: _sy, ...yRest } = analysis.stats2d.y;
      return JSON.stringify(
        {
          dimension: '2d',
          xVariable: analysis.dataset.xLabel,
          yVariable: analysis.dataset.yLabel,
          count: analysis.stats2d.count,
          covariance: analysis.stats2d.covariance,
          pearsonR: analysis.stats2d.pearsonR,
          spearmanRho: analysis.stats2d.spearmanRho,
          regression: analysis.stats2d.regression
            ? {
                slope: analysis.stats2d.regression.slope,
                intercept: analysis.stats2d.regression.intercept,
                rSquared: analysis.stats2d.regression.rSquared,
                rmse: analysis.stats2d.regression.rmse,
                equation: analysis.stats2d.regression.equation,
              }
            : null,
          x: xRest,
          y: yRest,
        },
        null,
        2,
      );
    }
    return null;
  }, [analysis]);

  const handleLoadFile = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    setRawInput(text);
    setDimPref('auto');
    setXCol(0);
    setYCol(1);
  };

  const dataset = analysis.dataset;
  const stats1d = analysis.stats1d;
  const stats2d = analysis.stats2d;

  return (
    <ToolShell
      tool={STATS_TOOL}
      cliCommand={STATS_TOOL.cliTemplate()}
      inputPanel={
        <>
          <OptionGroup
            title={t('calcStats.datasetTitle')}
            description={t('calcStats.datasetDescription')}
          >
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setRawInput(SAMPLE_1D);
                  setDimPref('auto');
                  setXCol(0);
                  setYCol(1);
                }}
                className="inline-flex min-h-9 items-center rounded-lg border border-border-default bg-surface-subtle px-2.5 text-xs font-medium text-text-primary hover:border-accent"
              >
                {t('calcStats.sample1d')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setRawInput(SAMPLE_2D);
                  setDimPref('auto');
                  setXCol(0);
                  setYCol(1);
                }}
                className="inline-flex min-h-9 items-center rounded-lg border border-border-default bg-surface-subtle px-2.5 text-xs font-medium text-text-primary hover:border-accent"
              >
                {t('calcStats.sample2d')}
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border-default bg-surface-subtle px-2.5 text-xs font-medium text-text-primary hover:border-accent"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                {t('calcStats.loadFile')}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.tsv,.txt,.json,text/csv,text/plain,application/json"
                className="hidden"
                aria-label={t('calcStats.uploadAria')}
                onChange={(e) => {
                  void handleLoadFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>

            <textarea
              aria-label={t('calcStats.inputAria')}
              value={rawInput}
              onChange={(e) => setRawInput(e.target.value)}
              rows={10}
              spellCheck={false}
              placeholder={t('calcStats.inputPlaceholder')}
              className="w-full rounded-xl border border-border-default bg-surface-subtle p-3 font-mono text-xs leading-relaxed text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
            />

            {dataset && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-text-muted">
                <span>
                  {t('calcStats.detectedLabel')}{' '}
                  <strong className="font-semibold text-text-primary">
                    {dataset.dimension === '1d'
                      ? t('calcStats.detected1d', { count: dataset.values1d.length })
                      : t('calcStats.detected2d', { count: dataset.points2d.length })}
                  </strong>
                </span>
                {dataset.skippedRows > 0 && (
                  <span className="font-mono text-[11px] text-status-warning">
                    {t('calcStats.skippedEntries', { count: dataset.skippedRows })}
                  </span>
                )}
              </div>
            )}
          </OptionGroup>

          <OptionGroup title={t('calcStats.controls.title')}>
            <SegmentedControl
              label={t('calcStats.controls.dimensionality')}
              options={[
                { value: 'auto', label: t('calcStats.controls.dimAuto') },
                { value: '1d', label: t('calcStats.controls.dim1d') },
                { value: '2d', label: t('calcStats.controls.dim2d') },
              ]}
              value={dimPref}
              onChange={setDimPref}
            />

            {dataset && dataset.columns.length > 1 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="stats-x-col"
                    className="text-xs font-semibold text-text-muted"
                  >
                    {dataset.dimension === '1d'
                      ? t('calcStats.controls.column')
                      : t('calcStats.controls.xColumn')}
                  </label>
                  <select
                    id="stats-x-col"
                    value={dataset.xColumnIndex}
                    onChange={(e) => setXCol(Number(e.target.value))}
                    className="min-h-10 rounded-xl border border-border-default bg-surface-subtle px-3 text-xs font-medium text-text-primary"
                  >
                    {dataset.columns.map((col, idx) => (
                      <option key={`${col}-${idx}`} value={idx}>
                        {col}
                      </option>
                    ))}
                  </select>
                </div>
                {dataset.dimension === '2d' && (
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="stats-y-col"
                      className="text-xs font-semibold text-text-muted"
                    >
                      {t('calcStats.controls.yColumn')}
                    </label>
                    <select
                      id="stats-y-col"
                      value={dataset.yColumnIndex}
                      onChange={(e) => setYCol(Number(e.target.value))}
                      className="min-h-10 rounded-xl border border-border-default bg-surface-subtle px-3 text-xs font-medium text-text-primary"
                    >
                      {dataset.columns.map((col, idx) => (
                        <option key={`${col}-${idx}`} value={idx}>
                          {col}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            {dataset?.dimension === '1d' && (
              <>
                <SegmentedControl
                  label={t('calcStats.controls.plot1dType')}
                  options={[
                    { value: 'histogram', label: t('calcStats.controls.histogram') },
                    { value: 'boxplot', label: t('calcStats.controls.boxplot') },
                    { value: 'ecdf', label: t('calcStats.controls.ecdf') },
                  ]}
                  value={plot1d}
                  onChange={setPlot1d}
                />
                {plot1d === 'histogram' && (
                  <>
                    <SegmentedControl
                      label={t('calcStats.controls.binningRule')}
                      options={[
                        { value: 'fd', label: t('calcStats.controls.ruleFd') },
                        { value: 'sturges', label: t('calcStats.controls.ruleSturges') },
                        { value: 'scott', label: t('calcStats.controls.ruleScott') },
                        { value: 'custom', label: t('calcStats.controls.ruleCustom') },
                      ]}
                      value={histRule}
                      onChange={setHistRule}
                    />
                    {histRule === 'custom' && (
                      <SliderField
                        label={t('calcStats.controls.binCount')}
                        value={customBins}
                        min={2}
                        max={40}
                        step={1}
                        defaultValue={10}
                        onChange={setCustomBins}
                      />
                    )}
                    <ToggleField
                      label={t('calcStats.controls.overlayKde')}
                      checked={showKde}
                      onChange={setShowKde}
                    />
                  </>
                )}
              </>
            )}

            {dataset?.dimension === '2d' && (
              <>
                <SegmentedControl
                  label={t('calcStats.controls.plot2dType')}
                  options={[
                    { value: 'scatter', label: t('calcStats.controls.scatterFit') },
                    { value: 'line', label: t('calcStats.controls.line') },
                    { value: 'residuals', label: t('calcStats.controls.residuals') },
                  ]}
                  value={plot2d}
                  onChange={setPlot2d}
                />
                {plot2d === 'scatter' && (
                  <ToggleField
                    label={t('calcStats.controls.showRegression')}
                    checked={showRegression}
                    onChange={setShowRegression}
                  />
                )}
              </>
            )}
          </OptionGroup>
        </>
      }
      outputPanel={
        <>
          <ErrorBanner error={analysis.error} />

          {dataset && stats1d && (
            <>
              <ResultStatBar
                items={[
                  { label: t('calcStats.stats.countN'), value: String(stats1d.count) },
                  { label: t('calcStats.stats.mean'), value: formatStatNumber(stats1d.mean), tone: 'success' },
                  { label: t('calcStats.stats.median'), value: formatStatNumber(stats1d.median) },
                  { label: t('calcStats.stats.stdDevS'), value: formatStatNumber(stats1d.sampleStd) },
                  { label: t('calcStats.stats.iqr'), value: formatStatNumber(stats1d.iqr) },
                ]}
              />

              <OptionGroup
                title={
                  plot1d === 'histogram'
                    ? t('calcStats.plots.histogramTitle', { label: dataset.xLabel })
                    : plot1d === 'boxplot'
                      ? t('calcStats.plots.boxplotTitle', { label: dataset.xLabel })
                      : t('calcStats.plots.ecdfTitle', { label: dataset.xLabel })
                }
              >
                <Plot1DView
                  values={dataset.values1d}
                  stats={stats1d}
                  label={dataset.xLabel}
                  kind={plot1d}
                  histRule={histRule}
                  customBins={customBins}
                  showKde={showKde}
                />
              </OptionGroup>

              <OptionGroup title={t('calcStats.stats.centralTitle')}>
                <dl className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <StatCell label={t('calcStats.stats.arithmeticMean')} value={formatStatNumber(stats1d.mean)} />
                  <StatCell label={t('calcStats.stats.medianQ2')} value={formatStatNumber(stats1d.median)} />
                  <StatCell label={t('calcStats.stats.mode')} value={formatModes(stats1d, t('calcStats.noneUnique'))} />
                  <StatCell label={t('calcStats.stats.stdDevSample')} value={formatStatNumber(stats1d.sampleStd)} />
                  <StatCell label={t('calcStats.stats.stdDevPop')} value={formatStatNumber(stats1d.populationStd)} />
                  <StatCell label={t('calcStats.stats.sem')} value={formatStatNumber(stats1d.sem)} />
                  <StatCell label={t('calcStats.stats.varianceSample')} value={formatStatNumber(stats1d.sampleVariance)} />
                  <StatCell label={t('calcStats.stats.variancePop')} value={formatStatNumber(stats1d.populationVariance)} />
                  <StatCell label={t('calcStats.stats.mad')} value={formatStatNumber(stats1d.mad)} />
                  <StatCell label={t('calcStats.stats.geometricMean')} value={formatStatNumber(stats1d.geometricMean)} />
                  <StatCell label={t('calcStats.stats.harmonicMean')} value={formatStatNumber(stats1d.harmonicMean)} />
                  <StatCell label={t('calcStats.stats.rms')} value={formatStatNumber(stats1d.rms)} />
                </dl>
              </OptionGroup>

              <OptionGroup title={t('calcStats.stats.quartilesTitle')}>
                <dl className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <StatCell label={t('calcStats.stats.min')} value={formatStatNumber(stats1d.min)} />
                  <StatCell label={t('calcStats.stats.q1')} value={formatStatNumber(stats1d.q1)} />
                  <StatCell label={t('calcStats.stats.median50')} value={formatStatNumber(stats1d.median)} />
                  <StatCell label={t('calcStats.stats.q3')} value={formatStatNumber(stats1d.q3)} />
                  <StatCell label={t('calcStats.stats.max')} value={formatStatNumber(stats1d.max)} />
                  <StatCell label={t('calcStats.stats.iqrFormula')} value={formatStatNumber(stats1d.iqr)} />
                  <StatCell label={t('calcStats.stats.range')} value={formatStatNumber(stats1d.range)} />
                  <StatCell label={t('calcStats.stats.p5p10')} value={`${formatStatNumber(stats1d.p5)} / ${formatStatNumber(stats1d.p10)}`} />
                  <StatCell label={t('calcStats.stats.p90p95')} value={`${formatStatNumber(stats1d.p90)} / ${formatStatNumber(stats1d.p95)}`} />
                  <StatCell label={t('calcStats.stats.sum')} value={formatStatNumber(stats1d.sum)} />
                  <StatCell label={t('calcStats.stats.skewness')} value={formatStatNumber(stats1d.skewness)} />
                  <StatCell label={t('calcStats.stats.excessKurtosis')} value={formatStatNumber(stats1d.kurtosis)} />
                  <StatCell
                    label={t('calcStats.stats.cv')}
                    value={stats1d.cv !== null ? `${formatStatNumber(stats1d.cv * 100, 2)}%` : '—'}
                  />
                  <StatCell label={t('calcStats.stats.uniqueValues')} value={String(stats1d.uniqueCount)} />
                  <StatCell
                    label={t('calcStats.stats.tukeyOutliers')}
                    value={
                      stats1d.outliers.length === 0
                        ? '0'
                        : `${stats1d.outliers.length} (${stats1d.outliers
                            .slice(0, 4)
                            .map((v) => formatStatNumber(v, 2))
                            .join(', ')}${stats1d.outliers.length > 4 ? '…' : ''})`
                    }
                  />
                </dl>
              </OptionGroup>

              {summaryJson && (
                <ActionBar
                  copyValue={summaryJson}
                  binary={{
                    bytes: new TextEncoder().encode(summaryJson),
                    filename: 'statistics-summary.json',
                    mimeType: 'application/json',
                  }}
                />
              )}
            </>
          )}

          {dataset && stats2d && (
            <>
              <ResultStatBar
                items={[
                  { label: t('calcStats.stats.pairsN'), value: String(stats2d.count) },
                  {
                    label: t('calcStats.stats.pearsonR'),
                    value: formatStatNumber(stats2d.pearsonR),
                    tone: 'success',
                  },
                  {
                    label: t('calcStats.stats.rSquared'),
                    value: formatStatNumber(stats2d.regression?.rSquared),
                  },
                  {
                    label: t('calcStats.stats.spearmanRho'),
                    value: formatStatNumber(stats2d.spearmanRho),
                  },
                ]}
              />

              <OptionGroup
                title={
                  plot2d === 'scatter'
                    ? t('calcStats.plots.scatterTitle', { xLabel: dataset.xLabel, yLabel: dataset.yLabel })
                    : plot2d === 'line'
                      ? t('calcStats.plots.lineTitle', { xLabel: dataset.xLabel, yLabel: dataset.yLabel })
                      : t('calcStats.plots.residualsTitle', { xLabel: dataset.xLabel })
                }
              >
                <Plot2DView
                  points={dataset.points2d}
                  stats={stats2d}
                  xLabel={dataset.xLabel}
                  yLabel={dataset.yLabel}
                  kind={plot2d}
                  showRegression={showRegression}
                />
              </OptionGroup>

              <OptionGroup title={t('calcStats.stats.correlationTitle')}>
                <dl className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <StatCell label={t('calcStats.stats.pearsonR')} value={formatStatNumber(stats2d.pearsonR)} />
                  <StatCell label={t('calcStats.stats.spearmanRho')} value={formatStatNumber(stats2d.spearmanRho)} />
                  <StatCell label={t('calcStats.stats.covariance')} value={formatStatNumber(stats2d.covariance)} />
                  <StatCell label={t('calcStats.stats.rSquaredFit')} value={formatStatNumber(stats2d.regression?.rSquared)} />
                  <StatCell label={t('calcStats.stats.slope')} value={formatStatNumber(stats2d.regression?.slope)} />
                  <StatCell label={t('calcStats.stats.intercept')} value={formatStatNumber(stats2d.regression?.intercept)} />
                  <StatCell label={t('calcStats.stats.residualRmse')} value={formatStatNumber(stats2d.regression?.rmse)} />
                  <div className="col-span-2 rounded-xl border border-border-default bg-surface-subtle p-2.5">
                    <dt className="text-[11px] font-medium text-text-muted">{t('calcStats.stats.olsEquation')}</dt>
                    <dd className="mt-0.5 break-all font-mono text-sm font-semibold text-accent">
                      {stats2d.regression?.equation ?? '—'}
                    </dd>
                  </div>
                </dl>
              </OptionGroup>

              <OptionGroup title={t('calcStats.stats.perVariableTitle', { xLabel: dataset.xLabel, yLabel: dataset.yLabel })}>
                <div className="overflow-x-auto rounded-xl border border-border-default">
                  <table className="w-full text-left font-mono text-xs tabular-nums">
                    <thead className="bg-surface-subtle text-text-muted">
                      <tr>
                        <th className="px-3 py-2 font-sans font-semibold">{t('calcStats.stats.metricHeader')}</th>
                        <th className="px-3 py-2 font-sans font-semibold">{dataset.xLabel}</th>
                        <th className="px-3 py-2 font-sans font-semibold">{dataset.yLabel}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-default">
                      {(
                        [
                          [t('calcStats.stats.mean'), formatStatNumber(stats2d.x.mean), formatStatNumber(stats2d.y.mean)],
                          [t('calcStats.stats.medianQ2'), formatStatNumber(stats2d.x.median), formatStatNumber(stats2d.y.median)],
                          [t('calcStats.stats.stdDevSample'), formatStatNumber(stats2d.x.sampleStd), formatStatNumber(stats2d.y.sampleStd)],
                          [t('calcStats.stats.stdDevPop'), formatStatNumber(stats2d.x.populationStd), formatStatNumber(stats2d.y.populationStd)],
                          [t('calcStats.stats.varianceSample'), formatStatNumber(stats2d.x.sampleVariance), formatStatNumber(stats2d.y.sampleVariance)],
                          [t('calcStats.stats.min'), formatStatNumber(stats2d.x.min), formatStatNumber(stats2d.y.min)],
                          [t('calcStats.stats.q1'), formatStatNumber(stats2d.x.q1), formatStatNumber(stats2d.y.q1)],
                          [t('calcStats.stats.q3'), formatStatNumber(stats2d.x.q3), formatStatNumber(stats2d.y.q3)],
                          [t('calcStats.stats.iqr'), formatStatNumber(stats2d.x.iqr), formatStatNumber(stats2d.y.iqr)],
                          [t('calcStats.stats.max'), formatStatNumber(stats2d.x.max), formatStatNumber(stats2d.y.max)],
                          [t('calcStats.stats.mad'), formatStatNumber(stats2d.x.mad), formatStatNumber(stats2d.y.mad)],
                          [t('calcStats.stats.skewness'), formatStatNumber(stats2d.x.skewness), formatStatNumber(stats2d.y.skewness)],
                        ] as const
                      ).map(([metric, xv, yv]) => (
                        <tr key={metric} className="bg-surface-card">
                          <td className="px-3 py-2 font-sans font-medium text-text-muted">{metric}</td>
                          <td className="px-3 py-2 text-text-primary">{xv}</td>
                          <td className="px-3 py-2 text-text-primary">{yv}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </OptionGroup>

              {summaryJson && (
                <ActionBar
                  copyValue={summaryJson}
                  binary={{
                    bytes: new TextEncoder().encode(summaryJson),
                    filename: 'statistics-2d-summary.json',
                    mimeType: 'application/json',
                  }}
                />
              )}
            </>
          )}
        </>
      }
    />
  );
}

export default CalcStatsTool;
