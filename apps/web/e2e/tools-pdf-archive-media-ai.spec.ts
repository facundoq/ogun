import { expect, test } from '@playwright/test';
import { createMinimalPdf, createMinimalZip, expectCliCommand, TINY_GREEN_PNG } from './helpers';

test.describe('PDF, Archive, Video/Audio & AI Tools', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  test('pdf-studio: inspects & rotates a PDF and bundles an image into a PDF', async ({ page }) => {
    await page.goto('/tools/pdf-studio');
    await expect(page.getByRole('heading', { level: 1, name: /PDF Studio/i })).toBeVisible();

    // Rotate a minimal 1-page PDF
    await page.getByRole('radio', { name: 'Rotate', exact: true }).click();
    await page.locator('input[type="file"]').setInputFiles({
      name: 'sample.pdf',
      mimeType: 'application/pdf',
      buffer: createMinimalPdf('Ogun Rotate Test'),
    });
    await page.locator('main').getByRole('button', { name: 'Run PDF rotate' }).click();
    await expect(page.getByText('PDF Output Ready')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('ogun-rotate.pdf')).toBeVisible();

    // Clear previous PDF before switching to Img -> PDF
    await page.getByRole('button', { name: 'Remove file' }).first().click();

    // Img -> PDF
    await page.getByRole('radio', { name: 'Img→PDF', exact: true }).click();
    await page.locator('input[type="file"]').setInputFiles({
      name: 'page1.png',
      mimeType: 'image/png',
      buffer: TINY_GREEN_PNG,
    });
    await page.locator('main').getByRole('button', { name: 'Run PDF fromImages' }).click();
    await expect(page.getByText('ogun-fromImages.pdf')).toBeVisible({ timeout: 15_000 });

    await expectCliCommand(page, /\$ ogun pdf from-images/);
  });

  test('archive-studio: inspects a ZIP archive and packs files into a new ZIP', async ({
    page,
  }) => {
    await page.goto('/tools/archive-studio');
    await expect(page.getByRole('heading', { level: 1, name: /Archive Inspector/i })).toBeVisible();

    // Inspect & Extract
    await page.locator('input[type="file"]').setInputFiles({
      name: 'bundle.zip',
      mimeType: 'application/zip',
      buffer: createMinimalZip('notes/readme.txt', 'Ogun archive test payload\n'),
    });
    await expect(page.getByText('notes/readme.txt')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: 'Extract', exact: true }).first()).toBeVisible();

    // Compress / Pack
    await page.getByRole('radio', { name: 'Compress / Pack', exact: true }).click();
    await page.locator('input[type="file"]').setInputFiles({
      name: 'hello.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('hello archive'),
    });
    await page.locator('main').getByRole('button', { name: 'Build .zip Archive' }).click();
    await expect(page.getByText('Archive Built Successfully')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('ogun-archive.zip')).toBeVisible();

    await expectCliCommand(page, /\$ ogun archive create .* --format zip/);
  });

  test('video-audio-studio: switches tabs/formats, updates CLI command, and enables run on file load', async ({
    page,
  }) => {
    await page.goto('/tools/video-audio-studio');
    await expect(
      page.getByRole('heading', { level: 1, name: /Video & Audio Studio/i }),
    ).toBeVisible();

    const primaryBtn = page.locator('main').getByRole('button', { name: 'Process Video' });
    await expect(primaryBtn).toBeDisabled();

    // Switch through Resize/Crop, Trim/Compress, and Audio tabs
    await page.getByRole('radio', { name: 'Resize/Crop', exact: true }).click();
    await expect(page.getByRole('radio', { name: '9:16', exact: true })).toBeVisible();
    await expectCliCommand(page, /\$ ogun video resize clip\.mp4 --aspect 9:16/);

    await page.getByRole('radio', { name: 'Trim/Compress', exact: true }).click();
    await expectCliCommand(page, /\$ ogun video trim clip\.mp4 --start 0/);

    await page.getByRole('radio', { name: 'Audio', exact: true }).click();
    await page.getByRole('radio', { name: 'WAV', exact: true }).click();
    await expect(page.locator('main').getByRole('button', { name: 'Extract WAV' })).toBeDisabled();
    await expectCliCommand(page, /\$ ogun audio extract clip\.mp4 --format wav/);

    // Loading a clip enables the action button (without downloading external FFmpeg core)
    await page.locator('input[type="file"]').setInputFiles({
      name: 'clip.mp4',
      mimeType: 'video/mp4',
      buffer: Buffer.from('00000018667479706d703432', 'hex'),
    });
    await expect(page.locator('main').getByRole('button', { name: 'Extract WAV' })).toBeEnabled();
  });

  test('ai-ocr: selects language packs, updates CLI command, and enables OCR on image upload', async ({
    page,
  }) => {
    await page.goto('/tools/ai-ocr');
    await expect(page.getByRole('heading', { level: 1, name: /Local OCR/i })).toBeVisible();

    const extractBtn = page.locator('main').getByRole('button', { name: 'Extract Text (OCR)' });
    await expect(extractBtn).toBeDisabled();

    await page.getByRole('radio', { name: 'French', exact: true }).click();
    await expectCliCommand(page, /\$ ogun ocr page\.png --lang fra/);

    // Loading an image enables the OCR trigger (offline-safe without fetching traineddata CDN)
    await page.locator('input[type="file"]').setInputFiles({
      name: 'receipt.png',
      mimeType: 'image/png',
      buffer: TINY_GREEN_PNG,
    });
    await expect(extractBtn).toBeEnabled();
    await expect(page.getByText('receipt.png')).toBeVisible();
  });

  test('ai-bg-remove: runs local Rust WASM chroma-key background removal on green PNG', async ({
    page,
  }) => {
    await page.goto('/tools/ai-bg-remove');
    await expect(
      page.getByRole('heading', { level: 1, name: /Local Background & Chroma Key Remover/i }),
    ).toBeVisible();

    const runBtn = page.locator('main').getByRole('button', { name: 'Remove Background (PNG)' });
    await expect(runBtn).toBeDisabled();

    await page.locator('input[type="file"]').setInputFiles({
      name: 'greenscreen.png',
      mimeType: 'image/png',
      buffer: TINY_GREEN_PNG,
    });
    await expect(runBtn).toBeEnabled();
    await runBtn.click();

    await expect(page.locator('main').getByRole('button', { name: 'Save', exact: true })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByRole('button', { name: 'Before', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'After', exact: true })).toBeVisible();

    await expectCliCommand(page, /\$ ogun img chroma-key photo\.png --color "#00FF00"/);
  });
});
