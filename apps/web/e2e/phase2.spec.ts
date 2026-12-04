import { expect, test } from '@playwright/test';

test.describe('Phase 2 Suites — GIF Studio, Image Studio, PDF & Archive', () => {
  test('verifies GIF Studio generator, Image Studio color/OKLCH, PDF & Archive routes', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    // 1. GIF Studio — Create Utility Gradient GIF via Rust WASM
    await page.goto('/tools/gif-studio');
    await page.getByRole('radio', { name: 'Create' }).click();
    await page.getByRole('button', { name: /Generate GIF/i }).click();
    await expect(page.getByText(/Frames:/i)).toBeVisible({ timeout: 15_000 });

    // 2. Image Studio — Color/OKLCH Converter via Rust WASM
    await page.goto('/tools/img-studio');
    await page.getByRole('radio', { name: 'Color/Palette' }).click();
    await expect(page.getByText(/oklch\(/i)).toBeVisible({ timeout: 15_000 });

    // 3. PDF Studio loads cleanly
    await page.goto('/tools/pdf-studio');
    await expect(page.getByRole('heading', { name: /PDF Studio/i })).toBeVisible();

    // 4. Archive Studio loads cleanly
    await page.goto('/tools/archive-studio');
    await expect(page.getByRole('heading', { name: /Archive Inspector/i })).toBeVisible();
  });
});
