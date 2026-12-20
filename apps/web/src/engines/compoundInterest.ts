export type CompoundingFrequency =
  | 'annually'
  | 'semiannually'
  | 'quarterly'
  | 'monthly'
  | 'daily'
  | 'continuous';

export type ContributionFrequency = 'none' | 'monthly' | 'quarterly' | 'annually';

export type ContributionTiming = 'end' | 'beginning';

export type CurrencyCode = 'USD' | 'EUR' | 'GBP' | 'JPY';

export const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  JPY: '¥',
};

export const COMPOUNDING_OPTIONS: readonly {
  value: CompoundingFrequency;
  label: string;
  periodsPerYear: number | null;
}[] = [
  { value: 'annually', label: 'Annually (1×/yr)', periodsPerYear: 1 },
  { value: 'semiannually', label: 'Semi-Annually (2×/yr)', periodsPerYear: 2 },
  { value: 'quarterly', label: 'Quarterly (4×/yr)', periodsPerYear: 4 },
  { value: 'monthly', label: 'Monthly (12×/yr)', periodsPerYear: 12 },
  { value: 'daily', label: 'Daily (365×/yr)', periodsPerYear: 365 },
  { value: 'continuous', label: 'Continuous', periodsPerYear: null },
];

export interface CompoundInterestInput {
  principal: number;
  annualRatePercent: number;
  years: number;
  compoundingFrequency: CompoundingFrequency;
  contributionAmount: number;
  contributionFrequency: ContributionFrequency;
  contributionTiming: ContributionTiming;
  inflationRatePercent: number;
}

export interface CompoundScheduleRow {
  year: number;
  startingBalance: number;
  yearContributions: number;
  yearInterest: number;
  cumulativePrincipal: number;
  cumulativeContributions: number;
  cumulativeInvested: number;
  cumulativeInterest: number;
  endingBalance: number;
  realEndingBalance: number;
}

export interface CompoundInterestResult {
  input: CompoundInterestInput;
  finalBalance: number;
  totalPrincipal: number;
  totalContributions: number;
  totalInvested: number;
  totalInterest: number;
  interestSharePercent: number;
  effectiveAnnualRatePercent: number;
  realFinalBalance: number;
  growthMultiple: number;
  ruleOf72Years: number | null;
  exactDoublingYears: number | null;
  schedule: CompoundScheduleRow[];
}

function getPeriodsPerYear(freq: CompoundingFrequency): number | null {
  switch (freq) {
    case 'annually':
      return 1;
    case 'semiannually':
      return 2;
    case 'quarterly':
      return 4;
    case 'monthly':
      return 12;
    case 'daily':
      return 365;
    case 'continuous':
      return null;
  }
}

function shouldContributeInMonth(
  month: number,
  freq: ContributionFrequency,
  timing: ContributionTiming,
): boolean {
  if (freq === 'none') return false;
  if (freq === 'monthly') return true;
  if (freq === 'quarterly') {
    return timing === 'beginning' ? month % 3 === 1 : month % 3 === 0;
  }
  return timing === 'beginning' ? month === 1 : month === 12;
}

