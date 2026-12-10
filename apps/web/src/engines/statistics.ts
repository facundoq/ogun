import {
  bin as d3Bin,
  thresholdFreedmanDiaconis,
  thresholdScott,
  thresholdSturges,
} from 'd3-array';
import {
  coefficientOfVariation,
  geometricMean,
  harmonicMean,
  interquartileRange,
  kernelDensityEstimation,
  linearRegression,
  linearRegressionLine,
  maxSorted,
  mean,
  medianAbsoluteDeviation,
  medianSorted,
  minSorted,
  numericSort,
  quantileSorted,
  rootMeanSquare,
  rSquared,
  sampleCorrelation,
  sampleCovariance,
  sampleKurtosis,
  sampleRankCorrelation,
  sampleSkewness,
  sampleStandardDeviation,
  sampleVariance,
  standardDeviation,
  sum,
  uniqueCountSorted,
  variance,
} from 'simple-statistics';

export type DatasetDimension = '1d' | '2d';
export type DimensionPreference = 'auto' | '1d' | '2d';
export type HistogramRule = 'fd' | 'sturges' | 'scott' | 'custom';

export interface ParsedNumericTable {
  columns: string[];
  rows: number[][];
  skippedRows: number;
  inferredDimension: DatasetDimension;
}

export interface ParsedDataset {
  dimension: DatasetDimension;
  columns: string[];
  xColumnIndex: number;
  yColumnIndex: number;
  xLabel: string;
  yLabel: string;
  values1d: number[];
  points2d: [number, number][];
  skippedRows: number;
}

export interface UnivariateStats {
  count: number;
  uniqueCount: number;
  sum: number;
  mean: number;
  median: number;
  modes: number[];
  modeFrequency: number;
  geometricMean: number | null;
  harmonicMean: number | null;
  rms: number;
  min: number;
  max: number;
  range: number;
  q1: number;
  q3: number;
  iqr: number;
  p5: number;
  p10: number;
  p90: number;
  p95: number;
  sampleStd: number | null;
  populationStd: number;
  sampleVariance: number | null;
  populationVariance: number;
  sem: number | null;
  mad: number;
  cv: number | null;
  skewness: number | null;
  kurtosis: number | null;
  lowerFence: number;
  upperFence: number;
  whiskerLow: number;
  whiskerHigh: number;
  outliers: number[];
  sorted: number[];
}

export interface LinearRegressionStats {
  slope: number;
  intercept: number;
  rSquared: number;
  rmse: number;
  equation: string;
  residuals: { x: number; y: number; predicted: number; residual: number }[];
}

export interface BivariateStats {
  count: number;
  x: UnivariateStats;
  y: UnivariateStats;
  covariance: number | null;
  pearsonR: number | null;
  spearmanRho: number | null;
  regression: LinearRegressionStats | null;
}

export interface HistogramBin {
  x0: number;
  x1: number;
  midpoint: number;
  count: number;
  density: number;
}

export interface HistogramResult {
  bins: HistogramBin[];
  kdeCurve: { x: number; y: number }[];
}

