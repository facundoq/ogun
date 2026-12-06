import { expect, test } from '@playwright/test';

test.describe('Phase 1 Suites — Text, Calc, Barcode, Doc & Offline Packs', () => {
  test('verifies live WASM execution across text, calc, barcode, doc, and offline packs', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    // 1. Separated Case Converter
    await page.goto('/case');
    await expect(page.getByText(/ogunOfflineMultitool/)).toBeVisible({
      timeout: 15_000,
    });

    // 2. Chmod Calculator
    await page.goto('/chmod');
    await expect(page.getByText('rwxr-xr-x', { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('chmod 755 <file>')).toBeVisible();

    // 3. Barcode & QR Generator
    await page.goto('/qr');
    await expect(page.locator('main svg path').first()).toBeVisible({ timeout: 15_000 });

    // 4. Structured Data Converter (CSV -> JSON)
    await page.goto('/csv');
    await page.locator('main').getByRole('button', { name: /Convert CSV → JSON/i }).click();
    await expect(page.locator('textarea').last()).toHaveValue(/Ada Lovelace/, {
      timeout: 15_000,
    });

    // 5. Offline Packs Manager
    await page.goto('/offline');
    await expect(page.getByRole('heading', { name: 'Offline WASM Packs' })).toBeVisible();
    await expect(page.getByText(/Download All for Offline Use/i)).toBeVisible();
  });
});