export function computeCompoundInterest(input: CompoundInterestInput): CompoundInterestResult {
  const {
    principal,
    annualRatePercent,
    years,
    compoundingFrequency,
    contributionAmount,
    contributionFrequency,
    contributionTiming,
    inflationRatePercent,
  } = input;

  if (!Number.isFinite(principal) || principal < 0) {
    throw new Error('Initial principal must be a finite number greater than or equal to 0.');
  }
  if (!Number.isFinite(contributionAmount) || contributionAmount < 0) {
    throw new Error('Regular contribution must be a finite number greater than or equal to 0.');
  }
  if (!Number.isFinite(annualRatePercent) || annualRatePercent <= -100 || annualRatePercent > 1000) {
    throw new Error('Annual interest rate must be greater than -100% and at most 1000%.');
  }
  if (!Number.isFinite(years) || !Number.isInteger(years) || years < 1 || years > 100) {
    throw new Error('Time horizon must be a whole number of years between 1 and 100.');
  }
  if (!Number.isFinite(inflationRatePercent) || inflationRatePercent < 0 || inflationRatePercent > 100) {
    throw new Error('Annual inflation rate must be between 0% and 100%.');
  }

  const r = annualRatePercent / 100;
  const n = getPeriodsPerYear(compoundingFrequency);

  const ear = n === null ? Math.exp(r) - 1 : Math.pow(1 + r / n, n) - 1;
  const monthlyGrowthFactor = n === null ? Math.exp(r / 12) : Math.pow(1 + r / n, n / 12);
  const inflationRate = inflationRatePercent / 100;

  let balance = principal;
  let cumulativeContributions = 0;
  let cumulativeInterest = 0;

  const schedule: CompoundScheduleRow[] = [
    {
      year: 0,
      startingBalance: principal,
      yearContributions: 0,
      yearInterest: 0,
      cumulativePrincipal: principal,
      cumulativeContributions: 0,
      cumulativeInvested: principal,
      cumulativeInterest: 0,
      endingBalance: principal,
      realEndingBalance: principal,
    },
  ];

  for (let year = 1; year <= years; year++) {
    const startingBalance = balance;
    let yearContributions = 0;
    let yearInterest = 0;

    for (let month = 1; month <= 12; month++) {
      const contributes =
        contributionAmount > 0 &&
        shouldContributeInMonth(month, contributionFrequency, contributionTiming);

      if (contributes && contributionTiming === 'beginning') {
        balance += contributionAmount;
        yearContributions += contributionAmount;
      }

      const interest = balance * (monthlyGrowthFactor - 1);
      balance += interest;
      yearInterest += interest;

      if (contributes && contributionTiming === 'end') {
        balance += contributionAmount;
        yearContributions += contributionAmount;
      }
    }

    cumulativeContributions += yearContributions;
    cumulativeInterest += yearInterest;
    const cumulativeInvested = principal + cumulativeContributions;
    const realEndingBalance =
      inflationRate > 0 ? balance / Math.pow(1 + inflationRate, year) : balance;

    schedule.push({
      year,
      startingBalance,
      yearContributions,
      yearInterest,
      cumulativePrincipal: principal,
      cumulativeContributions,
      cumulativeInvested,
      cumulativeInterest,
      endingBalance: balance,
      realEndingBalance,
    });
  }

  const totalInvested = principal + cumulativeContributions;
  const finalBalance = balance;
  const totalInterest = cumulativeInterest;
  const interestSharePercent = finalBalance > 0 ? (totalInterest / finalBalance) * 100 : 0;
  const realFinalBalance =
    inflationRate > 0 ? finalBalance / Math.pow(1 + inflationRate, years) : finalBalance;
  const growthMultiple = totalInvested > 0 ? finalBalance / totalInvested : 0;
  const ruleOf72Years = annualRatePercent > 0 ? 72 / annualRatePercent : null;
  const exactDoublingYears = ear > 0 ? Math.log(2) / Math.log(1 + ear) : null;

  return {
    input: { ...input },
    finalBalance,
    totalPrincipal: principal,
    totalContributions: cumulativeContributions,
    totalInvested,
    totalInterest,
    interestSharePercent,
    effectiveAnnualRatePercent: ear * 100,
    realFinalBalance,
    growthMultiple,
    ruleOf72Years,
    exactDoublingYears,
    schedule,
  };
}

export function formatMoney(value: number, currency: CurrencyCode): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: currency === 'JPY' ? 0 : 2,
  }).format(Number.isFinite(value) ? value : 0);
}

export function compoundScheduleToCsv(result: CompoundInterestResult): string {
  const header =
    'Year,StartingBalance,YearContributions,YearInterest,TotalInvested,CumulativeInterest,EndingBalance,RealEndingBalance';
  const rows = result.schedule.map((row) =>
    [
      row.year,
      row.startingBalance.toFixed(2),
      row.yearContributions.toFixed(2),
      row.yearInterest.toFixed(2),
      row.cumulativeInvested.toFixed(2),
      row.cumulativeInterest.toFixed(2),
      row.endingBalance.toFixed(2),
      row.realEndingBalance.toFixed(2),
    ].join(','),
  );
  return [header, ...rows].join('\n');
}
