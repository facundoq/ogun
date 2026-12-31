import { expect, test } from '@playwright/test';
import { createSampleAnimatedGif } from '../src/tools/gif-inspector/sampleGif';

test.describe('Phase 0 Vertical Slice — Desktop, Mobile, Theme & Offline PWA', () => {
  test('desktop: crypto hash WASM, crypto ID/password, GIF inspector & GIF reverse/speed', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');

    await expect(page.getByText('Ogun Tools: 100% local and private')).toBeVisible();

    // Open header Config button -> expandable configuration panel between header and main
    const configBtn = page.getByRole('banner').getByRole('button', { name: /Configuration/i });
    await configBtn.click();
    const configPanel = page.getByRole('region', { name: 'Configuration' });
    await expect(configPanel).toBeVisible();
    await expect(configPanel.getByRole('link', { name: /Tool Plugins & Models/i })).toBeVisible();
    await configPanel.getByRole('button', { name: /What does Powered by Rust WebAssembly mean/i }).click();
    await expect(configPanel.getByRole('note')).toContainText(/Rust WebAssembly/i);

    // Test Light/Dark theme switch inside expandable config panel
    await configPanel.getByRole('button', { name: 'Dark', exact: true }).click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await configBtn.click();
    await expect(configPanel).toBeHidden();

    // Navigate to Hash tool and verify real Rust WASM SHA-256 of "abc"
    await page.getByRole('link', { name: /Hash & Checksum Generator/i }).click();
    await expect(page.getByRole('heading', { name: 'Hash & Checksum Generator' })).toBeVisible();

    const textarea = page.locator('textarea').first();
    await textarea.fill('abc');

    const expectedSha256 = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
    await expect(page.getByText(expectedSha256)).toBeVisible({ timeout: 15_000 });

    // Verify checksum match badge
    await page
      .getByPlaceholder(/Paste expected BLAKE3/i)
      .fill(expectedSha256);
    await expect(page.getByText(/Checksum matches SHA256/i)).toBeVisible();

    // Verify CLI command is visible directly at the end of the tool with an info button
    const cliRegion = page.getByRole('region', { name: 'CLI command' });
    await expect(cliRegion.getByText(/\$ ogun crypto hash/i)).toBeVisible();
    await expect(cliRegion.getByText(/standalone command-line app/i)).toHaveCount(0);
    await cliRegion.getByRole('button', { name: 'About ogun CLI' }).click();
    await expect(cliRegion.getByText(/standalone command-line app/i)).toBeVisible();

    // Verify Config toggle can hide and restore the CLI command note
    await configBtn.click();
    const cliToggle = configPanel.getByRole('switch', { name: /Show CLI command/i });
    await expect(cliToggle).toHaveAttribute('aria-checked', 'true');
    await cliToggle.click();
    await expect(cliToggle).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByRole('region', { name: 'CLI command' })).toHaveCount(0);
    await cliToggle.click();
    await expect(page.getByRole('region', { name: 'CLI command' })).toBeVisible();
    await configBtn.click();

    // Test separated UUID & Password tools
    await page.goto('/uuid');
    await expect(page.getByRole('heading', { name: /UUID, ULID & NanoID Generator/i })).toBeVisible();
    await page.goto('/password');
    await expect(
      page.getByRole('heading', { name: /Password, Passphrase & PIN Generator/i }),
    ).toBeVisible();
    await expect(page.getByText(/bits/i)).toBeVisible({ timeout: 10_000 });

    // Test GIF Inspector with sample animated GIF
    await page.goto('/gif-info');
    await page.locator('input[type="file"]').setInputFiles({
      name: 'sample-ogun.gif',
      mimeType: 'image/gif',
      buffer: Buffer.from(createSampleAnimatedGif()),
    });
    await expect(page.getByText('32 × 32')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('#EA580C')).toBeVisible();
    await expect(page.getByText(/Frame 1\/3|Frame 2\/3|Frame 3\/3/)).toBeVisible();

    // Test GIF Reverse
    await page.goto('/gif-reverse');
    await page.locator('input[type="file"]').setInputFiles({
      name: 'sample-ogun.gif',
      mimeType: 'image/gif',
      buffer: Buffer.from(createSampleAnimatedGif()),
    });
    await page.locator('main').getByRole('button', { name: /Reverse GIF/i }).click();
    await expect(page.getByText('900 ms')).toBeVisible({ timeout: 15_000 });

    // Test GIF Speed 2x -> 900ms becomes ~450ms (auto-runs on upload)
    await page.goto('/gif-speed');
    await page.locator('input[type="file"]').setInputFiles({
      name: 'sample-ogun.gif',
      mimeType: 'image/gif',
      buffer: Buffer.from(createSampleAnimatedGif()),
    });
    await expect(page.getByText('450 ms')).toBeVisible({ timeout: 15_000 });
  });

  test('mobile (390x844) layout + offline reload after caching', async ({ page, context }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/hash');

    // Wait for WASM crypto worker to load and compute hash (caches WASM in SW)
    const textarea = page.locator('textarea').first();
    await textarea.fill('abc');
    const expectedSha256 = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
    await expect(page.getByText(expectedSha256)).toBeVisible({ timeout: 15_000 });

    // Wait for service worker to be active and controlling the page
    await page.evaluate(async () => {
      if ('serviceWorker' in navigator) {
        await navigator.serviceWorker.ready;
      }
    });
    // Reload once online so SW controls the client and caches the WASM runtime fetch
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Hash & Checksum Generator' })).toBeVisible();
    await page.locator('textarea').first().fill('abc');
    await expect(page.getByText(expectedSha256)).toBeVisible({ timeout: 15_000 });

    // Check no horizontal overflow on 390px mobile viewport
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);

    // Go offline and reload
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Hash & Checksum Generator' })).toBeVisible({
      timeout: 15_000,
    });

    await page.locator('textarea').first().fill('abc');
    await expect(page.getByText(expectedSha256)).toBeVisible({ timeout: 15_000 });

    await context.setOffline(false);
  });

  test('shows only favorite tools (not recently used) on HomePage', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    // Visit two tools so both enter recent history (Hash favorited, PDF Merge not favorited)
    await page.goto('/hash');
    await expect(page.getByRole('heading', { level: 1, name: 'Hash & Checksum Generator' })).toBeVisible();
    // Favorite Hash from inside ToolShell
    await page.getByRole('button', { name: 'Add to favorites', exact: true }).click();
    await expect(
      page.getByRole('button', { name: 'Remove from favorites', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');

    await page.goto('/pdf-merge');
    await expect(page.getByRole('heading', { level: 1, name: 'PDF Merge' })).toBeVisible();

    // Return home: only favorited Hash should appear, not recently used PDF Merge
    await page.goto('/');
    const favorites = page.getByRole('region', { name: 'Favorite tools' });
    await expect(favorites).toBeVisible();
    await expect(favorites.getByText('Favorites')).toBeVisible();
    await expect(page.getByText('Recently Used')).toHaveCount(0);
    const initialChips = await favorites.getByRole('link').allTextContents();
    expect(initialChips).toEqual(['Hash & Checksum Generator']);

    // Favorite another tool from search results -> appears in Favorites
    const searchInput = page.getByRole('combobox', { name: /Search tools or enter path/i });
    await searchInput.fill('UUID');
    await searchInput.press('Escape');
    await page
      .getByRole('button', { name: 'Add UUID, ULID & NanoID Generator to favorites' })
      .click();
    await searchInput.fill('');
    const afterCardStar = await favorites.getByRole('link').allTextContents();
    expect(afterCardStar).toEqual([
      'Hash & Checksum Generator',
      'UUID, ULID & NanoID Generator',
    ]);
  });
});
