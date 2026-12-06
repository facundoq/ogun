import { expect, test } from '@playwright/test';
import { createMinimalPdf, createMinimalZip, expectCliCommand, TINY_GREEN_PNG } from './helpers';

test.describe('PDF, Archive, Video/Audio & Image AI Tools', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  test('all 8 separated PDF tools load and execute key Rust WASM operations', async ({ page }) => {
    // 1. PDF Rotate
    await page.goto('/pdf-rotate');
    await expect(page.getByRole('heading', { level: 1, name: 'PDF Rotate' })).toBeVisible();
    await page.locator('input[type="file"]').setInputFiles({
      name: 'sample.pdf',
      mimeType: 'application/pdf',
      buffer: createMinimalPdf('Ogun Rotate Test'),
    });
    await page.locator('main').getByRole('button', { name: 'Rotate PDF' }).click();
    await expect(page.getByText('PDF Output Ready')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('ogun-rotate.pdf')).toBeVisible();

    // 2. Images to PDF
    await page.goto('/img-to-pdf');
    await expect(page.getByRole('heading', { level: 1, name: 'Images to PDF' })).toBeVisible();
    await page.locator('input[type="file"]').setInputFiles({
      name: 'page1.png',
      mimeType: 'image/png',
      buffer: TINY_GREEN_PNG,
    });
    await page.locator('main').getByRole('button', { name: 'Create PDF from Images' }).click();
    await expect(page.getByText('ogun-fromImages.pdf')).toBeVisible({ timeout: 15_000 });
    await expectCliCommand(page, /\$ ogun pdf from-images/);

    // 3. Remaining 6 separated PDF routes render their dedicated UIs
    for (const [path, heading] of [
      ['/pdf-merge', 'PDF Merge'],
      ['/pdf-split', 'PDF Split & Extract Pages'],
      ['/pdf-compress', 'PDF Compress'],
      ['/pdf-stamp', 'PDF Watermark & Page Numbers'],
      ['/pdf-images', 'PDF Image Extractor'],
      ['/pdf-unlock', 'PDF Unlocker'],
    ] as const) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    }
  });

  test('archive-extract & archive-create run as independent tools', async ({ page }) => {
    // Inspect & Extract
    await page.goto('/unzip');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Archive Inspector & Extractor' }),
    ).toBeVisible();
    await page.locator('input[type="file"]').setInputFiles({
      name: 'bundle.zip',
      mimeType: 'application/zip',
      buffer: createMinimalZip('notes/readme.txt', 'Ogun archive test payload\n'),
    });
    await expect(page.getByText('notes/readme.txt')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: 'Extract', exact: true }).first()).toBeVisible();

    // Create Archive
    await page.goto('/zip');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Archive Creator (ZIP / TAR / TAR.GZ)' }),
    ).toBeVisible();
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

  test('all 4 separated Video & Audio tools render dedicated controls and CLI templates', async ({
    page,
  }) => {
    // 1. Video Format Converter
    await page.goto('/video');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Video Format Converter' }),
    ).toBeVisible();
    await expect(page.locator('main').getByRole('button', { name: 'Convert to MP4' })).toBeDisabled();

    // 2. Video Crop & Social Resizer
    await page.goto('/video-crop');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Video Crop & Social Resizer' }),
    ).toBeVisible();
    await expect(page.getByRole('radio', { name: '9:16', exact: true })).toBeVisible();
    await expectCliCommand(page, /\$ ogun video resize clip\.mp4 --aspect 9:16/);

    // 3. Video Trimmer & Size Compressor
    await page.goto('/video-trim');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Video Trimmer & Size Compressor' }),
    ).toBeVisible();
    await expectCliCommand(page, /\$ ogun video trim clip\.mp4 --start 0/);

    // 4. Audio Extractor & Converter
    await page.goto('/audio');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Audio Extractor & Converter' }),
    ).toBeVisible();
    await page.getByRole('radio', { name: 'WAV', exact: true }).click();
    await expect(page.locator('main').getByRole('button', { name: 'Extract WAV' })).toBeDisabled();
    await expectCliCommand(page, /\$ ogun audio extract clip\.mp4 --format wav/);

    // Loading a clip enables the action button
    await page.locator('input[type="file"]').setInputFiles({
      name: 'clip.mp4',
      mimeType: 'video/mp4',
      buffer: Buffer.from('00000018667479706d703432', 'hex'),
    });
    await expect(page.locator('main').getByRole('button', { name: 'Extract WAV' })).toBeEnabled();
  });

  test('ai-ocr: selects language packs, loads self-hosted worker/core under CSP, and recognizes text', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const tesseractScriptUrls: string[] = [];
    page.on('request', (req) => {
      const url = req.url();
      if (url.includes('worker.min.js') || url.includes('tesseract-core')) {
        tesseractScriptUrls.push(url);
      }
    });

    await page.goto('/ocr');
    await expect(page.getByRole('heading', { level: 1, name: /Local OCR/i })).toBeVisible();

    const extractBtn = page.locator('main').getByRole('button', { name: 'Extract Text (OCR)' });
    await expect(extractBtn).toBeDisabled();

    await page.getByRole('radio', { name: 'French', exact: true }).click();
    await expectCliCommand(page, /\$ ogun ocr page\.png --lang fra/);
    await page.getByRole('radio', { name: 'English', exact: true }).click();

    // Render a crisp high-contrast PNG with "OGUN 2026" inside the browser canvas
    const pngBase64 = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 480;
      canvas.height = 160;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#000000';
      ctx.font = 'bold 72px sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText('OGUN 2026', 44, 84);
      return canvas.toDataURL('image/png').split(',')[1];
    });

    await page.locator('input[type="file"]').setInputFiles({
      name: 'receipt.png',
      mimeType: 'image/png',
      buffer: Buffer.from(pngBase64, 'base64'),
    });
    await expect(extractBtn).toBeEnabled();
    await expect(page.getByText('receipt.png')).toBeVisible();

    const previewImg = page.getByAltText('Uploaded image preview: receipt.png');
    await expect(previewImg).toBeVisible();
    const box = await previewImg.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThan(20);
    expect(box!.height).toBeLessThanOrEqual(165);

    await extractBtn.click();

    const output = page.locator('main textarea[readonly]').first();
    await expect(output).toHaveValue(/OGUN/i, { timeout: 30_000 });
    await expect(output).toHaveValue(/2026/);
    await expect(page.getByText(/%$/)).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(pageErrors).toEqual([]);

    // Confirm Tesseract worker and WASM core were loaded from same origin (never external CDN)
    expect(tesseractScriptUrls.length).toBeGreaterThanOrEqual(2);
    for (const url of tesseractScriptUrls) {
      expect(url).toMatch(/^http:\/\/127\.0\.0\.1:4173\/tesseract\//);
    }
  });

  test('ai-bg-remove: runs local Rust WASM chroma-key background removal on green PNG', async ({
    page,
  }) => {
    await page.goto('/bg-remove');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Background & Chroma Key Remover' }),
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
