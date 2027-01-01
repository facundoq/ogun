import { Chart, registerables } from 'chart.js';
import { Download } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActionBar,
  OptionGroup,
  ResultStatBar,
  SegmentedControl,
  ToolShell,
} from '../../components/ui';
import {
  amortizationScheduleToCsv,
  calculateLoanAmortization,
} from '../../engines/loan';
import { saveFile } from '../../platform';
import { getToolById } from '../../registry/tools';

Chart.register(...registerables);

const TOOL = getToolById('calc-loan');

function fmtCurrency(n: number): string {
  return n.toLocaleString(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
}

export default function CalcLoanTool() {
  const { t } = useTranslation('tools-calc');
  const [principal, setPrincipal] = useState(300000);

  const freqOpts = useMemo(
    () =>
      [
        { value: '12', label: t('calcLoan.freqMonthly') },
        { value: '26', label: t('calcLoan.freqBiweekly') },
        { value: '52', label: t('calcLoan.freqWeekly') },
      ] as const,
    [t],
  );
  const [annualRate, setAnnualRate] = useState(6.25);
  const [years, setYears] = useState(30);
  const [extraMonthly, setExtraMonthly] = useState(250);
  const [freq, setFreq] = useState<'12' | '26' | '52'>('12');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  const result = useMemo(
    () =>
      calculateLoanAmortization({
        principal,
        annualRatePct: annualRate,
        years,
        extraMonthlyPayment: extraMonthly,
        paymentsPerYear: Number(freq) as 12 | 26 | 52,
      }),
    [principal, annualRate, years, extraMonthly, freq],
  );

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

    if (chartRef.current) {
      chartRef.current.destroy();
      chartRef.current = null;
    }

    const stride = Math.max(1, Math.ceil(result.schedule.length / 60));
    const sampled = result.schedule.filter(
      (_, i) => i % stride === 0 || i === result.schedule.length - 1,
    );
    const labels = sampled.map((r) =>
      t('calcLoan.chartYearLabel', { year: (r.period / result.paymentsPerYear).toFixed(1) }),
    );

    chartRef.current = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: t('calcLoan.remainingBalance'),
            data: sampled.map((r) => Math.round(r.remainingBalance)),
            borderColor: '#ea580c',
            backgroundColor: 'rgba(234,88,12,0.12)',
            fill: true,
            tension: 0.25,
          },
          {
            label: t('calcLoan.cumulativeInterest'),
            data: sampled.map((r) => Math.round(r.cumulativeInterest)),
            borderColor: '#6366f1',
            backgroundColor: 'rgba(99,102,241,0.08)',
            fill: true,
            tension: 0.25,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom' } },
        scales: { y: { beginAtZero: true } },
      },
    });

    return () => {
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }
    };
  }, [result, t]);

  const monthsSaved = Math.round((result.periodsSaved / result.paymentsPerYear) * 12);

  return (
    <ToolShell
      tool={TOOL}
      inputPanel={
        <OptionGroup
          title={t('calcLoan.title')}
          description={t('calcLoan.description')}
        >
          <SegmentedControl label={t('calcLoan.frequencyLabel')} options={freqOpts} value={freq} onChange={setFreq} />
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs font-medium text-text-muted">
              {t('calcLoan.loanAmount')}
              <input
                type="number"
                min={0}
                step={1000}
                value={principal}
                onChange={(e) => setPrincipal(Math.max(0, Number(e.target.value) || 0))}
                className="min-h-10 rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-sm text-text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-text-muted">
              {t('calcLoan.annualRate')}
              <input
                type="number"
                min={0}
                max={100}
                step={0.05}
                value={annualRate}
                onChange={(e) => setAnnualRate(Math.max(0, Number(e.target.value) || 0))}
                className="min-h-10 rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-sm text-text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-text-muted">
              {t('calcLoan.loanTerm')}
              <input
                type="number"
                min={1}
                max={50}
                value={years}
                onChange={(e) => setYears(Math.max(1, Math.min(50, Number(e.target.value) || 30)))}
                className="min-h-10 rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-sm text-text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-text-muted">
              {t('calcLoan.extraMonthly')}
              <input
                type="number"
                min={0}
                step={25}
                value={extraMonthly}
                onChange={(e) => setExtraMonthly(Math.max(0, Number(e.target.value) || 0))}
                className="min-h-10 rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-sm text-text-primary"
              />
            </label>
          </div>
        </OptionGroup>
      }
      outputPanel={
        <div className="flex flex-col gap-3">
          <ResultStatBar
            items={[
              { label: t('calcLoan.basePayment'), value: fmtCurrency(result.periodicPayment), tone: 'success' },
              { label: t('calcLoan.totalInterest'), value: fmtCurrency(result.totalInterest) },
              {
                label: t('calcLoan.interestSaved'),
                value: fmtCurrency(result.interestSaved),
                tone: result.interestSaved > 0 ? 'success' : 'default',
              },
              {
                label: t('calcLoan.timeSaved'),
                value: monthsSaved > 0 ? `${Math.floor(monthsSaved / 12)}y ${monthsSaved % 12}m` : '0m',
              },
            ]}
          />
          <div className="h-64 rounded-2xl border border-border-default bg-surface-card p-3">
            <canvas ref={canvasRef} aria-label={t('calcLoan.chartAria')} />
          </div>
          <div className="max-h-72 overflow-auto rounded-xl border border-border-default bg-surface-card">
            <table className="w-full border-collapse text-right font-mono text-xs tabular-nums">
              <thead className="sticky top-0 bg-surface-subtle text-text-muted">
                <tr>
                  <th className="border-b border-border-default px-2.5 py-2 text-left">#</th>
                  <th className="border-b border-border-default px-2.5 py-2">{t('calcLoan.colPayment')}</th>
                  <th className="border-b border-border-default px-2.5 py-2">{t('calcLoan.colPrincipal')}</th>
                  <th className="border-b border-border-default px-2.5 py-2">{t('calcLoan.colInterest')}</th>
                  <th className="border-b border-border-default px-2.5 py-2">{t('calcLoan.colBalance')}</th>
                </tr>
              </thead>
              <tbody>
                {result.schedule.slice(0, 120).map((r) => (
                  <tr key={r.period} className="border-b border-border-default/50 last:border-b-0">
                    <td className="px-2.5 py-1.5 text-left text-text-muted">{r.period}</td>
                    <td className="px-2.5 py-1.5 text-text-primary">{fmtCurrency(r.payment)}</td>
                    <td className="px-2.5 py-1.5 text-text-primary">{fmtCurrency(r.principalPaid + r.extraPaid)}</td>
                    <td className="px-2.5 py-1.5 text-text-muted">{fmtCurrency(r.interestPaid)}</td>
                    <td className="px-2.5 py-1.5 text-text-primary">{fmtCurrency(r.remainingBalance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ActionBar
            primaryLabel={t('calcLoan.exportCsv')}
            primaryIcon={<Download className="h-4 w-4" />}
            onPrimary={() => {
              const csv = amortizationScheduleToCsv(result);
              void saveFile(new TextEncoder().encode(csv), 'loan-amortization.csv', 'text/csv');
            }}
          />
        </div>
      }
    />
  );
}
