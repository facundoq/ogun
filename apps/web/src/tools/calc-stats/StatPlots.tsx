import {
  BarController,
  BarElement,
  Chart,
  Filler,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  ScatterController,
  Tooltip,
  type ChartConfiguration,
} from 'chart.js';
import { Download } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../components/ui';
import {
  computeHistogram,
  formatStatNumber,
  type BivariateStats,
  type HistogramRule,
  type UnivariateStats,
} from '../../engines/statistics';
import { saveFile } from '../../platform';

Chart.register(
  BarController,
  BarElement,
  LineController,
  LineElement,
  PointElement,
  ScatterController,
  LinearScale,
  Tooltip,
  Legend,
  Filler,
);

export type Plot1DKind = 'histogram' | 'boxplot' | 'ecdf';
export type Plot2DKind = 'scatter' | 'line' | 'residuals';

interface ChartPalette {
  bg: string;
  text: string;
  muted: string;
  grid: string;
  accent: string;
  accentFill: string;
  secondary: string;
  danger: string;
}

function getPalette(resolvedTheme: 'light' | 'dark'): ChartPalette {
  if (resolvedTheme === 'dark') {
    return {
      bg: '#11161d',
      text: '#f1f5f9',
      muted: '#94a3b8',
      grid: 'rgba(148, 163, 184, 0.16)',
      accent: '#fb923c',
      accentFill: 'rgba(251, 146, 60, 0.42)',
      secondary: '#38bdf8',
      danger: '#f87171',
    };
  }
  return {
    bg: '#ffffff',
    text: '#0f172a',
    muted: '#475569',
    grid: 'rgba(15, 23, 42, 0.10)',
    accent: '#ea580c',
    accentFill: 'rgba(234, 88, 12, 0.34)',
    secondary: '#0284c7',
    danger: '#dc2626',
  };
}

function ChartJsCanvas({
  config,
  ariaLabel,
  exportFilename,
  bgColor,
}: {
  config: ChartConfiguration;
  ariaLabel: string;
  exportFilename: string;
  bgColor: string;
}) {
  const { t } = useTranslation('tools-calc');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }
    if (!ctx) return;

    chartRef.current?.destroy();
    chartRef.current = new Chart(ctx, config);

    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [config]);

  const handleExportPng = async () => {
    const srcCanvas = canvasRef.current;
    if (!srcCanvas || srcCanvas.width === 0 || srcCanvas.height === 0) return;
    const out = document.createElement('canvas');
    out.width = srcCanvas.width;
    out.height = srcCanvas.height;
    const ctx = out.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(srcCanvas, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, 'image/png'));
    if (!blob) return;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    await saveFile(bytes, exportFilename, 'image/png');
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="relative h-72 sm:h-80 w-full rounded-xl border border-border-default bg-surface-subtle/40 p-2.5">
        <canvas ref={canvasRef} role="img" aria-label={ariaLabel} />
      </div>
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => void handleExportPng()}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border-default bg-surface-subtle px-3 text-xs font-medium text-text-primary hover:border-border-strong"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          {t('calcStats.plots.downloadPng')}
        </button>
      </div>
    </div>
  );
}

