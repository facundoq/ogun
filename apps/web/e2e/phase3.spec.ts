import { expect, test } from '@playwright/test';

// CRC-valid 4x4 solid green (#00FF00) RGBA PNG for local chroma-key cutout test
const TINY_GREEN_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAD0lEQVR4nGNg+I8GSRcAACxQH+H81I9XAAAAAElFTkSuQmCC',
  'base64',
);

test('Phase 3: Separated Video/Audio Tools, OCR, Background Remover & On-Demand Models UI', async ({
  page,
}) => {
  // 1. Separated Video & Audio tools render focused UIs & live CLI commands
  await page.goto('/video');
  await expect(page.getByRole('heading', { level: 1, name: 'Video Format Converter' })).toBeVisible();

  await page.goto('/video-crop');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Video Crop & Social Resizer' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'CLI', exact: true }).click();
  await expect(page.getByText(/ogun video resize/i)).toBeVisible();

  await page.goto('/audio');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Audio Extractor & Converter' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'CLI', exact: true }).click();
  await expect(page.getByText(/ogun audio extract/i)).toBeVisible();

  // 2. Local OCR renders language selector & CLI command
  await page.goto('/ocr');
  await expect(page.getByRole('heading', { level: 1, name: /Local OCR/i })).toBeVisible();
  await page.getByRole('button', { name: 'CLI', exact: true }).click();
  await page.getByRole('radio', { name: 'Spanish' }).click();
  await expect(page.getByText(/ogun ocr page\.png --lang spa/i)).toBeVisible();

  // 3. Background & Chroma Key Remover runs real Rust WASM chroma-key cutout
  await page.goto('/bg-remove');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Background & Chroma Key Remover' }),
  ).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles({
    name: 'green.png',
    mimeType: 'image/png',
    buffer: TINY_GREEN_PNG,
  });
  await page.getByRole('button', { name: /Remove Background \(PNG\)/i }).first().click();
  await expect(page.getByRole('button', { name: 'Save', exact: true }).first()).toBeVisible({
    timeout: 20_000,
  });

  // 4. Offline Packs page shows both 8 WASM packs and On-Demand AI/Media models with upfront sizes
  await page.goto('/offline');
  await expect(page.getByRole('heading', { name: /Offline WASM Packs/i })).toBeVisible();
  await expect(page.getByRole('heading', { name: /On-Demand AI & Media Models/i })).toBeVisible();
  await expect(page.getByRole('heading', { name: /FFmpeg WASM Core/i })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Tesseract OCR — English/i })).toBeVisible();
});
