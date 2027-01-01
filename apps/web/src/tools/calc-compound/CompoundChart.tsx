import {
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  Filler,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
  type ChartConfiguration,
  type ChartDataset,
} from 'chart.js';
import { Download } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../components/ui';
import {
  formatMoney,
  type CompoundInterestResult,
  type CurrencyCode,
} from '../../engines/compoundInterest';
import { saveFile } from '../../platform';

Chart.register(
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
  Legend,
  Filler,
);

export type CompoundChartMode = 'stacked' | 'curve';

interface ChartPalette {
  bg: string;
  text: string;
  muted: string;
  grid: string;
  principal: string;
  principalFill: string;
  contributions: string;
  contributionsFill: string;
  interest: string;
  interestFill: string;
  real: string;
}

function getPalette(resolvedTheme: 'light' | 'dark'): ChartPalette {
  if (resolvedTheme === 'dark') {
    return {
      bg: '#11161d',
      text: '#f1f5f9',
      muted: '#94a3b8',
      grid: 'rgba(148, 163, 184, 0.16)',
      principal: '#38bdf8',
      principalFill: 'rgba(56, 189, 248, 0.65)',
      contributions: '#a78bfa',
      contributionsFill: 'rgba(167, 139, 250, 0.65)',
      interest: '#fb923c',
      interestFill: 'rgba(251, 146, 60, 0.72)',
      real: '#34d399',
    };
  }
  return {
    bg: '#ffffff',
    text: '#0f172a',
    muted: '#475569',
    grid: 'rgba(15, 23, 42, 0.10)',
    principal: '#0284c7',
    principalFill: 'rgba(2, 132, 199, 0.72)',
    contributions: '#7c3aed',
    contributionsFill: 'rgba(124, 58, 237, 0.68)',
    interest: '#ea580c',
    interestFill: 'rgba(234, 88, 12, 0.76)',
    real: '#059669',
  };
}

function formatCompactMoney(value: number, currency: CurrencyCode): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value);
}