function BoxPlotSvg({
  stats,
  label,
  palette,
}: {
  stats: UnivariateStats;
  label: string;
  palette: ChartPalette;
}) {
  const { t } = useTranslation('tools-calc');
  const svgRef = useRef<SVGSVGElement | null>(null);
  const width = 640;
  const height = 220;
  const padL = 44;
  const padR = 28;
  const padT = 26;
  const padB = 46;
  const plotW = width - padL - padR;

  const span = stats.max - stats.min;
  const domainMin = span === 0 ? stats.min - 1 : stats.min - span * 0.06;
  const domainMax = span === 0 ? stats.max + 1 : stats.max + span * 0.06;
  const toX = (v: number) => padL + ((v - domainMin) / (domainMax - domainMin)) * plotW;

  const centerY = padT + 66;
  const boxH = 56;
  const boxTop = centerY - boxH / 2;
  const boxBottom = centerY + boxH / 2;

  const ticks = useMemo(() => {
    const count = 6;
    const out: number[] = [];
    for (let i = 0; i < count; i++) {
      out.push(domainMin + ((domainMax - domainMin) * i) / (count - 1));
    }
    return out;
  }, [domainMin, domainMax]);

  const sampledPoints = useMemo(() => {
    const pts = stats.sorted;
    const step = Math.max(1, Math.ceil(pts.length / 300));
    const out: { v: number; jitter: number; isOutlier: boolean }[] = [];
    for (let i = 0; i < pts.length; i += step) {
      const v = pts[i];
      // Deterministic pseudo-jitter so plot stays stable across re-renders
      const hash = Math.sin((i + 1) * 12.9898) * 43758.5453;
      const frac = hash - Math.floor(hash);
      const jitter = (frac - 0.5) * 32;
      const isOutlier = v < stats.lowerFence || v > stats.upperFence;
      out.push({ v, jitter, isOutlier });
    }
    return out;
  }, [stats]);

  const handleExportPng = async () => {
    const svg = svgRef.current;
    if (!svg) return;
    const xml = new XMLSerializer().serializeToString(svg);
    const svgBlob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('SVG load failed'));
        img.src = url;
      });
      const canvas = document.createElement('canvas');
      canvas.width = width * 2;
      canvas.height = height * 2;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.scale(2, 2);
      ctx.fillStyle = palette.bg;
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      const pngBlob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/png'),
      );
      if (!pngBlob) return;
      await saveFile(new Uint8Array(await pngBlob.arrayBuffer()), 'boxplot.png', 'image/png');
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const xWLow = toX(stats.whiskerLow);
  const xWHigh = toX(stats.whiskerHigh);
  const xQ1 = toX(stats.q1);
  const xQ3 = toX(stats.q3);
  const xMed = toX(stats.median);
  const xMean = toX(stats.mean);

  return (
    <div className="flex flex-col gap-2">
      <div className="w-full overflow-x-auto rounded-xl border border-border-default bg-surface-subtle/40 p-2.5">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={t('calcStats.plots.boxplotAria', { label })}
          className="h-56 w-full min-w-[320px]"
        >
          {/* Gridlines & axis ticks */}
          {ticks.map((t, i) => {
            const x = toX(t);
            return (
              <g key={i}>
                <line
                  x1={x}
                  y1={padT}
                  x2={x}
                  y2={height - padB}
                  stroke={palette.grid}
                  strokeWidth={1}
                />
                <text
                  x={x}
                  y={height - padB + 18}
                  textAnchor="middle"
                  fill={palette.muted}
                  fontSize="11"
                  fontFamily="JetBrains Mono, ui-monospace, monospace"
                >
                  {formatStatNumber(t, 2)}
                </text>
              </g>
            );
          })}

          {/* Baseline axis */}
          <line
            x1={padL}
            y1={height - padB}
            x2={width - padR}
            y2={height - padB}
            stroke={palette.muted}
            strokeOpacity={0.5}
          />

          {/* Whisker line & end caps */}
          <line
            x1={xWLow}
            y1={centerY}
            x2={xWHigh}
            y2={centerY}
            stroke={palette.text}
            strokeWidth={2}
            strokeDasharray="4 3"
          />
          <line
            x1={xWLow}
            y1={centerY - 14}
            x2={xWLow}
            y2={centerY + 14}
            stroke={palette.text}
            strokeWidth={2}
          />
          <line
            x1={xWHigh}
            y1={centerY - 14}
            x2={xWHigh}
            y2={centerY + 14}
            stroke={palette.text}
            strokeWidth={2}
          />

          {/* Jittered data points */}
          {sampledPoints.map((pt, i) => (
            <circle
              key={i}
              cx={toX(pt.v)}
              cy={centerY + pt.jitter}
              r={pt.isOutlier ? 4.5 : 2.8}
              fill={pt.isOutlier ? palette.danger : palette.secondary}
              fillOpacity={pt.isOutlier ? 0.92 : 0.45}
              stroke={pt.isOutlier ? palette.bg : 'none'}
              strokeWidth={pt.isOutlier ? 1 : 0}
            >
              <title>
                {pt.isOutlier
                  ? t('calcStats.plots.outlierTooltip', { value: formatStatNumber(pt.v) })
                  : formatStatNumber(pt.v)}
              </title>
            </circle>
          ))}

          {/* IQR Box (Q1 to Q3) */}
          <rect
            x={Math.min(xQ1, xQ3)}
            y={boxTop}
            width={Math.max(2, Math.abs(xQ3 - xQ1))}
            height={boxH}
            rx={4}
            fill={palette.accentFill}
            stroke={palette.accent}
            strokeWidth={2.2}
          >
            <title>
              {t('calcStats.plots.iqrTooltip', {
                q1: formatStatNumber(stats.q1),
                q3: formatStatNumber(stats.q3),
                iqr: formatStatNumber(stats.iqr),
              })}
            </title>
          </rect>

          {/* Median line */}
          <line
            x1={xMed}
            y1={boxTop}
            x2={xMed}
            y2={boxBottom}
            stroke={palette.text}
            strokeWidth={3}
          >
            <title>{t('calcStats.plots.medianTooltip', { value: formatStatNumber(stats.median) })}</title>
          </line>

          {/* Mean diamond marker */}
          <polygon
            points={`${xMean},${centerY - 7} ${xMean + 7},${centerY} ${xMean},${centerY + 7} ${xMean - 7},${centerY}`}
            fill={palette.secondary}
            stroke={palette.bg}
            strokeWidth={1.5}
          >
            <title>{t('calcStats.plots.meanTooltip', { value: formatStatNumber(stats.mean) })}</title>
          </polygon>

          {/* Annotations */}
          <text
            x={xQ1}
            y={boxTop - 7}
            textAnchor="middle"
            fill={palette.muted}
            fontSize="10"
            fontFamily="JetBrains Mono, ui-monospace, monospace"
          >
            Q1
          </text>
          <text
            x={xMed}
            y={boxTop - 7}
            textAnchor="middle"
            fill={palette.text}
            fontSize="10"
            fontWeight="700"
            fontFamily="JetBrains Mono, ui-monospace, monospace"
          >
            {t('calcStats.plots.medShort')}
          </text>
          <text
            x={xQ3}
            y={boxTop - 7}
            textAnchor="middle"
            fill={palette.muted}
            fontSize="10"
            fontFamily="JetBrains Mono, ui-monospace, monospace"
          >
            Q3
          </text>
          <text
            x={width / 2}
            y={height - 8}
            textAnchor="middle"
            fill={palette.muted}
            fontSize="11"
            fontWeight="600"
          >
            {label}
          </text>
        </svg>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-text-muted">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-3.5 rounded-sm border"
              style={{ backgroundColor: palette.accentFill, borderColor: palette.accent }}
            />
            {t('calcStats.plots.iqrBoxLegend')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-0.5 bg-text-primary" />
            {t('calcStats.stats.median')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 rotate-45"
              style={{ backgroundColor: palette.secondary }}
            />
            {t('calcStats.stats.mean')}
          </span>
          {stats.outliers.length > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: palette.danger }}
              />
              {t('calcStats.plots.outliersLegend', { count: stats.outliers.length })}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => void handleExportPng()}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border-default bg-surface-subtle px-3 text-xs font-medium text-text-primary hover:border-border-strong"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          {t('calcStats.plots.downloadPng')}
        </button>
      </div>
    </div>
  );
}

