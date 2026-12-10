import { Upload } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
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

function formatModes(stats: UnivariateStats): string {
  if (stats.modes.length === 0) return 'None (all unique)';
  const shown = stats.modes.slice(0, 3).map((m) => formatStatNumber(m));
  const suffix = stats.modes.length > 3 ? ` (+${stats.modes.length - 3})` : '';
  return `${shown.join(', ')}${suffix} (×${stats.modeFrequency})`;
}

export function CalcStatsTool() {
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
            title="Dataset Input (1D or 2D)"
            description="Paste numbers (comma, space, or newline separated), 2-column X,Y pairs, CSV/TSV with headers, or a JSON array."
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
                1D Sample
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
                2D Scatter Sample
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border-default bg-surface-subtle px-2.5 text-xs font-medium text-text-primary hover:border-accent"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                Load CSV / JSON
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.tsv,.txt,.json,text/csv,text/plain,application/json"
                className="hidden"
                aria-label="Upload numeric CSV, TSV, TXT, or JSON file"
                onChange={(e) => {
                  void handleLoadFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>

            <textarea
              aria-label="Statistical dataset input"
              value={rawInput}
              onChange={(e) => setRawInput(e.target.value)}
              rows={10}
              spellCheck={false}
              placeholder={'e.g. 12, 15, 18, 22, 25\nor:\nX,Y\n1, 2.1\n2, 3.9\n3, 6.2'}
              className="w-full rounded-xl border border-border-default bg-surface-subtle p-3 font-mono text-xs leading-relaxed text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
            />

            {dataset && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-text-muted">
                <span>
                  Detected:{' '}
                  <strong className="font-semibold text-text-primary">
                    {dataset.dimension === '1d'
                      ? `1D (${dataset.values1d.length} values)`
                      : `2D (${dataset.points2d.length} X/Y pairs)`}
                  </strong>
                </span>
                {dataset.skippedRows > 0 && (
                  <span className="font-mono text-[11px] text-status-warning">
                    Skipped {dataset.skippedRows} non-numeric{' '}
                    {dataset.skippedRows === 1 ? 'entry' : 'entries'}
                  </span>
                )}
              </div>
            )}
          </OptionGroup>

          <OptionGroup title="Analysis & Plot Controls">
            <SegmentedControl
              label="Data Dimensionality"
              options={[
                { value: 'auto', label: 'Auto' },
                { value: '1d', label: '1D Series' },
                { value: '2d', label: '2D Pairs' },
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
                    {dataset.dimension === '1d' ? 'Column' : 'X Column'}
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
                      Y Column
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
                  label="1D Plot Type"
                  options={[
                    { value: 'histogram', label: 'Histogram' },
                    { value: 'boxplot', label: 'Box Plot' },
                    { value: 'ecdf', label: 'ECDF' },
                  ]}
                  value={plot1d}
                  onChange={setPlot1d}
                />
                {plot1d === 'histogram' && (
                  <>
                    <SegmentedControl
                      label="Binning Rule"
                      options={[
                        { value: 'fd', label: 'Freedman-Diaconis' },
                        { value: 'sturges', label: 'Sturges' },
                        { value: 'scott', label: 'Scott' },
                        { value: 'custom', label: 'Custom' },
                      ]}
                      value={histRule}
                      onChange={setHistRule}
                    />
                    {histRule === 'custom' && (
                      <SliderField
                        label="Bin Count"
                        value={customBins}
                        min={2}
                        max={40}
                        step={1}
                        defaultValue={10}
                        onChange={setCustomBins}
                      />
                    )}
                    <ToggleField
                      label="Overlay Gaussian KDE curve"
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
                  label="2D Plot Type"
                  options={[
                    { value: 'scatter', label: 'Scatter + Fit' },
                    { value: 'line', label: 'Line' },
                    { value: 'residuals', label: 'Residuals' },
                  ]}
                  value={plot2d}
                  onChange={setPlot2d}
                />
                {plot2d === 'scatter' && (
                  <ToggleField
                    label="Show linear regression line"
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
                  { label: 'Count (n)', value: String(stats1d.count) },
                  { label: 'Mean', value: formatStatNumber(stats1d.mean), tone: 'success' },
                  { label: 'Median', value: formatStatNumber(stats1d.median) },
                  { label: 'Std Dev (s)', value: formatStatNumber(stats1d.sampleStd) },
                  { label: 'IQR', value: formatStatNumber(stats1d.iqr) },
                ]}
              />

              <OptionGroup
                title={
                  plot1d === 'histogram'
                    ? `Histogram — ${dataset.xLabel}`
                    : plot1d === 'boxplot'
                      ? `Box & Whisker Plot — ${dataset.xLabel}`
                      : `Empirical CDF — ${dataset.xLabel}`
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

              <OptionGroup title="Central Tendency & Spread">
                <dl className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <StatCell label="Arithmetic Mean" value={formatStatNumber(stats1d.mean)} />
                  <StatCell label="Median (Q2)" value={formatStatNumber(stats1d.median)} />
                  <StatCell label="Mode" value={formatModes(stats1d)} />
                  <StatCell label="Std Dev (Sample s)" value={formatStatNumber(stats1d.sampleStd)} />
                  <StatCell label="Std Dev (Pop σ)" value={formatStatNumber(stats1d.populationStd)} />
                  <StatCell label="Std Error (SEM)" value={formatStatNumber(stats1d.sem)} />
                  <StatCell label="Variance (Sample s²)" value={formatStatNumber(stats1d.sampleVariance)} />
                  <StatCell label="Variance (Pop σ²)" value={formatStatNumber(stats1d.populationVariance)} />
                  <StatCell label="MAD" value={formatStatNumber(stats1d.mad)} />
                  <StatCell label="Geometric Mean" value={formatStatNumber(stats1d.geometricMean)} />
                  <StatCell label="Harmonic Mean" value={formatStatNumber(stats1d.harmonicMean)} />
                  <StatCell label="Root Mean Square" value={formatStatNumber(stats1d.rms)} />
                </dl>
              </OptionGroup>

              <OptionGroup title="Quartiles, Percentiles & Shape">
                <dl className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <StatCell label="Min" value={formatStatNumber(stats1d.min)} />
                  <StatCell label="Q1 (25%)" value={formatStatNumber(stats1d.q1)} />
                  <StatCell label="Median (50%)" value={formatStatNumber(stats1d.median)} />
                  <StatCell label="Q3 (75%)" value={formatStatNumber(stats1d.q3)} />
                  <StatCell label="Max" value={formatStatNumber(stats1d.max)} />
                  <StatCell label="IQR (Q3 − Q1)" value={formatStatNumber(stats1d.iqr)} />
                  <StatCell label="Range" value={formatStatNumber(stats1d.range)} />
                  <StatCell label="P5 / P10" value={`${formatStatNumber(stats1d.p5)} / ${formatStatNumber(stats1d.p10)}`} />
                  <StatCell label="P90 / P95" value={`${formatStatNumber(stats1d.p90)} / ${formatStatNumber(stats1d.p95)}`} />
                  <StatCell label="Sum" value={formatStatNumber(stats1d.sum)} />
                  <StatCell label="Skewness" value={formatStatNumber(stats1d.skewness)} />
                  <StatCell label="Excess Kurtosis" value={formatStatNumber(stats1d.kurtosis)} />
                  <StatCell
                    label="Coeff. of Variation"
                    value={stats1d.cv !== null ? `${formatStatNumber(stats1d.cv * 100, 2)}%` : '—'}
                  />
                  <StatCell label="Unique Values" value={String(stats1d.uniqueCount)} />
                  <StatCell
                    label="Tukey Outliers"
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
                  { label: 'Pairs (n)', value: String(stats2d.count) },
                  {
                    label: 'Pearson r',
                    value: formatStatNumber(stats2d.pearsonR),
                    tone: 'success',
                  },
                  {
                    label: 'R²',
                    value: formatStatNumber(stats2d.regression?.rSquared),
                  },
                  {
                    label: 'Spearman ρ',
                    value: formatStatNumber(stats2d.spearmanRho),
                  },
                ]}
              />

              <OptionGroup
                title={
                  plot2d === 'scatter'
                    ? `Scatter Plot — ${dataset.xLabel} vs ${dataset.yLabel}`
                    : plot2d === 'line'
                      ? `Line Plot — ${dataset.yLabel} over ${dataset.xLabel}`
                      : `Residuals Plot — ${dataset.xLabel}`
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

              <OptionGroup title="Correlation & Linear Regression">
                <dl className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <StatCell label="Pearson r" value={formatStatNumber(stats2d.pearsonR)} />
                  <StatCell label="Spearman ρ" value={formatStatNumber(stats2d.spearmanRho)} />
                  <StatCell label="Covariance (s_xy)" value={formatStatNumber(stats2d.covariance)} />
                  <StatCell label="R² (Fit)" value={formatStatNumber(stats2d.regression?.rSquared)} />
                  <StatCell label="Slope (m)" value={formatStatNumber(stats2d.regression?.slope)} />
                  <StatCell label="Intercept (b)" value={formatStatNumber(stats2d.regression?.intercept)} />
                  <StatCell label="Residual RMSE" value={formatStatNumber(stats2d.regression?.rmse)} />
                  <div className="col-span-2 rounded-xl border border-border-default bg-surface-subtle p-2.5">
                    <dt className="text-[11px] font-medium text-text-muted">OLS Equation</dt>
                    <dd className="mt-0.5 break-all font-mono text-sm font-semibold text-accent">
                      {stats2d.regression?.equation ?? '—'}
                    </dd>
                  </div>
                </dl>
              </OptionGroup>

              <OptionGroup title={`Per-Variable Summary (${dataset.xLabel} vs ${dataset.yLabel})`}>
                <div className="overflow-x-auto rounded-xl border border-border-default">
                  <table className="w-full text-left font-mono text-xs tabular-nums">
                    <thead className="bg-surface-subtle text-text-muted">
                      <tr>
                        <th className="px-3 py-2 font-sans font-semibold">Metric</th>
                        <th className="px-3 py-2 font-sans font-semibold">{dataset.xLabel}</th>
                        <th className="px-3 py-2 font-sans font-semibold">{dataset.yLabel}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-default">
                      {(
                        [
                          ['Mean', formatStatNumber(stats2d.x.mean), formatStatNumber(stats2d.y.mean)],
                          ['Median (Q2)', formatStatNumber(stats2d.x.median), formatStatNumber(stats2d.y.median)],
                          ['Std Dev (Sample s)', formatStatNumber(stats2d.x.sampleStd), formatStatNumber(stats2d.y.sampleStd)],
                          ['Std Dev (Pop σ)', formatStatNumber(stats2d.x.populationStd), formatStatNumber(stats2d.y.populationStd)],
                          ['Variance (Sample s²)', formatStatNumber(stats2d.x.sampleVariance), formatStatNumber(stats2d.y.sampleVariance)],
                          ['Min', formatStatNumber(stats2d.x.min), formatStatNumber(stats2d.y.min)],
                          ['Q1 (25%)', formatStatNumber(stats2d.x.q1), formatStatNumber(stats2d.y.q1)],
                          ['Q3 (75%)', formatStatNumber(stats2d.x.q3), formatStatNumber(stats2d.y.q3)],
                          ['IQR', formatStatNumber(stats2d.x.iqr), formatStatNumber(stats2d.y.iqr)],
                          ['Max', formatStatNumber(stats2d.x.max), formatStatNumber(stats2d.y.max)],
                          ['MAD', formatStatNumber(stats2d.x.mad), formatStatNumber(stats2d.y.mad)],
                          ['Skewness', formatStatNumber(stats2d.x.skewness), formatStatNumber(stats2d.y.skewness)],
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
