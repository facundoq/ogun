import { expect, test } from '@playwright/test';
import { expectCliCommand } from './helpers';

test.describe('Dev, Everyday, Design & Barcode Tools', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  test('calc-scientific, calc-programmer & calc-units run as independent tools', async ({
    page,
  }) => {
    // Scientific Calculator
    await page.goto('/calc');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Scientific Calculator' }),
    ).toBeVisible();
    const exprInput = page.getByPlaceholder('e.g. (12 + 4) * sqrt(81) / 3');
    await exprInput.fill('2 + 3 * 4');
    await expect(page.getByText('14', { exact: true })).toBeVisible({ timeout: 15_000 });
    await expectCliCommand(page, /\$ ogun calc eval "2 \+ 3 \* 4"/);

    // Programmer & Bitwise Calculator
    await page.goto('/programmer');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Programmer & Bitwise Calculator' }),
    ).toBeVisible();
    await expect(page.getByText('255', { exact: true }).first()).toBeVisible({ timeout: 10_000 });
    await page.getByRole('radio', { name: 'AND', exact: true }).click();
    await expect(page.getByText('15', { exact: true }).first()).toBeVisible({ timeout: 10_000 });

    // Unit Converter: 100 C -> 212 F
    await page.goto('/units');
    await expect(page.getByRole('heading', { level: 1, name: 'Unit Converter' })).toBeVisible();
    await expect(page.getByText(/0\.62137/)).toBeVisible({ timeout: 10_000 });
    await page.getByLabel('Unit category').selectOption('temperature');
    await page.locator('input[type="number"]').first().fill('100');
    await expect(page.getByText(/212\s+f/i)).toBeVisible({ timeout: 10_000 });
    await expectCliCommand(page, /\$ ogun calc unit temperature 100/);

    // Invert puts output value (212) in input and swaps units (f -> c) -> 100 c
    await page.getByRole('button', { name: 'Invert units and value' }).click();
    await expect(page.locator('input[type="number"]').first()).toHaveValue('212');
    await expect(page.getByLabel('From unit')).toHaveValue('f');
    await expect(page.getByLabel('To unit')).toHaveValue('c');
    await expect(page.getByText(/100\s+c/i)).toBeVisible({ timeout: 10_000 });
  });

  test('calc-date, calc-timestamp & calc-clock run as independent tools', async ({ page }) => {
    // Date Difference Calculator
    await page.goto('/date');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Date Difference Calculator' }),
    ).toBeVisible();
    await expect(page.getByText('364', { exact: true })).toBeVisible({ timeout: 15_000 });
    await page.locator('input[type="date"]').nth(1).fill('2026-01-15');
    await expect(page.getByText('14', { exact: true })).toBeVisible({ timeout: 10_000 });
    await expectCliCommand(page, /\$ ogun calc date-diff 2026-01-01 2026-01-15/);

    // Unix Timestamp Converter
    await page.goto('/timestamp');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Unix Timestamp Converter' }),
    ).toBeVisible();
    await page
      .getByPlaceholder('now, 1700000000, or 2026-06-01T12:00:00Z')
      .fill('1700000000');
    await expect(page.getByText(/2023-11-14T22:13:20/)).toBeVisible({ timeout: 10_000 });
    await expectCliCommand(page, /\$ ogun calc timestamp 1700000000/);

    // World Clock & Timezones — add a city and remove a timezone
    await page.goto('/clock');
    await expect(
      page.getByRole('heading', { level: 1, name: 'World Clock & Timezones' }),
    ).toBeVisible();
    await expect(page.getByText('Asia/Tokyo', { exact: true })).toBeVisible({ timeout: 10_000 });

    // Search and add Paris (Europe/Paris)
    await page.getByLabel('Search timezones or cities').fill('Paris');
    await expect(page.getByLabel('Select timezone or city')).toHaveValue('Europe/Paris');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByText('Europe/Paris', { exact: true })).toBeVisible({ timeout: 10_000 });

    // Remove Asia/Tokyo from the grid
    await page.getByRole('button', { name: 'Remove Asia/Tokyo' }).click();
    await expect(page.getByText('Asia/Tokyo', { exact: true })).toHaveCount(0);
  });

  test('calc-chmod: syncs octal input, symbolic mode, and interactive permission switches', async ({
    page,
  }) => {
    await page.goto('/chmod');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Chmod / Unix Permission Calculator' }),
    ).toBeVisible();

    await expect(page.getByText('rwxr-xr-x', { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('chmod 755 <file>')).toBeVisible();

    const octalInput = page.locator('main input[type="text"]').first();
    await octalInput.fill('644');
    await expect(page.getByText('rw-r--r--', { exact: true })).toBeVisible({ timeout: 10_000 });

    await page.getByRole('switch').nth(1).click();
    await expect(octalInput).toHaveValue('444', { timeout: 10_000 });
    await expect(page.getByText('r--r--r--', { exact: true })).toBeVisible();

    await expectCliCommand(page, /\$ ogun calc chmod 444/);
  });

  test('calc-subnet & calc-ip run as independent network tools', async ({ page }) => {
    // CIDR & Subnet Calculator
    await page.goto('/subnet');
    await expect(
      page.getByRole('heading', { level: 1, name: 'CIDR & Subnet Calculator' }),
    ).toBeVisible();

    await expect(page.getByText('192.168.1.0', { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('255.255.255.0', { exact: true })).toBeVisible();
    await expect(page.getByText('192.168.1.254', { exact: true })).toBeVisible();

    const cidrInput = page.getByPlaceholder('10.0.0.1/24 or 2001:db8::1/64');
    await cidrInput.fill('10.0.0.1/16');
    await expect(page.getByText('10.0.255.255', { exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('65536', { exact: true })).toBeVisible();

    await cidrInput.fill('2001:db8::1/64');
    await expect(page.getByText('IPv6', { exact: true })).toBeVisible({ timeout: 10_000 });

    await cidrInput.fill('999.999.999.999/99');
    await expect(page.getByRole('alert')).toBeVisible({ timeout: 10_000 });

    await expectCliCommand(page, /\$ ogun calc subnet /);

    // IP & User-Agent Inspector
    await page.goto('/ip');
    await expect(
      page.getByRole('heading', { level: 1, name: 'IP & User-Agent Inspector' }),
    ).toBeVisible();
    await expect(page.getByText('Local User-Agent')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('button', { name: 'Lookup Public IP' })).toBeVisible();
  });

  test('design-contrast, design-aspect, calc-bill & calc-pomodoro run as independent tools', async ({
    page,
  }) => {
    // WCAG Contrast Checker — inline color pickers for both fg & bg (no modal input[type=color])
    await page.goto('/contrast');
    await expect(
      page.getByRole('heading', { level: 1, name: 'WCAG Contrast Checker' }),
    ).toBeVisible();
    await expect(page.locator('main .react-colorful')).toHaveCount(2);
    await expect(page.locator('main input[type="color"]')).toHaveCount(0);
    await expect(page.getByText('PASS', { exact: true }).first()).toBeVisible({ timeout: 15_000 });
    await page.locator('main input[type="text"]').nth(0).fill('#F8FAFC');
    await expect(page.getByText('FAIL', { exact: true }).first()).toBeVisible({ timeout: 10_000 });

    // Aspect Ratio & DPI/PPI Calculator
    await page.goto('/aspect');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Aspect Ratio & DPI/PPI Calculator' }),
    ).toBeVisible();
    await expect(page.getByText('16:9', { exact: true }).first()).toBeVisible({ timeout: 10_000 });
    await expect(
      page.getByRole('img', { name: /Display preview: 1920×1080 \(16:9\), 27 inch diagonal/ }),
    ).toBeVisible();
    await expectCliCommand(page, /\$ ogun calc aspect 1920 1080/);

    // Bill & Tip Splitter (default tax 0% & tip 0%: $120 / 4 = $30.00)
    await page.goto('/bill');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Bill & Tip Splitter' }),
    ).toBeVisible();
    await expect(page.getByText('Bill Summary')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/Per Person/)).toBeVisible();
    await expect(page.getByText('$30.00')).toBeVisible();

    // Pomodoro Focus Timer
    await page.goto('/pomodoro');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Pomodoro Focus Timer' }),
    ).toBeVisible();
    await expect(page.getByText('25:00')).toBeVisible();
    await page.getByRole('button', { name: 'Start Focus', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await expect(page.getByText('25:00')).toBeVisible();
  });

  test('barcode-generate & barcode-scan run as independent tools', async ({ page }) => {
    // Generator
    await page.goto('/qr');
    await expect(
      page.getByRole('heading', { level: 1, name: 'QR Code & Barcode Generator' }),
    ).toBeVisible();

    await expect(page.locator('main svg path').first()).toBeVisible({ timeout: 15_000 });

    await page.getByRole('radio', { name: 'EAN-13', exact: true }).click();
    const contentInput = page.getByPlaceholder('URL, text, or numeric barcode...');
    await expect(contentInput).toHaveValue('4006381333931');
    await expect(page.getByText('EAN13', { exact: true })).toBeVisible({ timeout: 10_000 });

    await page.getByRole('radio', { name: 'Code 128', exact: true }).click();
    await expect(contentInput).toHaveValue('ogun-2026');
    await expect(page.getByText('CODE128', { exact: true })).toBeVisible({ timeout: 10_000 });
    await expectCliCommand(page, /\$ ogun barcode generate "ogun-2026" --format code128/);

    // Alias /barcode opens the generator directly
    await page.goto('/barcode');
    await expect(
      page.getByRole('heading', { level: 1, name: 'QR Code & Barcode Generator' }),
    ).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/barcode');

    // Scanner
    await page.goto('/scan');
    await expect(
      page.getByRole('heading', { level: 1, name: 'QR & Barcode Scanner' }),
    ).toBeVisible();
    await expect(page.getByText(/Drop an image containing a QR code or barcode/i)).toBeVisible();
  });

  test('calc-stats: plots 1D/2D datasets and computes mean, median, quartiles, std dev, and linear regression', async ({
    page,
  }) => {
    await page.goto('/stats');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Statistical Toolbox' }),
    ).toBeVisible();

    // Default 1D dataset renders Histogram canvas & summary metrics
    const histCanvas = page.locator('canvas[role="img"]').first();
    await expect(histCanvas).toBeVisible();
    const box = await histCanvas.boundingBox();
    expect((box?.width ?? 0) > 100 && (box?.height ?? 0) > 100).toBe(true);

    // Custom 1D dataset with exact known mean/median/quartiles/IQR
    const input = page.getByRole('textbox', { name: 'Statistical dataset input' });
    await input.fill('10, 20, 30, 40, 50');
    await expect(page.getByText('1D (5 values)')).toBeVisible();
    await expect(page.locator('dt', { hasText: 'Arithmetic Mean' }).locator('+ dd')).toHaveText('30');
    await expect(page.locator('dt', { hasText: 'Median (Q2)' }).locator('+ dd')).toHaveText('30');
    await expect(page.locator('dt', { hasText: 'Q1 (25%)' }).locator('+ dd')).toHaveText('20');
    await expect(page.locator('dt', { hasText: 'Q3 (75%)' }).locator('+ dd')).toHaveText('40');
    await expect(page.locator('dt', { hasText: 'IQR (Q3 − Q1)' }).locator('+ dd')).toHaveText('20');

    // Switch to Box Plot SVG and ECDF
    await page.getByRole('radio', { name: 'Box Plot', exact: true }).click();
    await expect(page.locator('svg[role="img"]')).toBeVisible();
    await page.getByRole('radio', { name: 'ECDF', exact: true }).click();
    await expect(page.locator('canvas[role="img"]')).toBeVisible();

    // 2D exact linear data y = 2x + 3
    await input.fill('X,Y\n1,5\n2,7\n3,9\n4,11\n5,13');
    await expect(page.getByText('2D (5 X/Y pairs)')).toBeVisible();
    await expect(page.getByText('y = 2x + 3')).toBeVisible();
    await expect(page.locator('dt', { hasText: 'Pearson r' }).locator('+ dd')).toHaveText('1');
    await expect(page.locator('dt', { hasText: 'R² (Fit)' }).locator('+ dd')).toHaveText('1');

    // Switch 2D plot modes (Line & Residuals)
    await page.getByRole('radio', { name: 'Line', exact: true }).click();
    await expect(page.locator('canvas[role="img"]')).toBeVisible();
    await page.getByRole('radio', { name: 'Residuals', exact: true }).click();
    await expect(page.locator('canvas[role="img"]')).toBeVisible();

    // Invalid input shows alert and hides stale output panels
    await input.fill('not valid numbers');
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.getByText('Correlation & Linear Regression')).toHaveCount(0);
  });
});