function parseFiniteNumber(raw: string): number | null {
  const cleaned = raw.trim().replace(/^["']|["']$/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function splitRowTokens(line: string, delimiter: RegExp): string[] {
  return line
    .trim()
    .split(delimiter)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function detectDelimiter(lines: string[]): RegExp {
  const sample = lines.slice(0, 10);
  if (sample.some((l) => l.includes('\t'))) return /\t+/;
  if (sample.some((l) => l.includes(';'))) return /\s*;\s*/;
  if (sample.some((l) => l.includes(','))) return /\s*,\s*/;
  return /\s+/;
}

/**
 * Parse raw text (1D list, 2D pairs, CSV/TSV with optional headers, or JSON array)
 * into a clean numeric table.
 */
export function parseNumericTable(raw: string): ParsedNumericTable {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('Enter numbers, X/Y pairs, CSV/TSV data, or a JSON array to analyze.');
  }

  // 1. Try JSON input ([1,2,3], [[1,2],[3,4]], or [{"x":1,"y":2}])
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed) && parsed.length > 0) {
        if (parsed.every((v) => typeof v === 'number' && Number.isFinite(v))) {
          return {
            columns: ['Value'],
            rows: (parsed as number[]).map((n) => [n]),
            skippedRows: 0,
            inferredDimension: '1d',
          };
        }
        if (
          parsed.every(
            (v) =>
              Array.isArray(v) &&
              v.length >= 2 &&
              v.every((cell) => typeof cell === 'number' && Number.isFinite(cell)),
          )
        ) {
          const width = Math.min(...(parsed as number[][]).map((r) => r.length));
          const columns =
            width === 2 ? ['X', 'Y'] : Array.from({ length: width }, (_, i) => `Col ${i + 1}`);
          return {
            columns,
            rows: (parsed as number[][]).map((r) => r.slice(0, width)),
            skippedRows: 0,
            inferredDimension: '2d',
          };
        }
        if (parsed.every((v) => v && typeof v === 'object' && !Array.isArray(v))) {
          const objects = parsed as Record<string, unknown>[];
          const candidateKeys = Object.keys(objects[0]);
          const numericKeys = candidateKeys.filter((k) =>
            objects.some((o) => typeof o[k] === 'number' && Number.isFinite(o[k] as number)),
          );
          if (numericKeys.length > 0) {
            const rows: number[][] = [];
            let skipped = 0;
            for (const o of objects) {
              const vals = numericKeys.map((k) => {
                const v = o[k];
                return typeof v === 'number' && Number.isFinite(v)
                  ? v
                  : typeof v === 'string'
                    ? parseFiniteNumber(v)
                    : null;
              });
              if (vals.every((v): v is number => v !== null)) {
                rows.push(vals);
              } else {
                skipped++;
              }
            }
            if (rows.length > 0) {
              return {
                columns: numericKeys,
                rows,
                skippedRows: skipped,
                inferredDimension: numericKeys.length >= 2 ? '2d' : '1d',
              };
            }
          }
        }
      }
    } catch {
      // Fall through to delimited parser
    }
  }

  // 2. Delimited text / CSV / TSV / whitespace lines
  const nonEmptyLines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));

  if (nonEmptyLines.length === 0) {
    throw new Error('No numeric values found.');
  }

  // Single-line list of numbers (e.g., "12, 15, 18, 22, 25" or "10 20 30 40")
  if (nonEmptyLines.length === 1) {
    const tokens = splitRowTokens(nonEmptyLines[0], /[\s,;]+/);
    const nums: number[] = [];
    let skipped = 0;
    for (const tok of tokens) {
      const n = parseFiniteNumber(tok);
      if (n !== null) nums.push(n);
      else skipped++;
    }
    if (nums.length === 0) {
      throw new Error('Could not parse any valid numbers from the input.');
    }
    return {
      columns: ['Value'],
      rows: nums.map((n) => [n]),
      skippedRows: skipped,
      inferredDimension: '1d',
    };
  }

  // Multi-line data: check whether lines have consistent multi-column structure or flat 1D tokens
  const delim = detectDelimiter(nonEmptyLines);
  const tokenized = nonEmptyLines.map((line) => splitRowTokens(line, delim));

  // Detect optional header row: first row has no valid numbers while second row has numbers
  let headerTokens: string[] | null = null;
  let dataTokens = tokenized;
  const firstRowNums = tokenized[0].filter((t) => parseFiniteNumber(t) !== null).length;
  const secondRowNums = tokenized[1]?.filter((t) => parseFiniteNumber(t) !== null).length ?? 0;
  if (firstRowNums === 0 && secondRowNums > 0) {
    headerTokens = tokenized[0].map((h) => h.replace(/^["']|["']$/g, '').trim() || 'Col');
    dataTokens = tokenized.slice(1);
  }

  // Check if rows are uniform multi-column (2D/table) vs ragged 1D numeric list across lines
  const colCounts = dataTokens.map((r) => r.length);
  const maxCols = Math.max(...colCounts);
  const minCols = Math.min(...colCounts);

  if (maxCols >= 2 && minCols >= 2) {
    // Identify columns that are predominantly numeric
    const width = headerTokens ? Math.min(headerTokens.length, maxCols) : minCols;
    const numericColIndices: number[] = [];
    for (let c = 0; c < width; c++) {
      let validCount = 0;
      for (const row of dataTokens) {
        if (c < row.length && parseFiniteNumber(row[c]) !== null) {
          validCount++;
        }
      }
      if (validCount >= Math.max(1, Math.ceil(dataTokens.length * 0.5))) {
        numericColIndices.push(c);
      }
    }

    if (numericColIndices.length >= 2) {
      const rows: number[][] = [];
      let skipped = 0;
      for (const row of dataTokens) {
        const parsed = numericColIndices.map((idx) =>
          idx < row.length ? parseFiniteNumber(row[idx]) : null,
        );
        if (parsed.every((v): v is number => v !== null)) {
          rows.push(parsed);
        } else {
          skipped++;
        }
      }
      if (rows.length > 0) {
        const columns = numericColIndices.map((idx, pos) => {
          if (headerTokens && headerTokens[idx]) return headerTokens[idx];
          if (numericColIndices.length === 2) return pos === 0 ? 'X' : 'Y';
          return `Col ${idx + 1}`;
        });
        return {
          columns,
          rows,
          skippedRows: skipped,
          inferredDimension: '2d',
        };
      }
    } else if (numericColIndices.length === 1) {
      const colIdx = numericColIndices[0];
      const rows: number[][] = [];
      let skipped = 0;
      for (const row of dataTokens) {
        const n = colIdx < row.length ? parseFiniteNumber(row[colIdx]) : null;
        if (n !== null) rows.push([n]);
        else skipped++;
      }
      if (rows.length > 0) {
        return {
          columns: [headerTokens?.[colIdx] || 'Value'],
          rows,
          skippedRows: skipped,
          inferredDimension: '1d',
        };
      }
    }
  }

  // Fallback: flatten all numeric tokens across all lines into 1D
  const values: number[] = [];
  let skipped = 0;
  for (const row of dataTokens) {
    for (const tok of row) {
      const n = parseFiniteNumber(tok);
      if (n !== null) values.push(n);
      else skipped++;
    }
  }
  if (values.length === 0) {
    throw new Error('Could not parse any valid numeric values from the input.');
  }
  return {
    columns: [headerTokens?.[0] || 'Value'],
    rows: values.map((v) => [v]),
    skippedRows: skipped,
    inferredDimension: '1d',
  };
}

export function extractDataset(
  table: ParsedNumericTable,
  preference: DimensionPreference = 'auto',
  xCol = 0,
  yCol = 1,
): ParsedDataset {
  const colCount = table.columns.length;
  const safeX = Math.max(0, Math.min(xCol, colCount - 1));
  const safeY = colCount >= 2 ? Math.max(0, Math.min(yCol === safeX ? (safeX === 0 ? 1 : 0) : yCol, colCount - 1)) : 0;

  let dimension: DatasetDimension = table.inferredDimension;
  if (preference === '1d') {
    dimension = '1d';
  } else if (preference === '2d') {
    if (colCount >= 2) {
      dimension = '2d';
    } else {
      throw new Error('2D mode requires at least 2 numeric columns (e.g. "x, y" per line).');
    }
  }

  if (dimension === '1d') {
    const values1d =
      colCount === 1
        ? table.rows.map((r) => r[0])
        : table.rows.map((r) => r[safeX]);
    return {
      dimension: '1d',
      columns: table.columns,
      xColumnIndex: safeX,
      yColumnIndex: safeY,
      xLabel: table.columns[safeX] ?? 'Value',
      yLabel: '',
      values1d,
      points2d: [],
      skippedRows: table.skippedRows,
    };
  }

  const points2d: [number, number][] = table.rows.map((r) => [r[safeX], r[safeY]]);
  return {
    dimension: '2d',
    columns: table.columns,
    xColumnIndex: safeX,
    yColumnIndex: safeY,
    xLabel: table.columns[safeX] ?? 'X',
    yLabel: table.columns[safeY] ?? 'Y',
    values1d: points2d.map((p) => p[0]),
    points2d,
    skippedRows: table.skippedRows,
  };
}

function findModes(sorted: number[]): { modes: number[]; frequency: number } {
  if (sorted.length === 0) return { modes: [], frequency: 0 };
  const counts = new Map<number, number>();
  let maxFreq = 0;
  for (const v of sorted) {
    const next = (counts.get(v) ?? 0) + 1;
    counts.set(v, next);
    if (next > maxFreq) maxFreq = next;
  }
  if (maxFreq <= 1 && sorted.length > 1) {
    return { modes: [], frequency: 1 };
  }
  const modes: number[] = [];
  for (const [val, freq] of counts.entries()) {
    if (freq === maxFreq) modes.push(val);
  }
  return { modes, frequency: maxFreq };
}

export function computeUnivariateStats(values: number[]): UnivariateStats {
  if (values.length === 0) {
    throw new Error('Cannot compute statistics for an empty dataset.');
  }
  const sorted = numericSort(values);
  const n = sorted.length;
  const total = sum(sorted);
  const avg = mean(sorted);
  const med = medianSorted(sorted);
  const minVal = minSorted(sorted);
  const maxVal = maxSorted(sorted);
  const q1 = quantileSorted(sorted, 0.25);
  const q3 = quantileSorted(sorted, 0.75);
  const iqr = interquartileRange(sorted);
  const p5 = quantileSorted(sorted, 0.05);
  const p10 = quantileSorted(sorted, 0.1);
  const p90 = quantileSorted(sorted, 0.9);
  const p95 = quantileSorted(sorted, 0.95);

  const popVar = variance(sorted);
  const popStd = standardDeviation(sorted);
  const sampVar = n >= 2 ? sampleVariance(sorted) : null;
  const sampStd = n >= 2 ? sampleStandardDeviation(sorted) : null;
  const sem = sampStd !== null ? sampStd / Math.sqrt(n) : null;
  const mad = medianAbsoluteDeviation(sorted);
  const cv = n >= 2 && Math.abs(avg) > 1e-12 ? coefficientOfVariation(sorted) : null;

  const allPositive = minVal > 0;
  const gMean = allPositive ? geometricMean(sorted) : null;
  const hMean = allPositive ? harmonicMean(sorted) : null;
  const rms = rootMeanSquare(sorted);

  let skewness: number | null = null;
  if (n >= 3 && sampStd && sampStd > 0) {
    try {
      const sk = sampleSkewness(sorted);
      skewness = Number.isFinite(sk) ? sk : null;
    } catch {
      skewness = null;
    }
  }

  let kurtosis: number | null = null;
  if (n >= 4 && sampStd && sampStd > 0) {
    try {
      const ku = sampleKurtosis(sorted);
      kurtosis = Number.isFinite(ku) ? ku : null;
    } catch {
      kurtosis = null;
    }
  }

  const lowerFence = q1 - 1.5 * iqr;
  const upperFence = q3 + 1.5 * iqr;
  const inliers = sorted.filter((v) => v >= lowerFence && v <= upperFence);
  const outliers = sorted.filter((v) => v < lowerFence || v > upperFence);
  const whiskerLow = inliers.length > 0 ? inliers[0] : minVal;
  const whiskerHigh = inliers.length > 0 ? inliers[inliers.length - 1] : maxVal;

  const { modes, frequency } = findModes(sorted);

  return {
    count: n,
    uniqueCount: uniqueCountSorted(sorted),
    sum: total,
    mean: avg,
    median: med,
    modes,
    modeFrequency: frequency,
    geometricMean: gMean,
    harmonicMean: hMean,
    rms,
    min: minVal,
    max: maxVal,
    range: maxVal - minVal,
    q1,
    q3,
    iqr,
    p5,
    p10,
    p90,
    p95,
    sampleStd: sampStd,
    populationStd: popStd,
    sampleVariance: sampVar,
    populationVariance: popVar,
    sem,
    mad,
    cv,
    skewness,
    kurtosis,
    lowerFence,
    upperFence,
    whiskerLow,
    whiskerHigh,
    outliers,
    sorted,
  };
}

export function computeBivariateStats(points: [number, number][]): BivariateStats {
  if (points.length === 0) {
    throw new Error('Cannot compute 2D statistics for an empty dataset.');
  }
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const xStats = computeUnivariateStats(xs);
  const yStats = computeUnivariateStats(ys);
  const n = points.length;

  let covariance: number | null = null;
  let pearsonR: number | null = null;
  let spearmanRho: number | null = null;
  let regression: LinearRegressionStats | null = null;

  if (n >= 2) {
    try {
      const cov = sampleCovariance(xs, ys);
      covariance = Number.isFinite(cov) ? cov : null;
    } catch {
      covariance = null;
    }

    if ((xStats.sampleStd ?? 0) > 0 && (yStats.sampleStd ?? 0) > 0) {
      try {
        const r = sampleCorrelation(xs, ys);
        pearsonR = Number.isFinite(r) ? r : null;
      } catch {
        pearsonR = null;
      }
      try {
        const rho = sampleRankCorrelation(xs, ys);
        spearmanRho = Number.isFinite(rho) ? rho : null;
      } catch {
        spearmanRho = null;
      }
    }

    if ((xStats.sampleStd ?? 0) > 0) {
      try {
        const lr = linearRegression(points);
        if (Number.isFinite(lr.m) && Number.isFinite(lr.b)) {
          const lineFn = linearRegressionLine(lr);
          const r2Raw = (yStats.sampleStd ?? 0) > 0 ? rSquared(points, lineFn) : 1;
          const residuals = points.map(([x, y]) => {
            const predicted = lineFn(x);
            return { x, y, predicted, residual: y - predicted };
          });
          const mse = residuals.reduce((acc, pt) => acc + pt.residual * pt.residual, 0) / n;
          const sign = lr.b >= 0 ? '+' : '-';
          const eq = `y = ${formatStatNumber(lr.m, 4)}x ${sign} ${formatStatNumber(Math.abs(lr.b), 4)}`;
          regression = {
            slope: lr.m,
            intercept: lr.b,
            rSquared: Number.isFinite(r2Raw) ? r2Raw : 0,
            rmse: Math.sqrt(mse),
            equation: eq,
            residuals,
          };
        }
      } catch {
        regression = null;
      }
    }
  }

  return {
    count: n,
    x: xStats,
    y: yStats,
    covariance,
    pearsonR,
    spearmanRho,
    regression,
  };
}

export function computeHistogram(
  values: number[],
  rule: HistogramRule = 'fd',
  customBinCount = 10,
): HistogramResult {
  if (values.length === 0) return { bins: [], kdeCurve: [] };
  const sorted = numericSort(values);
  const minVal = sorted[0];
  const maxVal = sorted[sorted.length - 1];

  if (minVal === maxVal) {
    return {
      bins: [
        {
          x0: minVal - 0.5,
          x1: maxVal + 0.5,
          midpoint: minVal,
          count: values.length,
          density: 1,
        },
      ],
      kdeCurve: [],
    };
  }

  let thresholdCount: number;
  if (rule === 'custom') {
    thresholdCount = Math.max(2, Math.min(60, Math.round(customBinCount)));
  } else if (rule === 'sturges') {
    thresholdCount = thresholdSturges(sorted);
  } else if (rule === 'scott') {
    thresholdCount = thresholdScott(sorted, minVal, maxVal);
  } else {
    thresholdCount = thresholdFreedmanDiaconis(sorted, minVal, maxVal);
  }
  thresholdCount = Math.max(2, Math.min(50, thresholdCount || 5));

  const generator = d3Bin().domain([minVal, maxVal]).thresholds(thresholdCount);
  const rawBins = generator(sorted);
  const n = sorted.length;

  const bins: HistogramBin[] = rawBins
    .filter((b) => b.x0 !== undefined && b.x1 !== undefined && b.x1 > b.x0)
    .map((b) => {
      const x0 = b.x0 as number;
      const x1 = b.x1 as number;
      const width = x1 - x0;
      return {
        x0,
        x1,
        midpoint: (x0 + x1) / 2,
        count: b.length,
        density: width > 0 ? b.length / (n * width) : 0,
      };
    });

  // Compute Gaussian KDE overlay scaled to histogram count units so both share the primary Y axis cleanly
  const kdeCurve: { x: number; y: number }[] = [];
  if (n >= 3 && bins.length >= 2) {
    try {
      const kdeFn = kernelDensityEstimation(sorted, 'gaussian', 'nrd');
      const avgBinWidth =
        bins.reduce((acc, b) => acc + (b.x1 - b.x0), 0) / bins.length;
      const steps = 64;
      const span = maxVal - minVal;
      for (let i = 0; i <= steps; i++) {
        const x = minVal + (span * i) / steps;
        const density = kdeFn(x);
        if (Number.isFinite(density)) {
          kdeCurve.push({ x, y: density * n * avgBinWidth });
        }
      }
    } catch {
      // Skip KDE if bandwidth is degenerate
    }
  }

  return { bins, kdeCurve };
}

export function formatStatNumber(val: number | null | undefined, maxDecimals = 4): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  if (Object.is(val, -0)) return '0';
  const abs = Math.abs(val);
  if (abs !== 0 && (abs >= 1e7 || abs < 1e-4)) {
    return val.toExponential(Math.min(maxDecimals, 4));
  }
  return Number(val.toFixed(maxDecimals)).toString();
}
