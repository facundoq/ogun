import { expect, test } from '@playwright/test';
import { createSampleAnimatedGif } from '../src/tools/gif-inspector/sampleGif';
import { expectCliCommand, TINY_GREEN_PNG } from './helpers';

test.describe('GIF, Image & Design Tools', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  test('gif-inspector: decodes sample GIF, inspects metadata/palette, and steps frames', async ({
    page,
  }) => {
    await page.goto('/gif-info');
    await expect(
      page.getByRole('heading', { level: 1, name: 'GIF Player & Inspector' }),
    ).toBeVisible();

    await expect(page.getByRole('button', { name: /Load Sample/i })).toHaveCount(0);
    await page.locator('input[type="file"]').setInputFiles({
      name: 'sample-ogun.gif',
      mimeType: 'image/gif',
      buffer: Buffer.from(createSampleAnimatedGif()),
    });

    await expect(page.getByText('32 × 32')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('900 ms')).toBeVisible();
    await expect(page.getByText('#EA580C')).toBeVisible();
    await expect(page.getByText('#059669')).toBeVisible();

    const pauseBtn = page.getByRole('button', { name: 'Pause animation' });
    if (await pauseBtn.isVisible()) {
      await pauseBtn.click();
    }
    const beforeFrame = await page.getByText(/Frame \d\/3/).textContent();
    await page.getByRole('button', { name: 'Next frame' }).click();
    await expect(page.getByText(/Frame \d\/3/)).not.toHaveText(beforeFrame ?? '');

    await expectCliCommand(page, /\$ ogun gif info sample-ogun\.gif --json/);
  });

  test('gif-reverse & gif-speed run as independent tools', async ({ page }) => {
    // Reverse (no irrelevant checker/light/dark or before/after controls)
    await page.goto('/gif-reverse');
    await expect(page.getByRole('heading', { level: 1, name: 'GIF Reverser' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Load Sample/i })).toHaveCount(0);
    await page.locator('input[type="file"]').setInputFiles({
      name: 'sample-ogun.gif',
      mimeType: 'image/gif',
      buffer: Buffer.from(createSampleAnimatedGif()),
    });
    await page.locator('main').getByRole('button', { name: 'Reverse GIF' }).click();
    await expect(page.getByText('900 ms')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: 'Before', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'After', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'checker', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'dark', exact: true })).toHaveCount(0);
    await expectCliCommand(page, /\$ ogun gif reverse sample-ogun\.gif/);

    // Speed 2x -> 450 ms (auto-runs without a button, no "Load Sample Animated GIF" button)
    await page.goto('/gif-speed');
    await expect(
      page.getByRole('heading', { level: 1, name: 'GIF Speed' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Load Sample Animated GIF' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Apply Speed' })).toHaveCount(0);
    await page.locator('input[type="file"]').setInputFiles({
      name: 'sample-ogun.gif',
      mimeType: 'image/gif',
      buffer: Buffer.from(createSampleAnimatedGif()),
    });
    await expect(page.getByText('450 ms')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('main').getByRole('button', { name: 'Save', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Before', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'After', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'checker', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'dark', exact: true })).toHaveCount(0);
    // Switching timing mode auto-updates duration without clicking any Apply button
    await page.getByRole('radio', { name: 'Target FPS', exact: true }).click();
    await expect(page.getByText('210 ms')).toBeVisible({ timeout: 15_000 });
    await expectCliCommand(page, /\$ ogun gif speed sample-ogun\.gif --fps 15/);
  });

  test('all 5 separated GIF Studio tools work independently', async ({ page }) => {
    // 1. Utility GIF Creator
    await page.goto('/gif-create');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Utility GIF Creator' }),
    ).toBeVisible();
    await page.locator('main').getByRole('button', { name: 'Generate GIF' }).click();
    await expect(page.getByText('8', { exact: true }).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('main').getByRole('button', { name: 'Save', exact: true })).toBeVisible();

    // 2. GIF to Sprite Sheet
    await page.goto('/spritesheet');
    await expect(
      page.getByRole('heading', { level: 1, name: 'GIF to Sprite Sheet' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /Load Sample/i })).toHaveCount(0);
    await page.locator('input[type="file"]').setInputFiles({
      name: 'sample-ogun.gif',
      mimeType: 'image/gif',
      buffer: Buffer.from(createSampleAnimatedGif()),
    });
    await page.locator('main').getByRole('button', { name: 'Build Sprite Sheet' }).click();
    await expect(page.getByText('PNG', { exact: true }).first()).toBeVisible({ timeout: 15_000 });
    await expectCliCommand(page, /\$ ogun gif spritesheet input\.gif/);

    // 3. GIF Editor, Masks & FX
    await page.goto('/gif');
    await expect(
      page.getByRole('heading', { level: 1, name: 'GIF Editor, Masks & FX' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /Load Sample/i })).toHaveCount(0);
    await page.locator('input[type="file"]').setInputFiles({
      name: 'sample-ogun.gif',
      mimeType: 'image/gif',
      buffer: Buffer.from(createSampleAnimatedGif()),
    });
    await page.locator('main').getByRole('button', { name: 'Apply GIF Edits' }).click();
    await expect(page.locator('main').getByRole('button', { name: 'Save', exact: true })).toBeVisible({
      timeout: 15_000,
    });

    // 4. GIF Palette Optimizer & Quantizer
    await page.goto('/gif-optimize');
    await expect(
      page.getByRole('heading', { level: 1, name: 'GIF Palette Optimizer & Quantizer' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /Load Sample/i })).toHaveCount(0);
    await page.locator('input[type="file"]').setInputFiles({
      name: 'sample-ogun.gif',
      mimeType: 'image/gif',
      buffer: Buffer.from(createSampleAnimatedGif()),
    });
    await page.locator('main').getByRole('button', { name: 'Optimize Palette' }).click();
    await expect(page.locator('main').getByRole('button', { name: 'Save', exact: true })).toBeVisible({
      timeout: 15_000,
    });

    // 5. GIF Frame Splitter & Boomerang
    await page.goto('/gif-frames');
    await expect(
      page.getByRole('heading', { level: 1, name: 'GIF Frame Splitter & Boomerang' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /Load Sample/i })).toHaveCount(0);
    await page.locator('input[type="file"]').setInputFiles({
      name: 'sample-ogun.gif',
      mimeType: 'image/gif',
      buffer: Buffer.from(createSampleAnimatedGif()),
    });
    await page.locator('main').getByRole('button', { name: 'Process Frames' }).click();
    await expect(page.locator('main').getByRole('button', { name: 'Save', exact: true })).toBeVisible({
      timeout: 15_000,
    });
  });

  test('img-convert, img-exif, design-color, design-palette & design-favicon run as independent tools', async ({
    page,
  }) => {
    // 1. Color & OKLCH Converter (no image palette dropzone; inline picker)
    await page.goto('/color');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Color & OKLCH Converter' }),
    ).toBeVisible();
    await expect(page.locator('main .react-colorful')).toHaveCount(1);
    await expect(page.locator('input[type="file"]')).toHaveCount(0);
    await expect(page.getByText('rgb(234, 88, 12)')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/oklch\(/i)).toBeVisible();

    // 1b. Image Palette Extractor (independent tool at /palette)
    await page.goto('/palette');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Image Palette Extractor' }),
    ).toBeVisible();
    await page.locator('input[type="file"]').setInputFiles({
      name: 'swatch.png',
      mimeType: 'image/png',
      buffer: TINY_GREEN_PNG,
    });
    await expect(page.getByAltText('Uploaded image preview: swatch.png')).toBeVisible();
    await expect(page.getByText('#00FF00')).toBeVisible({ timeout: 15_000 });

    // 2. Image Convert & Compress (format-only, no matte buttons, click-to-toggle Before/After)
    await page.goto('/image');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Image Convert & Compress' }),
    ).toBeVisible();
    await page.locator('input[type="file"]').setInputFiles({
      name: 'pixel.png',
      mimeType: 'image/png',
      buffer: TINY_GREEN_PNG,
    });
    await expect(page.getByAltText('Uploaded image preview: pixel.png')).toBeVisible();
    await expect(page.locator('main').getByRole('button', { name: 'Save', exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText('4×4', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'checker', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'light', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'dark', exact: true })).toHaveCount(0);
    // Clicking the preview image activates Before/After toggle
    await page.getByRole('button', { name: /Showing after/i }).click();
    await expect(page.getByRole('button', { name: 'Before', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.getByRole('button', { name: /Showing before/i }).click();
    await expect(page.getByRole('button', { name: 'After', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // 2b. /image-compress alias resolves to unified Image Convert & Compress tool
    await page.goto('/image-compress');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Image Convert & Compress' }),
    ).toBeVisible();
    await page.locator('input[type="file"]').setInputFiles({
      name: 'photo.png',
      mimeType: 'image/png',
      buffer: TINY_GREEN_PNG,
    });
    await expect(page.locator('main').getByRole('button', { name: 'Save', exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole('button', { name: 'checker', exact: true })).toHaveCount(0);

    // 2c. Image Editor (independent tool at /image-edit)
    await page.goto('/image-edit');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Image Editor' }),
    ).toBeVisible();
    await page.locator('input[type="file"]').setInputFiles({
      name: 'editme.png',
      mimeType: 'image/png',
      buffer: TINY_GREEN_PNG,
    });
    await expect(page.locator('main').getByRole('button', { name: 'Save', exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole('radio', { name: '90°', exact: true }).click();
    await expectCliCommand(page, /\$ ogun img convert photo\.png --rotate 90 -o edited\.png/);

    // 3. EXIF Metadata Inspector & Stripper (auto-inspects & strips on upload + shows preview)
    await page.goto('/exif');
    await expect(
      page.getByRole('heading', { level: 1, name: 'EXIF Metadata Inspector & Stripper' }),
    ).toBeVisible();
    await page.locator('input[type="file"]').setInputFiles({
      name: 'photo.png',
      mimeType: 'image/png',
      buffer: TINY_GREEN_PNG,
    });
    await expect(page.getByAltText('Uploaded image preview: photo.png')).toBeVisible();
    await expect(page.getByText(/metadata chunks detected/i)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('photo_clean.png')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Before', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'checker', exact: true })).toHaveCount(0);
    await expect(page.locator('main').getByRole('button', { name: 'Save', exact: true })).toBeVisible({
      timeout: 15_000,
    });

    // 4. Favicon & App Icon Pack Generator
    await page.goto('/favicon');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Favicon & App Icon Pack Generator' }),
    ).toBeVisible();
    await page.locator('input[type="file"]').setInputFiles({
      name: 'logo.png',
      mimeType: 'image/png',
      buffer: TINY_GREEN_PNG,
    });
    await page.locator('main').getByRole('button', { name: 'Generate Favicon ZIP Pack' }).click();
    await expect(page.getByText('ZIP', { exact: true }).first()).toBeVisible({ timeout: 15_000 });
    await expectCliCommand(page, /\$ ogun img favicon-pack logo\.png -o favicons\.zip/);
  });

  test('all image tools display a loaded preview immediately after upload', async ({ page }) => {
    const routes = [
      '/image',
      '/image-compress',
      '/image-edit',
      '/exif',
      '/obfuscate',
      '/ocr',
      '/bg-remove',
      '/palette',
      '/favicon',
      '/scan',
      '/img-to-pdf',
    ];
    for (const path of routes) {
      await page.goto(path);
      await page.locator('input[type="file"]').setInputFiles({
        name: 'sample.png',
        mimeType: 'image/png',
        buffer: TINY_GREEN_PNG,
      });
      const img = page.getByAltText('Uploaded image preview: sample.png');
      await expect(img, `${path} should show uploaded image preview`).toBeVisible({
        timeout: 10_000,
      });
      await expect
        .poll(() => img.evaluate((el) => (el as HTMLImageElement).naturalWidth))
        .toBeGreaterThan(0);
    }
  });

  test('img-obfuscate: drags redaction regions, applies custom diagonal security watermark, and exports PNG', async ({
    page,
  }) => {
    await page.goto('/obfuscate');
    await expect(
      page.getByRole('heading', { level: 1, name: 'ID & Image Obfuscator' }),
    ).toBeVisible();
    await expect(page.getByRole('img', { name: 'Interactive ID obfuscation canvas' })).toHaveCount(0);

    await page.locator('input[type="file"]').setInputFiles({
      name: 'passport-scan.png',
      mimeType: 'image/png',
      buffer: TINY_GREEN_PNG,
    });

    const canvas = page.getByRole('img', { name: 'Interactive ID obfuscation canvas' });
    await expect(canvas).toBeVisible({ timeout: 10_000 });
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();

    // Drag a blur region across the canvas
    await page.mouse.move(box!.x + box!.width * 0.1, box!.y + box!.height * 0.1);
    await page.mouse.down();
    await page.mouse.move(box!.x + box!.width * 0.7, box!.y + box!.height * 0.7);
    await page.mouse.up();

    await expect(page.getByText('Redacted Areas (1)')).toBeVisible();

    // Apply custom watermark text and export PNG
    await page.getByRole('textbox', { name: 'Custom watermark text' }).fill('FOR BANK KYC ONLY');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Save PNG', exact: true }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('passport-scan_obfuscated.png');
  });
});
