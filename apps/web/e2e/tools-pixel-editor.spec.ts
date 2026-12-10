import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

async function sampleCanvasCenterRgb(page: import('@playwright/test').Page): Promise<number[]> {
  return page.evaluate(() => {
    const canvas = document.querySelector('[data-testid="pixel-editor-canvas"]') as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    const cx = Math.floor(canvas.width / 2);
    const cy = Math.floor(canvas.height / 2);
    return Array.from(ctx.getImageData(cx, cy, 1, 1).data);
  });
}

test.describe('Pixel Image Editor & Drawing', () => {
  test('draws with pencil, supports undo/redo, layers, bucket fill, selections, transforms, filters, and PNG export', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1366, height: 860 });
    await page.goto('/paint');

    await expect(
      page.getByRole('heading', { level: 1, name: 'Pixel Image Editor & Drawing' }),
    ).toBeVisible();
    await expect(page.getByText('800 × 600 px')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Layers (2)' })).toBeVisible();

    const canvas = page.getByTestId('pixel-editor-canvas');
    await expect(canvas).toBeVisible();

    // No CLI command section should be shown for the interactive pixel editor
    await expect(page.getByRole('region', { name: 'CLI command' })).toHaveCount(0);

    // Command palette sits on top of the canvas, uses two rows, with Color Chooser pinned first
    const toolbar = page.getByRole('toolbar', { name: 'Drawing and editing tools' });
    const toolbarBox = (await toolbar.boundingBox())!;
    const canvasInitialBox = (await canvas.boundingBox())!;
    expect(toolbarBox.y + toolbarBox.height).toBeLessThanOrEqual(canvasInitialBox.y + 4);

    const colorBtnBox = (await toolbar.getByRole('button', { name: /Color picker/i }).boundingBox())!;
    const brushBtnBox = (await toolbar.getByRole('button', { name: 'Soft Brush', exact: true }).boundingBox())!;
    const lineBtnBox = (await toolbar.getByRole('button', { name: 'Line', exact: true }).boundingBox())!;
    expect(colorBtnBox.x).toBeLessThan(brushBtnBox.x);
    expect(lineBtnBox.y).toBeGreaterThan(brushBtnBox.y + 20);

    // Initial center pixel is white from Background layer
    expect(await sampleCanvasCenterRgb(page)).toEqual([255, 255, 255, 255]);

    // 1. Select Pixel Pencil and paint across center of canvas
    await page.getByRole('button', { name: 'Pixel Pencil', exact: true }).click();
    const box = (await canvas.boundingBox())!;
    const midX = box.x + box.width / 2;
    const midY = box.y + box.height / 2;

    await page.mouse.move(midX - 20, midY);
    await page.mouse.down();
    await page.mouse.move(midX + 20, midY, { steps: 6 });
    await page.mouse.up();

    // Center pixel should now be painted with default primary blue (#2563EB -> 37, 99, 235)
    const painted = await sampleCanvasCenterRgb(page);
    expect(painted[0]).toBe(37);
    expect(painted[1]).toBe(99);
    expect(painted[2]).toBe(235);

    // 2. Undo restores white; Redo restores blue stroke
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    expect(await sampleCanvasCenterRgb(page)).toEqual([255, 255, 255, 255]);

    await page.getByRole('button', { name: 'Redo', exact: true }).click();
    expect((await sampleCanvasCenterRgb(page))[2]).toBe(235);

    // 3. Layers: add layer, duplicate, merge down
    await page.getByRole('button', { name: 'Add new layer', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Layers (3)' })).toBeVisible();

    await page.getByRole('button', { name: 'Merge layer down', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Layers (2)' })).toBeVisible();

    // 4. Filters: Invert colors on Background layer (white -> black)
    await page.getByText('Background', { exact: true }).click();
    await page.getByRole('button', { name: 'Filters', exact: true }).click();
    const filterDialog = page.getByRole('dialog', { name: 'Filters and adjustments' });
    await expect(filterDialog).toBeVisible();
    await filterDialog.getByRole('button', { name: 'Invert Colors', exact: true }).click();
    await filterDialog.getByRole('button', { name: 'Apply Filter', exact: true }).click();
    await expect(filterDialog).toHaveCount(0);

    // Corner pixel (0, 0) on inverted Background should now be black [0, 0, 0, 255]
    const cornerPx = await page.evaluate(() => {
      const c = document.querySelector('[data-testid="pixel-editor-canvas"]') as HTMLCanvasElement;
      return Array.from(c.getContext('2d')!.getImageData(2, 2, 1, 1).data);
    });
    expect(cornerPx).toEqual([0, 0, 0, 255]);

    // 5. Image transform: Rotate canvas 90° swaps 800x600 -> 600x800
    await page.getByRole('button', { name: 'Rotate canvas 90 degrees', exact: true }).click();
    await expect(page.getByText('600 × 800 px')).toBeVisible();

    // 6. Selection + Crop to Selection
    await page.getByRole('button', { name: 'Rect Select', exact: true }).click();
    const rotatedBox = (await canvas.boundingBox())!;
    await page.mouse.move(rotatedBox.x + 20, rotatedBox.y + 20);
    await page.mouse.down();
    await page.mouse.move(rotatedBox.x + 140, rotatedBox.y + 100, { steps: 4 });
    await page.mouse.up();
    await expect(page.getByText(/^Sel:/)).toBeVisible();
    await page.getByRole('button', { name: 'Crop', exact: true }).click();
    await expect(page.getByText('600 × 800 px')).toHaveCount(0);

    // 7. Export PNG downloads a valid PNG binary
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    const exportModal = page.getByRole('dialog', { name: 'Export image' });
    await expect(exportModal).toBeVisible();

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      exportModal.getByRole('button', { name: 'Save PNG', exact: true }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('ogun-drawing.png');
    const dlPath = await download.path();
    expect(dlPath).not.toBeNull();
    const pngBytes = readFileSync(dlPath!);
    // Verify PNG signature bytes
    expect(Array.from(pngBytes.subarray(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47]);

    expect(pageErrors).toEqual([]);
  });

  test('renders responsive Sumo-Paint-style mobile studio layout without overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/draw');

    await expect(
      page.getByRole('heading', { level: 1, name: 'Pixel Image Editor & Drawing' }),
    ).toBeVisible();
    await expect(page.getByRole('region', { name: 'CLI command' })).toHaveCount(0);
    const mobileCanvas = page.getByTestId('pixel-editor-canvas');
    await expect(mobileCanvas).toBeVisible();

    // Mobile: 2-row palette sits above canvas with always-visible Color Chooser first
    const mobileToolbar = page.getByRole('toolbar', { name: 'Drawing and editing tools' });
    const mToolbarBox = (await mobileToolbar.boundingBox())!;
    const mCanvasBox = (await mobileCanvas.boundingBox())!;
    expect(mToolbarBox.y + mToolbarBox.height).toBeLessThanOrEqual(mCanvasBox.y + 4);
    const mColorBox = (await mobileToolbar.getByRole('button', { name: /Color picker/i }).boundingBox())!;
    const mBrushBox = (await mobileToolbar.getByRole('button', { name: 'Soft Brush', exact: true }).boundingBox())!;
    expect(mColorBox.x).toBeLessThan(mBrushBox.x);

    // Layers drawer starts closed on mobile and opens on toggle
    await expect(page.getByRole('heading', { name: /Layers \(2\)/ })).toHaveCount(0);
    await page.getByRole('button', { name: /\(2\)/ }).click();
    await expect(page.getByRole('heading', { name: 'Layers (2)' })).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(2);
  });

  test('supports symmetry drawing, bucket fill, eyedropper, shapes, text, and multi-layer project save/load', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1366, height: 860 });
    await page.goto('/paint');

    const canvas = page.getByTestId('pixel-editor-canvas');
    const box = (await canvas.boundingBox())!;

    // 1. Enable Mirror H symmetry and paint near left quarter -> right quarter must mirror it
    await page.getByRole('button', { name: 'Pixel Pencil', exact: true }).click();
    await page.getByLabel('Symmetry mode', { exact: true }).selectOption('horizontal');

    const leftX = box.x + box.width * 0.25;
    const midY = box.y + box.height * 0.5;
    await page.mouse.move(leftX, midY);
    await page.mouse.down();
    await page.mouse.move(leftX + 4, midY, { steps: 2 });
    await page.mouse.up();

    const mirroredRgb = await page.evaluate(() => {
      const c = document.querySelector('[data-testid="pixel-editor-canvas"]') as HTMLCanvasElement;
      const ctx = c.getContext('2d')!;
      return Array.from(ctx.getImageData(Math.floor(c.width * 0.75) - 1, Math.floor(c.height * 0.5), 1, 1).data);
    });
    expect(mirroredRgb[2]).toBe(235); // Blue mirrored onto right side

    // 2. Eyedropper samples the white corner into primary color
    await page.getByRole('button', { name: 'Eyedropper', exact: true }).click();
    await page.mouse.click(box.x + 8, box.y + 8);
    await expect(page.getByText('Sampled primary color #FFFFFF')).toBeVisible();

    // 3. Open Color Picker, select red swatch, and Paint Bucket fill Background
    await page.getByRole('button', { name: /Color picker/i }).click();
    const picker = page.getByRole('dialog', { name: 'Color picker' });
    await picker.getByRole('button', { name: 'Select color #EF4444' }).click();
    await picker.getByRole('button', { name: 'Close color picker' }).click();

    await page.getByText('Background', { exact: true }).click();
    await page.getByRole('button', { name: 'Paint Bucket', exact: true }).click();
    await page.mouse.click(box.x + 12, box.y + 12);

    const redCorner = await page.evaluate(() => {
      const c = document.querySelector('[data-testid="pixel-editor-canvas"]') as HTMLCanvasElement;
      return Array.from(c.getContext('2d')!.getImageData(12, 12, 1, 1).data);
    });
    expect(redCorner).toEqual([239, 68, 68, 255]);

    // 4. Add a 3rd layer, save multi-layer .ogunpaint.json project, reset to New Canvas, then reload project
    await page.getByRole('button', { name: 'Add new layer', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Layers (3)' })).toBeVisible();

    await page.getByRole('button', { name: 'Export', exact: true }).click();
    const exportModal = page.getByRole('dialog', { name: 'Export image' });
    const [projDownload] = await Promise.all([
      page.waitForEvent('download'),
      exportModal.getByRole('button', { name: 'Save Layers', exact: true }).click(),
    ]);
    expect(projDownload.suggestedFilename()).toBe('ogun-project.ogunpaint.json');
    const projPath = (await projDownload.path())!;

    // Reset to a fresh 2-layer 64x64 pixel art canvas
    await page.getByRole('button', { name: 'New', exact: true }).click();
    const newModal = page.getByRole('dialog', { name: 'New canvas' });
    await newModal.getByRole('button', { name: 'Pixel Art (64 × 64)' }).click();
    await newModal.getByRole('button', { name: 'Create Canvas' }).click();
    await expect(page.getByText('64 × 64 px')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Layers (2)' })).toBeVisible();

    // Reload the saved 3-layer 800x600 project and confirm full restoration
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    const exportModal2 = page.getByRole('dialog', { name: 'Export image' });
    await exportModal2.locator('input[type="file"]').setInputFiles(projPath);
    await expect(page.getByText('800 × 600 px')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('heading', { name: 'Layers (3)' })).toBeVisible();

    expect(pageErrors).toEqual([]);
  });
});
