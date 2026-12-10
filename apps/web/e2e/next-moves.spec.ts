import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { createMinimalPdf, TINY_GREEN_PNG } from './helpers';

test.describe('Smart Drop Hub, Batch ZIP Processing, Next-Gen Codecs, AI BG & Share Target', () => {
  test('Home Page Drop/Paste Anything detects JWT & routes pre-loaded into /jwt', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');

    const dropHub = page.getByRole('region', { name: 'Drop or paste anything' });
    await expect(dropHub).toBeVisible();
    await expect(dropHub.getByRole('heading', { name: 'Drop or Paste Anything' })).toBeVisible();

    // Ensure Drop/Paste hub sits prominently above the Categories heading
    const hubBox = (await dropHub.boundingBox())!;
    const catBox = (
      await page.getByRole('heading', { name: /Category \(\d+ tools? available\)/i }).boundingBox()
    )!;
    expect(hubBox.y + hubBox.height).toBeLessThanOrEqual(catBox.y + 8);

    const sampleJwt =
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJzbWFydC1kZXRlY3QiLCJuYW1lIjoiR3JhY2UgSG9wcGVyIn0.demo_sig';
    await dropHub.getByRole('textbox').fill(sampleJwt);
    await expect(dropHub.getByText('Detected: JWT Token')).toBeVisible();

    await dropHub.getByRole('button', { name: /JWT Decoder & Inspector/i }).click();
    await expect(page).toHaveURL(/\/jwt$/);
    await expect(page.getByText('Grace Hopper')).toBeVisible({ timeout: 15_000 });
  });

  test('Home Page batch image drop hands off to Image Converter and downloads a valid ZIP', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');

    const dropHub = page.getByRole('region', { name: 'Drop or paste anything' });
    await dropHub.locator('input[type="file"]').setInputFiles([
      { name: 'alpha.png', mimeType: 'image/png', buffer: TINY_GREEN_PNG },
      { name: 'beta.png', mimeType: 'image/png', buffer: TINY_GREEN_PNG },
    ]);

    await expect(dropHub.getByText('Detected: 2 Images (Batch)')).toBeVisible();
    await dropHub.getByRole('button', { name: /Image Converter/i }).click();
    await expect(page).toHaveURL(/\/image$/);

    await expect(page.getByText('Batch Converted (2 Images)')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('alpha.webp')).toBeVisible();
    await expect(page.getByText('beta.webp')).toBeVisible();

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('main').getByRole('button', { name: 'Save', exact: true }).last().click(),
    ]);
    expect(download.suggestedFilename()).toBe('ogun-converted-webp.zip');
    const zipBytes = readFileSync((await download.path())!);
    // Valid ZIP local file header signature PK\x03\x04
    expect(Array.from(zipBytes.subarray(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);
  });

  test('Image Compressor supports Squoosh MozJPEG & AVIF codecs and multi-file batch ZIP', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/image-compress');

    await page.locator('input[type="file"]').setInputFiles([
      { name: 'one.png', mimeType: 'image/png', buffer: TINY_GREEN_PNG },
      { name: 'two.png', mimeType: 'image/png', buffer: TINY_GREEN_PNG },
    ]);
    await expect(page.getByText('Batch Compressed (2 Images)')).toBeVisible({ timeout: 15_000 });

    // Switch to Squoosh MozJPEG codec
    await page.getByRole('radio', { name: 'MozJPEG' }).click();
    await expect(page.getByText('one_compressed.jpg')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('two_compressed.jpg')).toBeVisible();

    // Switch to Squoosh AVIF codec
    await page.getByRole('radio', { name: 'AVIF' }).click();
    await expect(page.getByText('one_compressed.avif')).toBeVisible({ timeout: 25_000 });
  });

  test('EXIF Stripper and PDF Rotate run multi-file batch mode with ZIP export', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    // 1. Batch EXIF Stripper
    await page.goto('/exif');
    await page.locator('input[type="file"]').setInputFiles([
      { name: 'pic1.png', mimeType: 'image/png', buffer: TINY_GREEN_PNG },
      { name: 'pic2.png', mimeType: 'image/png', buffer: TINY_GREEN_PNG },
    ]);
    await expect(page.getByText('Batch EXIF Cleaned (2 Photos)')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('pic1_clean.png')).toBeVisible();
    await expect(page.getByText('pic2_clean.png')).toBeVisible();

    // 2. Batch PDF Rotate
    await page.goto('/pdf-rotate');
    await page.locator('input[type="file"]').setInputFiles([
      { name: 'doc1.pdf', mimeType: 'application/pdf', buffer: createMinimalPdf('Doc 1') },
      { name: 'doc2.pdf', mimeType: 'application/pdf', buffer: createMinimalPdf('Doc 2') },
    ]);
    await expect(page.getByText(/Batch Queue: 2 files/i)).toBeVisible();
    await page.locator('main').getByRole('button', { name: /Rotate PDF \(2 PDFs → ZIP\)/i }).click();
    await expect(page.getByText('Batch PDF Output Ready (2 PDFs)')).toBeVisible({ timeout: 15_000 });

    const [zipDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('main').getByRole('button', { name: 'Save', exact: true }).last().click(),
    ]);
    expect(zipDownload.suggestedFilename()).toBe('ogun-pdf-rotate-batch.zip');
  });

  test('AI Background Remover exposes Neural ONNX mode alongside Chroma Key', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/bg-remove');

    await expect(page.getByRole('radio', { name: 'Chroma Key (Instant)' })).toBeChecked();
    await page.getByRole('radio', { name: 'AI Neural (Any Photo)' }).click();
    await expect(page.getByRole('radio', { name: 'Fast (Quantized)' })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'High Quality (FP16)' })).toBeVisible();
    await expect(
      page.locator('main').getByRole('button', { name: 'Remove Background (AI)' }),
    ).toBeVisible();
  });

  test('PWA /share-target route and Android native share event feed Smart Drop Hub', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });

    // 1. PWA Web Share Target GET handoff
    await page.goto('/share-target?text=10.0.0.1%2F24');
    await expect(page).toHaveURL(/\/$/);
    const dropHub = page.getByRole('region', { name: 'Drop or paste anything' });
    await expect(dropHub.getByText('Shared into ogun')).toBeVisible();
    await expect(dropHub.getByText('Detected: CIDR Subnet')).toBeVisible();

    // Ensure zero horizontal overflow on 390px mobile viewport
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(2);

    // Clicking the suggestion pre-fills /subnet
    await dropHub.getByRole('button', { name: /CIDR & Subnet Calculator/i }).click();
    await expect(page).toHaveURL(/\/subnet$/);
    await expect(page.getByLabel('CIDR or IP subnet')).toHaveValue('10.0.0.1/24');

    // 2. Android native share CustomEvent bridge
    const pngBase64 = TINY_GREEN_PNG.toString('base64');
    await page.evaluate((b64) => {
      window.dispatchEvent(
        new CustomEvent('ogun:android-share', {
          detail: { files: [{ name: 'shared-photo.png', mimeType: 'image/png', base64: b64 }] },
        }),
      );
    }, pngBase64);

    await expect(page).toHaveURL(/\/$/);
    const homeHub = page.getByRole('region', { name: 'Drop or paste anything' });
    await expect(homeHub.getByText('Shared into ogun')).toBeVisible();
    await expect(homeHub.getByText('Detected: Raster Image')).toBeVisible();
    await expect(homeHub.getByText('shared-photo.png', { exact: true })).toBeVisible();
  });

  test('Smart Drop Hub restores input on back navigation, unpacks uniform image ZIPs for batch tools, and Image Converter supports quality & resize', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    // 1. Persistence across navigation back to Home
    await page.goto('/');
    const dropHub = page.getByRole('region', { name: 'Drop or paste anything' });
    const jwt = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiI0MiJ9.signature123';
    await dropHub.getByRole('textbox').fill(jwt);
    await expect(dropHub.getByText('Detected: JWT Token')).toBeVisible();
    await dropHub.getByRole('button', { name: /JWT Decoder & Inspector/i }).click();
    await expect(page).toHaveURL(/\/jwt$/);

    // Navigate back to Home -> JWT input is still restored so user can choose another tool!
    await page.getByRole('link', { name: /Back to all tools/i }).click();
    await expect(page).toHaveURL(/\/$/);
    const restoredHub = page.getByRole('region', { name: 'Drop or paste anything' });
    await expect(restoredHub.getByRole('textbox')).toHaveValue(jwt);
    await expect(restoredHub.getByText('Detected: JWT Token')).toBeVisible();

    // Clear removes the persisted snapshot
    await restoredHub.getByRole('button', { name: /Clear smart detection input/i }).click();
    await expect(restoredHub.getByRole('textbox')).toHaveValue('');

    // 2. Image Converter quality + PNG compression + Scale Factor & Resolution resize
    await page.goto('/image');
    await page.locator('input[type="file"]').setInputFiles({
      name: 'tile.png',
      mimeType: 'image/png',
      buffer: TINY_GREEN_PNG,
    });
    await expect(page.getByText('4×4', { exact: true })).toBeVisible({ timeout: 15_000 });

    // Codec settings: JPEG Quality & PNG OxiPNG Compression Level
    await page.getByRole('radio', { name: 'JPG', exact: true }).click();
    await expect(page.getByText('JPEG Quality')).toBeVisible();
    await page.getByRole('radio', { name: 'PNG', exact: true }).click();
    await expect(page.getByText('PNG Compression Level (OxiPNG)')).toBeVisible();

    // Scale Factor 2x -> 8x8
    await page.getByRole('radio', { name: 'Scale Factor', exact: true }).click();
    await page.getByRole('button', { name: '2×', exact: true }).click();
    await expect(page.getByText('8×8')).toBeVisible({ timeout: 15_000 });

    // Exact Resolution -> 64x64
    await page.getByRole('radio', { name: 'Resolution', exact: true }).click();
    await page.getByLabel('Width (px)').fill('64');
    await expect(page.getByText('64×64')).toBeVisible({ timeout: 15_000 });

    // 3. Uniform image ZIP (< 100 MB) in Smart Drop Hub -> direct batch Image Converter handoff
    // Build a real ZIP containing 2 PNGs via /zip first
    await page.goto('/zip');
    await page.locator('input[type="file"]').setInputFiles([
      { name: 'one.png', mimeType: 'image/png', buffer: TINY_GREEN_PNG },
      { name: 'two.png', mimeType: 'image/png', buffer: TINY_GREEN_PNG },
    ]);
    await page.locator('main').getByRole('button', { name: /Build \.zip Archive/i }).click();
    const [zipDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('main').getByRole('button', { name: 'Save', exact: true }).click(),
    ]);
    const zipPath = await zipDownload.path();
    expect(zipPath).not.toBeNull();

    await page.goto('/');
    const zipHub = page.getByRole('region', { name: 'Drop or paste anything' });
    await zipHub.locator('input[type="file"]').setInputFiles(zipPath!);
    await expect(zipHub.getByText('Detected: ZIP of 2 Images (Batch)')).toBeVisible({
      timeout: 15_000,
    });
    await zipHub.getByRole('button', { name: /Image Converter/i }).click();
    await expect(page).toHaveURL(/\/image$/);
    await expect(page.getByText('Batch Converted (2 Images)')).toBeVisible({ timeout: 15_000 });
  });
});