export function Plot1DView({
  values,
  stats,
  label,
  kind,
  histRule,
  customBins,
  showKde,
}: {
  values: number[];
  stats: UnivariateStats;
  label: string;
  kind: Plot1DKind;
  histRule: HistogramRule;
  customBins: number;
  showKde: boolean;
}) {
  const { t } = useTranslation('tools-calc');
  const { resolved } = useTheme();
  const palette = useMemo(() => getPalette(resolved), [resolved]);

  const histogram = useMemo(
    () => computeHistogram(values, histRule, customBins),
    [values, histRule, customBins],
  );

  const histConfig = useMemo<ChartConfiguration>(() => {
    const barData = histogram.bins.map((b) => ({ x: b.midpoint, y: b.count }));
    const datasets: ChartConfiguration['data']['datasets'] = [
      {
        type: 'bar',
        label: t('calcStats.plots.frequency'),
        data: barData,
        backgroundColor: palette.accentFill,
        borderColor: palette.accent,
        borderWidth: 1.5,
        barPercentage: 0.96,
        categoryPercentage: 1,
      },
    ];
    if (showKde && histogram.kdeCurve.length > 0) {
      datasets.push({
        type: 'line',
        label: t('calcStats.plots.kdeDensity'),
        data: histogram.kdeCurve,
        borderColor: palette.secondary,
        borderWidth: 2.2,
        pointRadius: 0,
        tension: 0.35,
        fill: false,
      });
    }
    return {
      type: 'bar',
      data: { datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: { mode: 'nearest', intersect: false },
        plugins: {
          legend: { labels: { color: palette.text, boxWidth: 12, font: { size: 11 } } },
          tooltip: {
            callbacks: {
              title: (items) => {
                const idx = items[0]?.dataIndex ?? 0;
                const bin = histogram.bins[idx];
                if (items[0]?.dataset.type === 'bar' && bin) {
                  return `[${formatStatNumber(bin.x0, 3)}, ${formatStatNumber(bin.x1, 3)})`;
                }
                return `${label} = ${formatStatNumber(items[0]?.parsed.x, 3)}`;
              },
            },
          },
        },
        scales: {
          x: {
            type: 'linear',
            title: { display: true, text: label, color: palette.muted, font: { size: 11 } },
            ticks: { color: palette.muted, font: { size: 11 } },
            grid: { color: palette.grid },
          },
          y: {
            beginAtZero: true,
            title: { display: true, text: t('calcStats.plots.countAxis'), color: palette.muted, font: { size: 11 } },
            ticks: { color: palette.muted, precision: 0, font: { size: 11 } },
            grid: { color: palette.grid },
          },
        },
      },
    };
  }, [histogram, palette, label, showKde, t]);

  const ecdfConfig = useMemo<ChartConfiguration>(() => {
    const n = stats.sorted.length;
    const points = stats.sorted.map((x, i) => ({ x, y: (i + 1) / n }));
    return {
      type: 'line',
      data: {
        datasets: [
          {
            label: t('calcStats.plots.empiricalCdf'),
            data: points,
            borderColor: palette.accent,
            backgroundColor: palette.accentFill,
            borderWidth: 2.2,
            stepped: 'after',
            pointRadius: n <= 40 ? 2.5 : 0,
            fill: true,
          },
          {
            type: 'scatter',
            label: t('calcStats.plots.quartilesLegend'),
            data: [
              { x: stats.q1, y: 0.25 },
              { x: stats.median, y: 0.5 },
              { x: stats.q3, y: 0.75 },
            ],
            backgroundColor: palette.secondary,
            borderColor: palette.bg,
            borderWidth: 1.5,
            pointRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          legend: { labels: { color: palette.text, boxWidth: 12, font: { size: 11 } } },
        },
        scales: {
          x: {
            type: 'linear',
            title: { display: true, text: label, color: palette.muted, font: { size: 11 } },
            ticks: { color: palette.muted, font: { size: 11 } },
            grid: { color: palette.grid },
          },
          y: {
            min: 0,
            max: 1,
            title: {
              display: true,
              text: t('calcStats.plots.cumulativeProbability'),
              color: palette.muted,
              font: { size: 11 },
            },
            ticks: { color: palette.muted, font: { size: 11 } },
            grid: { color: palette.grid },
          },
        },
      },
    };
  }, [stats, palette, label, t]);

  if (kind === 'boxplot') {
    return <BoxPlotSvg stats={stats} label={label} palette={palette} />;
  }

  return (
    <ChartJsCanvas
      config={kind === 'histogram' ? histConfig : ecdfConfig}
      ariaLabel={
        kind === 'histogram'
          ? t('calcStats.plots.histogramAria', { label })
          : t('calcStats.plots.ecdfAria', { label })
      }
      exportFilename={kind === 'histogram' ? 'histogram.png' : 'ecdf.png'}
      bgColor={palette.bg}
    />
  );
}

export function Plot2DView({
  points,
  stats,
  xLabel,
  yLabel,
  kind,
  showRegression,
}: {
  points: [number, number][];
  stats: BivariateStats;
  xLabel: string;
  yLabel: string;
  kind: Plot2DKind;
  showRegression: boolean;
}) {
  const { t } = useTranslation('tools-calc');
  const { resolved } = useTheme();
  const palette = useMemo(() => getPalette(resolved), [resolved]);

  const scatterConfig = useMemo<ChartConfiguration>(() => {
    const scatterPts = points.map(([x, y]) => ({ x, y }));
    const datasets: ChartConfiguration['data']['datasets'] = [
      {
        type: 'scatter',
        label: t('calcStats.plots.xyVs', { xLabel, yLabel }),
        data: scatterPts,
        backgroundColor: palette.accent,
        borderColor: palette.bg,
        borderWidth: 1,
        pointRadius: points.length > 200 ? 3 : 4.5,
      },
    ];

    if (showRegression && stats.regression) {
      const { slope, intercept, equation, rSquared } = stats.regression;
      const xMin = stats.x.min;
      const xMax = stats.x.max;
      datasets.push({
        type: 'line',
        label: t('calcStats.plots.olsFitLabel', {
          equation,
          rSquared: formatStatNumber(rSquared, 4),
        }),
        data: [
          { x: xMin, y: slope * xMin + intercept },
          { x: xMax, y: slope * xMax + intercept },
        ],
        borderColor: palette.secondary,
        borderWidth: 2.4,
        pointRadius: 0,
        fill: false,
      });
    }

    return {
      type: 'scatter',
      data: { datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          legend: { labels: { color: palette.text, boxWidth: 12, font: { size: 11 } } },
        },
        scales: {
          x: {
            type: 'linear',
            title: { display: true, text: xLabel, color: palette.muted, font: { size: 11 } },
            ticks: { color: palette.muted, font: { size: 11 } },
            grid: { color: palette.grid },
          },
          y: {
            type: 'linear',
            title: { display: true, text: yLabel, color: palette.muted, font: { size: 11 } },
            ticks: { color: palette.muted, font: { size: 11 } },
            grid: { color: palette.grid },
          },
        },
      },
    };
  }, [points, stats, xLabel, yLabel, showRegression, palette, t]);

  const lineConfig = useMemo<ChartConfiguration>(() => {
    const sortedPts = [...points]
      .sort((a, b) => a[0] - b[0])
      .map(([x, y]) => ({ x, y }));
    return {
      type: 'line',
      data: {
        datasets: [
          {
            label: t('calcStats.plots.yOverX', { xLabel, yLabel }),
            data: sortedPts,
            borderColor: palette.accent,
            backgroundColor: palette.accentFill,
            borderWidth: 2.2,
            pointRadius: sortedPts.length > 120 ? 0 : 3.5,
            tension: 0.12,
            fill: false,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          legend: { labels: { color: palette.text, boxWidth: 12, font: { size: 11 } } },
        },
        scales: {
          x: {
            type: 'linear',
            title: { display: true, text: xLabel, color: palette.muted, font: { size: 11 } },
            ticks: { color: palette.muted, font: { size: 11 } },
            grid: { color: palette.grid },
          },
          y: {
            type: 'linear',
            title: { display: true, text: yLabel, color: palette.muted, font: { size: 11 } },
            ticks: { color: palette.muted, font: { size: 11 } },
            grid: { color: palette.grid },
          },
        },
      },
    };
  }, [points, xLabel, yLabel, palette, t]);

  const residualsConfig = useMemo<ChartConfiguration>(() => {
    const resPts = (stats.regression?.residuals ?? []).map((r) => ({ x: r.x, y: r.residual }));
    return {
      type: 'scatter',
      data: {
        datasets: [
          {
            type: 'scatter',
            label: t('calcStats.plots.residualsLabel'),
            data: resPts,
            backgroundColor: palette.secondary,
            borderColor: palette.bg,
            borderWidth: 1,
            pointRadius: resPts.length > 200 ? 3 : 4.5,
          },
          {
            type: 'line',
            label: t('calcStats.plots.zeroBaseline'),
            data: [
              { x: stats.x.min, y: 0 },
              { x: stats.x.max, y: 0 },
            ],
            borderColor: palette.danger,
            borderWidth: 1.5,
            borderDash: [5, 4],
            pointRadius: 0,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          legend: { labels: { color: palette.text, boxWidth: 12, font: { size: 11 } } },
        },
        scales: {
          x: {
            type: 'linear',
            title: { display: true, text: xLabel, color: palette.muted, font: { size: 11 } },
            ticks: { color: palette.muted, font: { size: 11 } },
            grid: { color: palette.grid },
          },
          y: {
            type: 'linear',
            title: { display: true, text: t('calcStats.plots.residualAxis'), color: palette.muted, font: { size: 11 } },
            ticks: { color: palette.muted, font: { size: 11 } },
            grid: { color: palette.grid },
          },
        },
      },
    };
  }, [stats, xLabel, palette, t]);

  const config =
    kind === 'scatter' ? scatterConfig : kind === 'line' ? lineConfig : residualsConfig;
  const ariaLabel =
    kind === 'scatter'
      ? t('calcStats.plots.scatterAria', { xLabel, yLabel })
      : kind === 'line'
        ? t('calcStats.plots.lineAria', { xLabel, yLabel })
        : t('calcStats.plots.residualsAria', { xLabel, yLabel });
  const exportFilename =
    kind === 'scatter' ? 'scatter-plot.png' : kind === 'line' ? 'line-plot.png' : 'residuals-plot.png';

  return (
    <ChartJsCanvas
      config={config}
      ariaLabel={ariaLabel}
      exportFilename={exportFilename}
      bgColor={palette.bg}
    />
  );
}
