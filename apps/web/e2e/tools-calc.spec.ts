import { expect, test } from '@playwright/test';
import { expectCliCommand } from './helpers';

test.describe('Calculators, Network & Barcode Tools', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  test('calc-math-units: evaluates Scientific, Programmer bitwise, and Unit conversions', async ({
    page,
  }) => {
    await page.goto('/calc');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Scientific, Programmer Calc & Unit Converter' }),
    ).toBeVisible();

    // Scientific
    const exprInput = page.getByPlaceholder('e.g. (12 + 4) * sqrt(81) / 3');
    await exprInput.fill('2 + 3 * 4');
    await expect(page.getByText('14', { exact: true })).toBeVisible({ timeout: 15_000 });

    // Programmer bitwise AND (0xFF & 0x0F = 15)
    await page.getByRole('radio', { name: 'Programmer', exact: true }).click();
    await expect(page.getByText('255', { exact: true }).first()).toBeVisible({ timeout: 10_000 });
    await page.getByRole('radio', { name: 'AND', exact: true }).click();
    await expect(page.getByText('15', { exact: true }).first()).toBeVisible({ timeout: 10_000 });

    // Units: temperature 100 C -> 212 F
    await page.getByRole('radio', { name: 'Units', exact: true }).click();
    await expect(page.getByText(/0\.62137/)).toBeVisible({ timeout: 10_000 });
    await page.getByLabel('Unit category').selectOption('temperature');
    await page.locator('input[type="number"]').first().fill('100');
    await expect(page.getByText(/212\s+f/i)).toBeVisible({ timeout: 10_000 });

    await expectCliCommand(page, /\$ ogun calc unit temperature 100/);
  });

  test('calc-datetime: computes date diff, parses Unix timestamp, and renders World Clock', async ({
    page,
  }) => {
    await page.goto('/date');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Date Calculator, Timestamps & World Clock' }),
    ).toBeVisible();

    // Default 2026-01-01 -> 2026-12-31 = 364 days
    await expect(page.getByText('364', { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Asia/Tokyo')).toBeVisible();

    // Change End Date -> 2026-01-15 = 14 days
    await page.locator('input[type="date"]').nth(1).fill('2026-01-15');
    await expect(page.getByText('14', { exact: true })).toBeVisible({ timeout: 10_000 });

    // Parse deterministic Unix timestamp 1700000000 -> 2023-11-14T22:13:20
    await page
      .getByPlaceholder('now, 1700000000, or 2026-06-01T12:00:00Z')
      .fill('1700000000');
    await expect(page.getByText(/2023-11-14T22:13:20/)).toBeVisible({ timeout: 10_000 });

    await expectCliCommand(page, /\$ ogun calc date-diff 2026-01-01 2026-01-15/);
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

    // Change octal mode to 644 -> rw-r--r--
    const octalInput = page.locator('main input[type="text"]').first();
    await octalInput.fill('644');
    await expect(page.getByText('rw-r--r--', { exact: true })).toBeVisible({ timeout: 10_000 });

    // Toggle owner Write off -> 444 / r--r--r--
    await page.getByRole('switch').nth(1).click();
    await expect(octalInput).toHaveValue('444', { timeout: 10_000 });
    await expect(page.getByText('r--r--r--', { exact: true })).toBeVisible();

    await expectCliCommand(page, /\$ ogun calc chmod 444/);
  });

  test('calc-network: calculates IPv4 & IPv6 CIDR subnets and handles invalid CIDR', async ({
    page,
  }) => {
    await page.goto('/subnet');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Network, CIDR Subnet & IP Inspector' }),
    ).toBeVisible();

    // Default 192.168.1.42/24
    await expect(page.getByText('192.168.1.0', { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('255.255.255.0', { exact: true })).toBeVisible();
    await expect(page.getByText('192.168.1.254', { exact: true })).toBeVisible();

    // IPv4 /16
    const cidrInput = page.getByPlaceholder('10.0.0.1/24 or 2001:db8::1/64');
    await cidrInput.fill('10.0.0.1/16');
    await expect(page.getByText('10.0.255.255', { exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('65536', { exact: true })).toBeVisible();

    // IPv6 /64
    await cidrInput.fill('2001:db8::1/64');
    await expect(page.getByText('IPv6', { exact: true })).toBeVisible({ timeout: 10_000 });

    // Invalid CIDR shows alert
    await cidrInput.fill('999.999.999.999/99');
    await expect(page.getByRole('alert')).toBeVisible({ timeout: 10_000 });

    await expectCliCommand(page, /\$ ogun calc subnet /);
  });

  test('calc-design-everyday: verifies WCAG contrast, Aspect/DPI, Split Bill & Pomodoro', async ({
    page,
  }) => {
    await page.goto('/contrast');
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'WCAG Contrast, Aspect/DPI, Split Bill & Pomodoro',
      }),
    ).toBeVisible();

    // WCAG default passes AA & AAA
    await expect(page.getByText('PASS', { exact: true }).first()).toBeVisible({ timeout: 15_000 });
    await page.locator('main input[type="text"]').nth(0).fill('#F8FAFC');
    await expect(page.getByText('FAIL', { exact: true }).first()).toBeVisible({ timeout: 10_000 });

    // Aspect/DPI: 1920x1080 -> 16:9
    await page.getByRole('radio', { name: 'Aspect/DPI', exact: true }).click();
    await expect(page.getByText('16:9', { exact: true })).toBeVisible({ timeout: 10_000 });
    await expectCliCommand(page, /\$ ogun calc aspect 1920 1080/);

    // Split Bill renders summary
    await page.getByRole('radio', { name: 'Split Bill', exact: true }).click();
    await expect(page.getByText('Bill Summary')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/Per Person/)).toBeVisible();

    // Pomodoro starts and resets
    await page.getByRole('radio', { name: 'Pomodoro', exact: true }).click();
    await expect(page.getByText('25:00')).toBeVisible();
    await page.getByRole('button', { name: 'Start Focus', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await expect(page.getByText('25:00')).toBeVisible();
  });

  test('barcode-studio: generates QR, EAN-13, Code 128 barcodes and renders Decode mode', async ({
    page,
  }) => {
    await page.goto('/qr');
    await expect(
      page.getByRole('heading', { level: 1, name: 'QR Code & Barcode Generator / Scanner' }),
    ).toBeVisible();

    // Default QR SVG rendered
    await expect(page.locator('main svg path').first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('QR', { exact: true }).first()).toBeVisible();

    // Switch to EAN-13
    await page.getByRole('radio', { name: 'EAN-13', exact: true }).click();
    const contentInput = page.getByPlaceholder('URL, text, or numeric barcode...');
    await expect(contentInput).toHaveValue('4006381333931');
    await expect(page.getByText('EAN13', { exact: true })).toBeVisible({ timeout: 10_000 });

    // Switch to Code 128
    await page.getByRole('radio', { name: 'Code 128', exact: true }).click();
    await expect(contentInput).toHaveValue('OGUN-2026');
    await expect(page.getByText('CODE128', { exact: true })).toBeVisible({ timeout: 10_000 });

    await expectCliCommand(page, /\$ ogun barcode generate "OGUN-2026" --format code128/);

    // Switch to Decode Image mode
    await page.getByRole('radio', { name: 'Decode Image', exact: true }).click();
    await expect(page.getByText(/Drop an image containing a QR code or barcode/i)).toBeVisible();

    // Alias /barcode opens the same tool directly
    await page.goto('/barcode');
    await expect(
      page.getByRole('heading', { level: 1, name: 'QR Code & Barcode Generator / Scanner' }),
    ).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/barcode');
  });
});
