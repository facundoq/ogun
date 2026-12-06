import { expect, test } from '@playwright/test';

test.describe('Phase 2 Suites — GIF, Color, PDF & Archive Tools', () => {
  test('verifies GIF Creator, Color/OKLCH Converter, PDF Merge & Archive routes', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    // 1. Utility GIF Creator via Rust WASM
    await page.goto('/gif-create');
    await page.locator('main').getByRole('button', { name: /Generate GIF/i }).click();
    await expect(page.getByText(/Frames:/i)).toBeVisible({ timeout: 15_000 });

    // 2. Color & OKLCH Palette Converter via Rust WASM
    await page.goto('/color');
    await expect(page.getByText(/oklch\(/i)).toBeVisible({ timeout: 15_000 });

    // 3. PDF Merge loads cleanly (and /pdf alias resolves here)
    await page.goto('/pdf');
    await expect(page.getByRole('heading', { level: 1, name: 'PDF Merge' })).toBeVisible();

    // 4. Archive Inspector & Creator routes load cleanly
    await page.goto('/unzip');
    await expect(page.getByRole('heading', { level: 1, name: /Archive Inspector/i })).toBeVisible();
    await page.goto('/zip');
    await expect(page.getByRole('heading', { level: 1, name: /Archive Creator/i })).toBeVisible();
  });
});
