export interface LoanInput {
  principal: number;
  annualRatePct: number;
  years: number;
  extraMonthlyPayment?: number;
  paymentsPerYear?: 12 | 26 | 52;
}

export interface AmortizationRow {
  period: number;
  payment: number;
  principalPaid: number;
  interestPaid: number;
  extraPaid: number;
  remainingBalance: number;
  cumulativeInterest: number;
}

export interface LoanResult {
  periodicPayment: number;
  totalPaid: number;
  totalInterest: number;
  payoffPeriods: number;
  baselineTotalInterest: number;
  baselinePayoffPeriods: number;
  interestSaved: number;
  periodsSaved: number;
  paymentsPerYear: number;
  schedule: AmortizationRow[];
}

function simulateSchedule(
  principal: number,
  annualRatePct: number,
  totalPeriods: number,
  paymentsPerYear: number,
  extraPerPeriod: number,
): { periodicPayment: number; schedule: AmortizationRow[]; totalInterest: number; totalPaid: number } {
  const safePrincipal = Math.max(0, Number.isFinite(principal) ? principal : 0);
  const safeRate = Math.max(0, Number.isFinite(annualRatePct) ? annualRatePct : 0);
  const safePeriods = Math.max(1, Math.min(1200, Math.round(totalPeriods)));
  const safeExtra = Math.max(0, Number.isFinite(extraPerPeriod) ? extraPerPeriod : 0);

  const r = safeRate / 100 / paymentsPerYear;
  const basePayment =
    safePrincipal === 0
      ? 0
      : r === 0
        ? safePrincipal / safePeriods
        : (safePrincipal * r * (1 + r) ** safePeriods) / ((1 + r) ** safePeriods - 1);

  let balance = safePrincipal;
  let cumulativeInterest = 0;
  let totalPaid = 0;
  const schedule: AmortizationRow[] = [];

  for (let period = 1; period <= safePeriods && balance > 0.005; period++) {
    const interest = balance * r;
    const desiredPrincipal = Math.max(0, basePayment - interest);
    const actualPrincipal = Math.min(balance, desiredPrincipal);
    balance -= actualPrincipal;

    const actualExtra = Math.min(balance, safeExtra);
    balance -= actualExtra;
    if (balance < 0.005) balance = 0;

    const payment = actualPrincipal + interest + actualExtra;
    cumulativeInterest += interest;
    totalPaid += payment;

    schedule.push({
      period,
      payment,
      principalPaid: actualPrincipal,
      interestPaid: interest,
      extraPaid: actualExtra,
      remainingBalance: balance,
      cumulativeInterest,
    });
  }

  return {
    periodicPayment: basePayment,
    schedule,
    totalInterest: cumulativeInterest,
    totalPaid,
  };
}

export function calculateLoanAmortization(input: LoanInput): LoanResult {
  const paymentsPerYear = input.paymentsPerYear ?? 12;
  const years = Math.max(0.25, Math.min(50, Number.isFinite(input.years) ? input.years : 30));
  const totalPeriods = Math.max(1, Math.round(years * paymentsPerYear));
  const extraMonthly = Math.max(0, input.extraMonthlyPayment ?? 0);
  const extraPerPeriod = (extraMonthly * 12) / paymentsPerYear;

  const baseline = simulateSchedule(
    input.principal,
    input.annualRatePct,
    totalPeriods,
    paymentsPerYear,
    0,
  );
  const active = simulateSchedule(
    input.principal,
    input.annualRatePct,
    totalPeriods,
    paymentsPerYear,
    extraPerPeriod,
  );

  return {
    periodicPayment: baseline.periodicPayment,
    totalPaid: active.totalPaid,
    totalInterest: active.totalInterest,
    payoffPeriods: active.schedule.length,
    baselineTotalInterest: baseline.totalInterest,
    baselinePayoffPeriods: baseline.schedule.length,
    interestSaved: Math.max(0, baseline.totalInterest - active.totalInterest),
    periodsSaved: Math.max(0, baseline.schedule.length - active.schedule.length),
    paymentsPerYear,
    schedule: active.schedule,
  };
}

export function amortizationScheduleToCsv(result: LoanResult): string {
  const lines = [
    'period,payment,principal,interest,extra,remaining_balance,cumulative_interest',
  ];
  for (const row of result.schedule) {
    lines.push(
      [
        row.period,
        row.payment.toFixed(2),
        row.principalPaid.toFixed(2),
        row.interestPaid.toFixed(2),
        row.extraPaid.toFixed(2),
        row.remainingBalance.toFixed(2),
        row.cumulativeInterest.toFixed(2),
      ].join(','),
    );
  }
  return lines.join('\n');
}
