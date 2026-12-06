import { expect, test } from '@playwright/test';
import { expectCliCommand, TINY_GREEN_PNG } from './helpers';

test.describe('GIF & Image Studio Tools', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  test('gif-inspector: decodes sample GIF, inspects metadata/palette, and steps frames', async ({
    page,
  }) => {
    await page.goto('/tools/gif-inspector');
    await expect(
      page.getByRole('heading', { level: 1, name: 'GIF Player & Inspector' }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Load Sample Animated GIF' }).click();

    await expect(page.getByText('32 × 32')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('900 ms')).toBeVisible();
    await expect(page.getByText('#EA580C')).toBeVisible();
    await expect(page.getByText('#059669')).toBeVisible();

    // Pause playback and step frame cleanly
    const pauseBtn = page.getByRole('button', { name: 'Pause animation' });
    if (await pauseBtn.isVisible()) {
      await pauseBtn.click();
    }
    const beforeFrame = await page.getByText(/Frame \d\/3/).textContent();
    await page.getByRole('button', { name: 'Next frame' }).click();
    await expect(page.getByText(/Frame \d\/3/)).not.toHaveText(beforeFrame ?? '');

    await expectCliCommand(page, /\$ ogun gif info sample-ogun\.gif --json/);
  });

  test('gif-reverse-speed: reverses sample GIF and applies 2x speed multiplier', async ({
    page,
  }) => {
    await page.goto('/tools/gif-reverse-speed');
    await expect(
      page.getByRole('heading', { level: 1, name: 'GIF Reverse & Speed Controller' }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Load Sample Animated GIF' }).click();
    await page.locator('main').getByRole('button', { name: 'Reverse GIF' }).click();

    await expect(page.getByText('900 ms')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: 'Before', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'After', exact: true })).toBeVisible();

    // Speed 2x -> 450 ms
    await page.getByRole('radio', { name: 'Speed', exact: true }).click();
    await page.locator('main').getByRole('button', { name: 'Apply Speed' }).click();
    await expect(page.getByText('450 ms')).toBeVisible({ timeout: 15_000 });

    await expectCliCommand(page, /\$ ogun gif speed sample-ogun\.gif --factor 2/);
  });

  test('gif-studio: creates gradient GIF and builds sprite sheet from sample GIF', async ({
    page,
  }) => {
    await page.goto('/tools/gif-studio');
    await expect(
      page.getByRole('heading', { level: 1, name: /GIF Studio/i }),
    ).toBeVisible();

    // Create utility gradient GIF
    await page.getByRole('radio', { name: 'Create', exact: true }).click();
    await page.locator('main').getByRole('button', { name: 'Generate GIF' }).click();
    await expect(page.getByText('8', { exact: true }).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('main').getByRole('button', { name: 'Save', exact: true })).toBeVisible();

    // Switch to Sprite mode, load sample GIF, and build PNG sprite sheet
    await page.getByRole('radio', { name: 'Sprite', exact: true }).click();
    await page.getByRole('button', { name: 'Load Sample Animated GIF' }).click();
    await page.locator('main').getByRole('button', { name: 'Process GIF' }).click();
    await expect(page.getByText('PNG', { exact: true }).first()).toBeVisible({ timeout: 15_000 });

    await expectCliCommand(page, /\$ ogun gif spritesheet input\.gif/);
  });

  test('img-studio: converts PNG to WebP, generates favicon pack, and converts HEX/OKLCH colors', async ({
    page,
  }) => {
    await page.goto('/tools/img-studio');
    await expect(
      page.getByRole('heading', { level: 1, name: /Image Studio/i }),
    ).toBeVisible();

    // Color/Palette converter works without uploading a file
    await page.getByRole('radio', { name: 'Color/Palette', exact: true }).click();
    await expect(page.getByText('rgb(234, 88, 12)')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/oklch\(/i)).toBeVisible();

    // Upload synthetic PNG and convert to WebP
    await page.getByRole('radio', { name: 'Convert/Edit', exact: true }).click();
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

    // Favicons tab generates ZIP pack
    await page.getByRole('radio', { name: 'Favicons', exact: true }).click();
    await page.locator('main').getByRole('button', { name: 'Generate Favicon ZIP Pack' }).click();
    await expect(page.getByText('ZIP', { exact: true }).first()).toBeVisible({ timeout: 15_000 });

    await expectCliCommand(page, /\$ ogun img favicon-pack logo\.png -o favicons\.zip/);
  });
});