export function CompoundChart({
  result,
  currency,
  mode,
}: {
  result: CompoundInterestResult;
  currency: CurrencyCode;
  mode: CompoundChartMode;
}) {
  const { t } = useTranslation('tools-calc');
  const { resolved } = useTheme();
  const palette = useMemo(() => getPalette(resolved), [resolved]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  const showReal = result.input.inflationRatePercent > 0;

  const config = useMemo<ChartConfiguration>(() => {
    const labels = result.schedule.map((r) => t('calcCompound.chart.yearLabel', { year: r.year }));

    if (mode === 'stacked') {
      const datasets: ChartDataset<'bar' | 'line', number[]>[] = [
        {
          type: 'bar',
          label: t('calcCompound.chart.initialPrincipal'),
          data: result.schedule.map((r) => r.cumulativePrincipal),
          backgroundColor: palette.principalFill,
          borderColor: palette.principal,
          borderWidth: 1,
          stack: 'balance',
        },
        {
          type: 'bar',
          label: t('calcCompound.chart.regularContributions'),
          data: result.schedule.map((r) => r.cumulativeContributions),
          backgroundColor: palette.contributionsFill,
          borderColor: palette.contributions,
          borderWidth: 1,
          stack: 'balance',
        },
        {
          type: 'bar',
          label: t('calcCompound.chart.compoundInterest'),
          data: result.schedule.map((r) => r.cumulativeInterest),
          backgroundColor: palette.interestFill,
          borderColor: palette.interest,
          borderWidth: 1,
          stack: 'balance',
        },
      ];

      if (showReal) {
        datasets.push({
          type: 'line',
          label: t('calcCompound.chart.inflationAdjusted'),
          data: result.schedule.map((r) => r.realEndingBalance),
          borderColor: palette.real,
          backgroundColor: palette.real,
          borderWidth: 2,
          borderDash: [6, 4],
          pointRadius: result.schedule.length > 25 ? 0 : 2.5,
          tension: 0.25,
          fill: false,
        });
      }

      return {
        type: 'bar',
        data: { labels, datasets },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: {
              labels: { color: palette.text, boxWidth: 12, font: { size: 11 } },
            },
            tooltip: {
              callbacks: {
                label: (ctx) =>
                  `${ctx.dataset.label}: ${formatMoney(Number(ctx.parsed.y ?? 0), currency)}`,
              },
            },
          },
          scales: {
            x: {
              stacked: true,
              ticks: { color: palette.muted, maxTicksLimit: 12, font: { size: 11 } },
              grid: { color: palette.grid },
            },
            y: {
              stacked: true,
              beginAtZero: true,
              ticks: {
                color: palette.muted,
                font: { size: 11 },
                callback: (val) => formatCompactMoney(Number(val), currency),
              },
              grid: { color: palette.grid },
            },
          },
        },
      };
    }

    const curveDatasets: ChartDataset<'line', number[]>[] = [
      {
        label: t('calcCompound.chart.totalBalance'),
        data: result.schedule.map((r) => r.endingBalance),
        borderColor: palette.interest,
        backgroundColor:
          resolved === 'dark' ? 'rgba(251, 146, 60, 0.18)' : 'rgba(234, 88, 12, 0.14)',
        borderWidth: 2.5,
        pointRadius: result.schedule.length > 25 ? 0 : 2.5,
        tension: 0.25,
        fill: true,
      },
      {
        label: t('calcCompound.chart.totalInvested'),
        data: result.schedule.map((r) => r.cumulativeInvested),
        borderColor: palette.principal,
        backgroundColor:
          resolved === 'dark' ? 'rgba(56, 189, 248, 0.12)' : 'rgba(2, 132, 199, 0.10)',
        borderWidth: 2,
        pointRadius: result.schedule.length > 25 ? 0 : 2,
        tension: 0.1,
        fill: true,
      },
    ];

    if (showReal) {
      curveDatasets.push({
        label: t('calcCompound.chart.inflationAdjusted'),
        data: result.schedule.map((r) => r.realEndingBalance),
        borderColor: palette.real,
        borderWidth: 2,
        borderDash: [6, 4],
        pointRadius: result.schedule.length > 25 ? 0 : 2,
        tension: 0.25,
        fill: false,
      });
    }

    return {
      type: 'line',
      data: { labels, datasets: curveDatasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            labels: { color: palette.text, boxWidth: 12, font: { size: 11 } },
          },
          tooltip: {
            callbacks: {
              label: (ctx) =>
                `${ctx.dataset.label}: ${formatMoney(Number(ctx.parsed.y ?? 0), currency)}`,
            },
          },
        },
        scales: {
          x: {
            ticks: { color: palette.muted, maxTicksLimit: 12, font: { size: 11 } },
            grid: { color: palette.grid },
          },
          y: {
            beginAtZero: true,
            ticks: {
              color: palette.muted,
              font: { size: 11 },
              callback: (val) => formatCompactMoney(Number(val), currency),
            },
            grid: { color: palette.grid },
          },
        },
      },
    };
  }, [result, currency, mode, palette, resolved, showReal, t]);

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

  const handleSavePng = async () => {
    const srcCanvas = canvasRef.current;
    if (!srcCanvas || srcCanvas.width === 0 || srcCanvas.height === 0) return;
    const out = document.createElement('canvas');
    out.width = srcCanvas.width;
    out.height = srcCanvas.height;
    const ctx = out.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(srcCanvas, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, 'image/png'));
    if (!blob) return;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    await saveFile(bytes, `compound-interest-${mode}.png`, 'image/png');
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="relative h-72 w-full rounded-xl border border-border-default bg-surface-subtle/40 p-2.5 sm:h-80">
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={
            mode === 'stacked'
              ? t('calcCompound.chart.stackedAria')
              : t('calcCompound.chart.curveAria')
          }
        />
      </div>
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => void handleSavePng()}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border-default bg-surface-subtle px-3 text-xs font-medium text-text-primary hover:border-border-strong"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          {t('calcCompound.chart.savePng')}
        </button>
      </div>
    </div>
  );
}
