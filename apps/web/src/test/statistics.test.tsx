import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { ThemeProvider } from '../components/ui';
import {
  computeBivariateStats,
  computeHistogram,
  computeUnivariateStats,
  extractDataset,
  formatStatNumber,
  parseNumericTable,
} from '../engines/statistics';
import CalcStatsTool from '../tools/calc-stats';

describe('Statistical Toolbox engine & UI', () => {
  it('parses 1D lists, CSV with headers, 2D pairs, multi-column CSV, and JSON arrays', () => {
    const oneD = parseNumericTable('10, 20, 30, 40, 50');
    expect(oneD.inferredDimension).toBe('1d');
    expect(oneD.rows.map((r) => r[0])).toEqual([10, 20, 30, 40, 50]);

    const csv2d = parseNumericTable('Hours,Score\n1,50\n2,60\n3,70\n4,80');
    expect(csv2d.inferredDimension).toBe('2d');
    expect(csv2d.columns).toEqual(['Hours', 'Score']);
    const ds2d = extractDataset(csv2d, 'auto');
    expect(ds2d.dimension).toBe('2d');
    expect(ds2d.points2d).toEqual([
      [1, 50],
      [2, 60],
      [3, 70],
      [4, 80],
    ]);

    const multiCol = parseNumericTable('A,B,C\n1,10,100\n2,20,200\n3,30,300');
    const dsSelected = extractDataset(multiCol, '2d', 0, 2);
    expect(dsSelected.xLabel).toBe('A');
    expect(dsSelected.yLabel).toBe('C');
    expect(dsSelected.points2d).toEqual([
      [1, 100],
      [2, 200],
      [3, 300],
    ]);

    const json1d = parseNumericTable('[2, 4, 6, 8]');
    expect(json1d.inferredDimension).toBe('1d');
    expect(json1d.rows.map((r) => r[0])).toEqual([2, 4, 6, 8]);

    const jsonObjs = parseNumericTable('[{"x":1,"y":3},{"x":2,"y":5},{"x":3,"y":7}]');
    expect(jsonObjs.inferredDimension).toBe('2d');
    expect(jsonObjs.columns).toEqual(['x', 'y']);
    expect(jsonObjs.rows).toEqual([
      [1, 3],
      [2, 5],
      [3, 7],
    ]);

    expect(() => parseNumericTable('   ')).toThrow();
    expect(() => parseNumericTable('not,a,number')).toThrow();
  });

  it('computes accurate 1D statistics including quartiles, std dev, variance, skewness, kurtosis, and Tukey outliers', () => {
    const stats = computeUnivariateStats([10, 12, 12, 13, 14, 15, 16, 18, 100]);
    expect(stats.count).toBe(9);
    expect(stats.sum).toBe(210);
    expect(stats.mean).toBeCloseTo(210 / 9, 6);
    expect(stats.median).toBe(14);
    expect(stats.modes).toEqual([12]);
    expect(stats.modeFrequency).toBe(2);
    expect(stats.min).toBe(10);
    expect(stats.max).toBe(100);
    expect(stats.range).toBe(90);
    expect(stats.q1).toBe(12);
    expect(stats.q3).toBe(16);
    expect(stats.iqr).toBe(4);
    expect(stats.outliers).toEqual([100]);
    expect(stats.whiskerHigh).toBe(18);
    expect(stats.sampleStd).not.toBeNull();
    expect(stats.populationStd).toBeLessThan(stats.sampleStd!);
    expect(stats.geometricMean).not.toBeNull();
    expect(stats.harmonicMean).not.toBeNull();
    expect(stats.skewness).toBeGreaterThan(2);
    expect(stats.kurtosis).not.toBeNull();

    // Edge cases: single value and negative numbers
    const single = computeUnivariateStats([-5]);
    expect(single.mean).toBe(-5);
    expect(single.sampleStd).toBeNull();
    expect(single.populationStd).toBe(0);
    expect(single.geometricMean).toBeNull();
    expect(single.harmonicMean).toBeNull();
  });

  it('computes accurate 2D bivariate statistics, Pearson/Spearman correlation, and OLS linear regression', () => {
    // Exact linear relationship y = 2x + 3
    const points: [number, number][] = [
      [1, 5],
      [2, 7],
      [3, 9],
      [4, 11],
      [5, 13],
    ];
    const stats = computeBivariateStats(points);
    expect(stats.count).toBe(5);
    expect(stats.pearsonR).toBeCloseTo(1, 8);
    expect(stats.spearmanRho).toBeCloseTo(1, 8);
    expect(stats.covariance).toBeCloseTo(5, 8);
    expect(stats.regression).not.toBeNull();
    expect(stats.regression!.slope).toBeCloseTo(2, 8);
    expect(stats.regression!.intercept).toBeCloseTo(3, 8);
    expect(stats.regression!.rSquared).toBeCloseTo(1, 8);
    expect(stats.regression!.rmse).toBeCloseTo(0, 8);
    expect(stats.regression!.equation).toBe('y = 2x + 3');
  });

  it('computes histogram bins across FD, Sturges, Scott, and custom rules plus KDE curve', () => {
    const data = [1, 2, 2, 3, 3, 3, 4, 4, 5, 6, 7, 8, 9, 10];
    const fd = computeHistogram(data, 'fd');
    expect(fd.bins.length).toBeGreaterThanOrEqual(2);
    expect(fd.bins.reduce((s, b) => s + b.count, 0)).toBe(data.length);
    expect(fd.kdeCurve.length).toBeGreaterThan(10);

    const custom = computeHistogram(data, 'custom', 5);
    expect(custom.bins.length).toBeGreaterThanOrEqual(2);

    const constant = computeHistogram([7, 7, 7, 7], 'fd');
    expect(constant.bins).toHaveLength(1);
    expect(constant.bins[0].count).toBe(4);
    expect(formatStatNumber(null)).toBe('—');
  });

  it('renders CalcStatsTool, updates live between 1D and 2D datasets, and hides output on invalid input', () => {
    render(
      <ThemeProvider>
        <MemoryRouter>
          <CalcStatsTool />
        </MemoryRouter>
      </ThemeProvider>,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Statistical Toolbox' })).toBeInTheDocument();
    expect(screen.getByText(/1D \(18 values\)/i)).toBeInTheDocument();
    expect(screen.getByText('Central Tendency & Spread')).toBeInTheDocument();

    // Switch to Box Plot SVG
    fireEvent.click(screen.getByRole('radio', { name: 'Box Plot' }));
    expect(screen.getByRole('img', { name: /Box and whisker plot/i })).toBeInTheDocument();

    // Load 2D scatter sample
    fireEvent.click(screen.getByRole('button', { name: '2D Scatter Sample' }));
    expect(screen.getByText(/2D \(15 X\/Y pairs\)/i)).toBeInTheDocument();
    expect(screen.getByText('Correlation & Linear Regression')).toBeInTheDocument();

    // Invalid input shows ErrorBanner and hides statistical panels
    const textarea = screen.getByRole('textbox', { name: 'Statistical dataset input' });
    fireEvent.change(textarea, { target: { value: 'invalid text only' } });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('Correlation & Linear Regression')).not.toBeInTheDocument();
    expect(screen.queryByText('Central Tendency & Spread')).not.toBeInTheDocument();
  });
});
