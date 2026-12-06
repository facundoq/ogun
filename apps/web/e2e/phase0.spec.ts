import { expect, test } from '@playwright/test';

test.describe('Phase 0 Vertical Slice — Desktop, Mobile, Theme & Offline PWA', () => {
  test('desktop: crypto hash WASM, crypto ID/password, GIF inspector & GIF reverse/speed', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');

    await expect(page.getByText('Your Precision Offline Multitool')).toBeVisible();

    // Test Light/Dark theme toggle
    const themeBtn = page.getByRole('button', { name: /Switch theme/i });
    await themeBtn.click();
    await themeBtn.click();
    await expect(page.locator('html')).toHaveClass(/dark/);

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

    // Verify CLI command drawer
    await page.getByRole('button', { name: /^CLI$/i }).click();
    await expect(page.getByText(/\$ ogun crypto hash/i)).toBeVisible();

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
    await page.getByRole('button', { name: /Load Sample Animated GIF/i }).click();
    await expect(page.getByText('32 × 32')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('#EA580C')).toBeVisible();
    await expect(page.getByText(/Frame 1\/3|Frame 2\/3|Frame 3\/3/)).toBeVisible();

    // Test GIF Reverse
    await page.goto('/gif-reverse');
    await page.getByRole('button', { name: /Load Sample Animated GIF/i }).click();
    await page.locator('main').getByRole('button', { name: /Reverse GIF/i }).click();
    await expect(page.getByText('900 ms')).toBeVisible({ timeout: 15_000 });

    // Test GIF Speed 2x -> 900ms becomes ~450ms
    await page.goto('/gif-speed');
    await page.getByRole('button', { name: /Load Sample Animated GIF/i }).click();
    await page.locator('main').getByRole('button', { name: /Apply Speed/i }).click();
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
});
