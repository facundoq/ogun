import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { ThemeProvider } from '../components/ui';
import {
  compoundScheduleToCsv,
  computeCompoundInterest,
  formatMoney,
} from '../engines/compoundInterest';
import CalcCompoundTool from '../tools/calc-compound';
import { createWorkflowStep, executeAutoStep } from '../workflows';

describe('Compound Interest Engine & UI', () => {
  it('matches exact closed-form values across compounding frequencies', () => {
    const P = 10000;
    const r = 0.06;
    const t = 10;
    const cases = [
      { freq: 'annually', expected: P * Math.pow(1 + r, t), ear: (Math.pow(1 + r, 1) - 1) * 100 },
      {
        freq: 'semiannually',
        expected: P * Math.pow(1 + r / 2, 2 * t),
        ear: (Math.pow(1 + r / 2, 2) - 1) * 100,
      },
      {
        freq: 'quarterly',
        expected: P * Math.pow(1 + r / 4, 4 * t),
        ear: (Math.pow(1 + r / 4, 4) - 1) * 100,
      },
      {
        freq: 'monthly',
        expected: P * Math.pow(1 + r / 12, 12 * t),
        ear: (Math.pow(1 + r / 12, 12) - 1) * 100,
      },
      {
        freq: 'daily',
        expected: P * Math.pow(1 + r / 365, 365 * t),
        ear: (Math.pow(1 + r / 365, 365) - 1) * 100,
      },
      {
        freq: 'continuous',
        expected: P * Math.exp(r * t),
        ear: (Math.exp(r) - 1) * 100,
      },
    ] as const;

    for (const c of cases) {
      const res = computeCompoundInterest({
        principal: P,
        annualRatePercent: r * 100,
        years: t,
        compoundingFrequency: c.freq,
        contributionAmount: 0,
        contributionFrequency: 'none',
        contributionTiming: 'end',
        inflationRatePercent: 0,
      });

      expect(res.finalBalance).toBeCloseTo(c.expected, 6);
      expect(res.effectiveAnnualRatePercent).toBeCloseTo(c.ear, 6);
      expect(res.totalInterest).toBeCloseTo(c.expected - P, 6);
      expect(res.totalContributions).toBe(0);
      expect(res.schedule).toHaveLength(t + 1);
      expect(res.schedule[0].endingBalance).toBe(P);
      expect(res.growthMultiple).toBeCloseTo(c.expected / P, 6);
    }
  });

  it('handles 0% rate, contributions, end vs beginning timing, and inflation', () => {
    const zeroRate = computeCompoundInterest({
      principal: 5000,
      annualRatePercent: 0,
      years: 5,
      compoundingFrequency: 'monthly',
      contributionAmount: 100,
      contributionFrequency: 'monthly',
      contributionTiming: 'end',
      inflationRatePercent: 0,
    });
    expect(zeroRate.finalBalance).toBeCloseTo(11000, 6);
    expect(zeroRate.totalInterest).toBeCloseTo(0, 6);
    expect(zeroRate.exactDoublingYears).toBeNull();
    expect(zeroRate.ruleOf72Years).toBeNull();

    const endMonthly = computeCompoundInterest({
      principal: 10000,
      annualRatePercent: 6,
      years: 10,
      compoundingFrequency: 'monthly',
      contributionAmount: 200,
      contributionFrequency: 'monthly',
      contributionTiming: 'end',
      inflationRatePercent: 2.5,
    });
    // Closed-form future value of ordinary annuity + principal
    const i = 0.06 / 12;
    const expectedEnd =
      10000 * Math.pow(1 + i, 120) + 200 * ((Math.pow(1 + i, 120) - 1) / i);
    expect(endMonthly.finalBalance).toBeCloseTo(expectedEnd, 5);
    expect(endMonthly.totalContributions).toBe(24000);
    expect(endMonthly.totalInvested).toBe(34000);
    expect(endMonthly.realFinalBalance).toBeCloseTo(expectedEnd / Math.pow(1.025, 10), 5);

    const begMonthly = computeCompoundInterest({
      principal: 10000,
      annualRatePercent: 6,
      years: 10,
      compoundingFrequency: 'monthly',
      contributionAmount: 200,
      contributionFrequency: 'monthly',
      contributionTiming: 'beginning',
      inflationRatePercent: 0,
    });
    expect(begMonthly.finalBalance).toBeGreaterThan(endMonthly.finalBalance);
    const expectedBeg =
      10000 * Math.pow(1 + i, 120) + 200 * ((Math.pow(1 + i, 120) - 1) / i) * (1 + i);
    expect(begMonthly.finalBalance).toBeCloseTo(expectedBeg, 5);

    const quarterly = computeCompoundInterest({
      principal: 0,
      annualRatePercent: 8,
      years: 2,
      compoundingFrequency: 'quarterly',
      contributionAmount: 500,
      contributionFrequency: 'quarterly',
      contributionTiming: 'end',
      inflationRatePercent: 0,
    });
    expect(quarterly.totalContributions).toBe(4000);
    const iq = 0.08 / 4;
    expect(quarterly.finalBalance).toBeCloseTo(500 * ((Math.pow(1 + iq, 8) - 1) / iq), 5);

    const annual = computeCompoundInterest({
      principal: 1000,
      annualRatePercent: 10,
      years: 3,
      compoundingFrequency: 'annually',
      contributionAmount: 100,
      contributionFrequency: 'annually',
      contributionTiming: 'beginning',
      inflationRatePercent: 0,
    });
    expect(annual.totalContributions).toBe(300);
    // Yr 1: (1000+100)*1.1=1210, Yr 2: (1210+100)*1.1=1441, Yr 3: (1441+100)*1.1=1695.1
    expect(annual.finalBalance).toBeCloseTo(1695.1, 6);
    expect(annual.ruleOf72Years).toBeCloseTo(7.2, 6);
    expect(annual.exactDoublingYears).toBeCloseTo(Math.log(2) / Math.log(1.1), 6);
  });

  it('formats money, exports CSV, and rejects invalid inputs', () => {
    expect(formatMoney(1234.56, 'USD')).toBe('$1,234.56');
    expect(formatMoney(1234.56, 'JPY')).toBe('¥1,235');

    const res = computeCompoundInterest({
      principal: 1000,
      annualRatePercent: 5,
      years: 2,
      compoundingFrequency: 'annually',
      contributionAmount: 0,
      contributionFrequency: 'none',
      contributionTiming: 'end',
      inflationRatePercent: 0,
    });
    const csv = compoundScheduleToCsv(res);
    const lines = csv.split('\n');
    expect(lines).toHaveLength(4);
    expect(lines[0]).toBe(
      'Year,StartingBalance,YearContributions,YearInterest,TotalInvested,CumulativeInterest,EndingBalance,RealEndingBalance',
    );
    expect(lines[3]).toContain('2,1050.00,0.00,52.50,1000.00,102.50,1102.50,1102.50');

    expect(() =>
      computeCompoundInterest({
        principal: -1,
        annualRatePercent: 5,
        years: 10,
        compoundingFrequency: 'monthly',
        contributionAmount: 0,
        contributionFrequency: 'none',
        contributionTiming: 'end',
        inflationRatePercent: 0,
      }),
    ).toThrow(/principal/i);

    expect(() =>
      computeCompoundInterest({
        principal: 1000,
        annualRatePercent: 5,
        years: 0,
        compoundingFrequency: 'monthly',
        contributionAmount: 0,
        contributionFrequency: 'none',
        contributionTiming: 'end',
        inflationRatePercent: 0,
      }),
    ).toThrow(/years/i);

    expect(() =>
      computeCompoundInterest({
        principal: 1000,
        annualRatePercent: -100,
        years: 5,
        compoundingFrequency: 'monthly',
        contributionAmount: 0,
        contributionFrequency: 'none',
        contributionTiming: 'end',
        inflationRatePercent: 0,
      }),
    ).toThrow(/rate/i);
  });

  it('renders CalcCompoundTool, updates live, toggles inflation, and shows errors on invalid input', () => {
    render(
      <ThemeProvider>
        <MemoryRouter>
          <CalcCompoundTool />
        </MemoryRouter>
      </ThemeProvider>,
    );

    expect(
      screen.getByRole('heading', { name: 'Compound Interest Calculator' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Final Balance:')).toBeInTheDocument();
    expect(screen.getByText('Effective APY:')).toBeInTheDocument();
    expect(screen.getByText('7.23%')).toBeInTheDocument(); // 7% monthly APY
    expect(screen.queryByText('Real Value:')).toBeNull();

    // Update compounding frequency to Annually -> APY becomes 7.00%
    fireEvent.change(screen.getByLabelText('Compounding Frequency'), {
      target: { value: 'annually' },
    });
    expect(screen.getByText('7.00%')).toBeInTheDocument();

    // Update principal and check schedule table updates
    fireEvent.change(screen.getByLabelText(/Initial Principal/), {
      target: { value: '25000' },
    });
    expect(screen.getAllByText('$25,000.00').length).toBeGreaterThan(0);

    // Enable inflation -> Real Value stat and column appear
    fireEvent.change(screen.getByLabelText('Annual Inflation Rate value'), {
      target: { value: '3' },
    });
    expect(screen.getByText('Real Value:')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Real Value' })).toBeInTheDocument();

    // Switch chart mode
    fireEvent.click(screen.getByRole('radio', { name: 'Growth Curve' }));
    expect(
      screen.getByRole('img', {
        name: /Line chart comparing total balance and total invested/,
      }),
    ).toBeInTheDocument();

    // Negative principal displays error banner
    fireEvent.change(screen.getByLabelText(/Initial Principal/), {
      target: { value: '-500' },
    });
    expect(screen.getByRole('alert')).toHaveTextContent(/principal/i);
  });

  it('executes calc-compound in workflow runner and returns JSON data artifact', async () => {
    const step = createWorkflowStep('calc-compound', {
      params: {
        annualRatePercent: 8,
        years: 5,
        compoundingFrequency: 'annually',
        contributionAmount: 0,
        contributionFrequency: 'none',
      },
    });

    const out = await executeAutoStep(step, {
      kind: 'text',
      dataType: 'text',
      text: '$10,000',
    });

    expect(out.kind).toBe('text');
    expect(out.dataType).toBe('data');
    if (out.kind === 'text') {
      const parsed = JSON.parse(out.text);
      expect(parsed.totalPrincipal).toBe(10000);
      expect(parsed.finalBalance).toBeCloseTo(10000 * Math.pow(1.08, 5), 4);
      expect(parsed.schedule).toHaveLength(6);
    }
  });
});
