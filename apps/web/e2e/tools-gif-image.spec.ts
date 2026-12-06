import { expect, test } from '@playwright/test';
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

    await page.getByRole('button', { name: 'Load Sample Animated GIF' }).click();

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
    // Reverse
    await page.goto('/gif-reverse');
    await expect(page.getByRole('heading', { level: 1, name: 'GIF Reverser' })).toBeVisible();
    await page.getByRole('button', { name: 'Load Sample Animated GIF' }).click();
    await page.locator('main').getByRole('button', { name: 'Reverse GIF' }).click();
    await expect(page.getByText('900 ms')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: 'Before', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'After', exact: true })).toBeVisible();
    await expectCliCommand(page, /\$ ogun gif reverse sample-ogun\.gif/);

    // Speed 2x -> 450 ms
    await page.goto('/gif-speed');
    await expect(
      page.getByRole('heading', { level: 1, name: 'GIF Speed & FPS Controller' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Load Sample Animated GIF' }).click();
    await page.locator('main').getByRole('button', { name: 'Apply Speed' }).click();
    await expect(page.getByText('450 ms')).toBeVisible({ timeout: 15_000 });
    await expectCliCommand(page, /\$ ogun gif speed sample-ogun\.gif --factor 2/);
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
    await page.getByRole('button', { name: 'Load Sample Animated GIF' }).click();
    await page.locator('main').getByRole('button', { name: 'Build Sprite Sheet' }).click();
    await expect(page.getByText('PNG', { exact: true }).first()).toBeVisible({ timeout: 15_000 });
    await expectCliCommand(page, /\$ ogun gif spritesheet input\.gif/);

    // 3. GIF Editor, Masks & FX
    await page.goto('/gif');
    await expect(
      page.getByRole('heading', { level: 1, name: 'GIF Editor, Masks & FX' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Load Sample Animated GIF' }).click();
    await page.locator('main').getByRole('button', { name: 'Apply GIF Edits' }).click();
    await expect(page.locator('main').getByRole('button', { name: 'Save', exact: true })).toBeVisible({
      timeout: 15_000,
    });

    // 4. GIF Palette Optimizer & Quantizer
    await page.goto('/gif-optimize');
    await expect(
      page.getByRole('heading', { level: 1, name: 'GIF Palette Optimizer & Quantizer' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Load Sample Animated GIF' }).click();
    await page.locator('main').getByRole('button', { name: 'Optimize Palette' }).click();
    await expect(page.locator('main').getByRole('button', { name: 'Save', exact: true })).toBeVisible({
      timeout: 15_000,
    });

    // 5. GIF Frame Splitter & Boomerang
    await page.goto('/gif-frames');
    await expect(
      page.getByRole('heading', { level: 1, name: 'GIF Frame Splitter & Boomerang' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Load Sample Animated GIF' }).click();
    await page.locator('main').getByRole('button', { name: 'Process Frames' }).click();
    await expect(page.locator('main').getByRole('button', { name: 'Save', exact: true })).toBeVisible({
      timeout: 15_000,
    });
  });

  test('img-convert, img-exif, design-color & design-favicon run as independent tools', async ({
    page,
  }) => {
    // 1. Color & OKLCH Palette Converter
    await page.goto('/color');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Color & OKLCH Palette Converter' }),
    ).toBeVisible();
    await expect(page.getByText('rgb(234, 88, 12)')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/oklch\(/i)).toBeVisible();

    // 2. Image Converter, Compressor & Editor
    await page.goto('/image');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Image Converter, Compressor & Editor' }),
    ).toBeVisible();
    await page.locator('input[type="file"]').setInputFiles({
      name: 'pixel.png',
      mimeType: 'image/png',
      buffer: TINY_GREEN_PNG,
    });
    await page.locator('main').getByRole('button', { name: /Convert & Export WEBP/i }).click();
    await expect(page.locator('main').getByRole('button', { name: 'Save', exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText('4×4')).toBeVisible();

    // 3. EXIF Metadata Inspector & Stripper
    await page.goto('/exif');
    await expect(
      page.getByRole('heading', { level: 1, name: 'EXIF Metadata Inspector & Stripper' }),
    ).toBeVisible();
    await page.locator('input[type="file"]').setInputFiles({
      name: 'photo.png',
      mimeType: 'image/png',
      buffer: TINY_GREEN_PNG,
    });
    await expect(page.getByText(/metadata chunks detected/i)).toBeVisible({ timeout: 15_000 });
    await page.locator('main').getByRole('button', { name: 'Strip EXIF Losslessly' }).click();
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
});
