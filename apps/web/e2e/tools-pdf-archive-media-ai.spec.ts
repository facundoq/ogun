import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import {
  createIndirectResourcesPdf,
  createMinimalPdf,
  createMinimalZip,
  createMultiPagePdf,
  expectCliCommand,
  TINY_GREEN_PNG,
} from './helpers';

test.describe('PDF, Archive, Video/Audio & Image AI Tools', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  test('all 8 separated PDF tools load and execute key Rust WASM operations', async ({ page }) => {
    // 1. PDF Rotate — no output box shown before running
    await page.goto('/pdf-rotate');
    await expect(page.getByRole('heading', { level: 1, name: 'PDF Rotate' })).toBeVisible();
    await expect(page.getByText(/will appear here|PDF Output Ready/i)).toHaveCount(0);
    await page.locator('input[type="file"]').setInputFiles({
      name: 'sample.pdf',
      mimeType: 'application/pdf',
      buffer: createMinimalPdf('ogun Rotate Test'),
    });
    await page.locator('main').getByRole('button', { name: 'Rotate PDF' }).click();
    await expect(page.getByText('PDF Output Ready')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('sample_rotated.pdf')).toBeVisible();

    // 2. Images to PDF (respects original image filename)
    await page.goto('/img-to-pdf');
    await expect(page.getByRole('heading', { level: 1, name: 'Images to PDF' })).toBeVisible();
    await page.locator('input[type="file"]').setInputFiles({
      name: 'page1.png',
      mimeType: 'image/png',
      buffer: TINY_GREEN_PNG,
    });
    await page.locator('main').getByRole('button', { name: 'Create PDF from Images' }).click();
    await expect(page.getByText('page1.pdf')).toBeVisible({ timeout: 15_000 });
    const [imgPdfDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('main').getByRole('button', { name: 'Save', exact: true }).first().click(),
    ]);
    const imgPdfPath = await imgPdfDownload.path();
    expect(imgPdfPath).not.toBeNull();
    const pdfWithEmbeddedImg = readFileSync(imgPdfPath!);
    await expectCliCommand(page, /\$ ogun pdf from-images/);

    // 3. PDF Merge combines 2 PDFs with name_date_n.pdf output filename
    await page.goto('/pdf-merge');
    await expect(page.getByRole('heading', { level: 1, name: 'PDF Merge' })).toBeVisible();
    await page.locator('input[type="file"]').setInputFiles({
      name: 'quarterlyreport2026.pdf',
      mimeType: 'application/pdf',
      buffer: createMinimalPdf('Page 1'),
    });
    await page.locator('input[type="file"]').setInputFiles({
      name: 'appendix.pdf',
      mimeType: 'application/pdf',
      buffer: createMinimalPdf('Page 2'),
    });
    await page.locator('main').getByRole('button', { name: 'Merge PDFs' }).click();
    await expect(page.getByText(/^quarterlyr_\d{4}-\d{2}-\d{2}_2\.pdf$/)).toBeVisible({
      timeout: 15_000,
    });

    // 4. PDF Split shows source page count, single upload widget, and merges multiple ranges into one PDF
    await page.goto('/pdf-split');
    await expect(
      page.getByRole('heading', { level: 1, name: 'PDF Split & Extract Pages' }),
    ).toBeVisible();
    await expect(page.locator('input[type="file"]')).toHaveCount(1);
    await page.locator('input[type="file"]').setInputFiles({
      name: 'handbook.pdf',
      mimeType: 'application/pdf',
      buffer: createMultiPagePdf(['Page One', 'Page Two', 'Page Three']),
    });
    await expect(page.getByText('3 pages', { exact: true })).toBeVisible({ timeout: 15_000 });
    await page.getByLabel('Page range 1').fill('1');
    await page.getByRole('button', { name: 'Add Range' }).click();
    await expect(page.getByLabel('Page range 2')).toHaveValue('2-3');
    await page.getByLabel('Page range 2').fill('3');
    await page.locator('main').getByRole('button', { name: 'Extract Pages' }).click();
    await expect(page.getByText('PDF Output Ready')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('handbook_p1_3.pdf')).toBeVisible();
    await expect(page.getByText('Pages:', { exact: true }).locator('..')).toContainText('2');

    // 5. PDF Compress succeeds when >= 1% smaller, and shows "Cannot compress" when already compressed
    await page.goto('/pdf-compress');
    await expect(page.getByRole('heading', { level: 1, name: 'PDF Compress' })).toBeVisible();
    await expect(page.getByText(/Drop a PDF document to|will appear here|PDF Output Ready/i)).toHaveCount(0);
    await page.locator('input[type="file"]').setInputFiles({
      name: 'tiny.pdf',
      mimeType: 'application/pdf',
      buffer: createMinimalPdf('Tiny'),
    });
    await page.locator('main').getByRole('button', { name: 'Compress PDF' }).click();
    await expect(page.getByText('PDF Output Ready')).toBeVisible({ timeout: 15_000 });

    // Re-compressing the already-compressed output yields 0% reduction -> "Cannot compress"
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('main').getByRole('button', { name: 'Save', exact: true }).first().click(),
    ]);
    const compressedPath = await download.path();
    expect(compressedPath).not.toBeNull();
    await page.locator('input[type="file"]').setInputFiles(compressedPath!);
    await page.locator('main').getByRole('button', { name: 'Compress PDF' }).click();
    await expect(page.getByRole('heading', { name: 'Cannot compress' })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText('PDF Output Ready')).toHaveCount(0);

    // 6. PDF Watermark preserves original text and fonts on indirect-resource PDFs
    await page.goto('/pdf-stamp');
    await expect(
      page.getByRole('heading', { level: 1, name: 'PDF Watermark & Page Numbers' }),
    ).toBeVisible();
    await expect(page.getByText(/Drop a PDF document to|will appear here|PDF Output Ready/i)).toHaveCount(0);
    await page.locator('input[type="file"]').setInputFiles({
      name: 'contract.pdf',
      mimeType: 'application/pdf',
      buffer: createIndirectResourcesPdf('Preserved Contract Body 2026'),
    });
    await page.locator('main').getByRole('button', { name: 'Apply Watermark & Numbers' }).click();
    await expect(page.getByText('PDF Output Ready')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('contract_watermarked.pdf')).toBeVisible();
    const [stampedDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('main').getByRole('button', { name: 'Save', exact: true }).first().click(),
    ]);
    const stampedPath = await stampedDownload.path();
    expect(stampedPath).not.toBeNull();
    const stampedRaw = readFileSync(stampedPath!).toString('latin1');
    expect(stampedRaw).toContain('Preserved Contract Body 2026');
    expect(stampedRaw).toContain('/F1');
    expect(stampedRaw).toContain('/F_OGUN');

    // 7. PDF Image Extractor shows "No Images Found" (without generating a ZIP) when PDF has no images,
    //    and names both the ZIP and extracted images after the original PDF when images exist
    await page.goto('/pdf-images');
    await expect(page.getByRole('heading', { level: 1, name: 'PDF Image Extractor' })).toBeVisible();
    await expect(page.getByText(/Drop a PDF document to|will appear here|PDF Output Ready/i)).toHaveCount(0);
    await page.locator('input[type="file"]').setInputFiles({
      name: 'text-only.pdf',
      mimeType: 'application/pdf',
      buffer: createMinimalPdf('Text only without images'),
    });
    await page.locator('main').getByRole('button', { name: 'Extract Embedded Images' }).click();
    await expect(page.getByRole('heading', { name: 'No Images Found' })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText(/No embedded images were found/i)).toBeVisible();
    await expect(page.locator('main').getByRole('button', { name: 'Save', exact: true })).toHaveCount(0);

    await page.locator('input[type="file"]').setInputFiles({
      name: 'brochure.pdf',
      mimeType: 'application/pdf',
      buffer: pdfWithEmbeddedImg,
    });
    await page.locator('main').getByRole('button', { name: 'Extract Embedded Images' }).click();
    await expect(page.getByText('brochure.zip')).toBeVisible({ timeout: 15_000 });
    const [imgZipDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('main').getByRole('button', { name: 'Save', exact: true }).first().click(),
    ]);
    const imgZipPath = await imgZipDownload.path();
    expect(imgZipPath).not.toBeNull();
    const imgZipRaw = readFileSync(imgZipPath!).toString('latin1');
    expect(imgZipRaw).toContain('brochure.jpg');

    const individualDownloadBtn = page.locator('main').getByRole('button', {
      name: 'Download brochure.jpg',
    });
    await expect(individualDownloadBtn).toBeVisible();
    const [singleImgDownload] = await Promise.all([
      page.waitForEvent('download'),
      individualDownloadBtn.click(),
    ]);
    expect(singleImgDownload.suggestedFilename()).toBe('brochure.jpg');

    // 8. PDF Unlocker renders without an empty output box
    await page.goto('/pdf-unlock');
    await expect(page.getByRole('heading', { level: 1, name: 'PDF Unlocker' })).toBeVisible();
    await expect(page.getByText(/Drop a PDF document to|will appear here|PDF Output Ready/i)).toHaveCount(0);
  });

  test('pdf-sign: renders PDF page preview, positions image overlay, and signs PDF', async ({
    page,
  }) => {
    await page.goto('/pdf-sign');
    await expect(
      page.getByRole('heading', { level: 1, name: 'PDF Sign & Image Stamp' }),
    ).toBeVisible();

    const fileInputs = page.locator('input[type="file"]');
    await fileInputs.nth(0).setInputFiles({
      name: 'contract.pdf',
      mimeType: 'application/pdf',
      buffer: createMultiPagePdf(['Agreement Page 1', 'Signature Page 2']),
    });
    await expect(page.getByText('2 pages', { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Page 1 Placement Preview')).toBeVisible();

    // Target Page selector lives right inside the PDF preview card, and there is no Sign PDF button
    await expect(page.locator('main').getByRole('button', { name: 'Sign PDF' })).toHaveCount(0);
    const previewCard = page.locator('section', { hasText: 'Page 1 Placement Preview' });
    await expect(previewCard.getByText('Target Page')).toBeVisible();
    await previewCard.getByRole('button', { name: 'Next page' }).click();
    await expect(page.getByText('Page 2 Placement Preview')).toBeVisible();

    await fileInputs.nth(1).setInputFiles({
      name: 'signature.png',
      mimeType: 'image/png',
      buffer: TINY_GREEN_PNG,
    });
    await expect(page.getByAltText('Signature placement overlay')).toBeVisible();

    // Choose Bottom Left preset and save directly (signature applied on save/share)
    await page.getByRole('button', { name: 'Bottom Left' }).click();
    await expectCliCommand(
      page,
      /\$ ogun pdf sign document\.pdf --image signature\.png --page 2 --x 0\.08 --y 0\.80/,
    );
    await expect(page.locator('main').getByRole('button', { name: 'Share', exact: true })).toBeVisible();

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('main').getByRole('button', { name: 'Save', exact: true }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('contract_signed.pdf');
    const signedPath = await download.path();
    expect(signedPath).not.toBeNull();
    const signedText = readFileSync(signedPath!).toString('latin1');
    expect(signedText).toContain('Signature Page 2');
    expect(signedText).toContain('/Im_OGUN_SIGN');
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
      buffer: createMinimalZip('notes/readme.txt', 'ogun archive test payload\n'),
    });
    await expect(page.getByText('notes/readme.txt')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: 'Extract', exact: true }).first()).toBeVisible();

    // Create Archive (.zip and .7z)
    await page.goto('/zip');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Archive Creator (ZIP / 7Z / TAR / TAR.GZ)' }),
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

    await page.getByRole('radio', { name: '.7z', exact: true }).click();
    await page.locator('main').getByRole('button', { name: 'Build .7z Archive' }).click();
    await expect(page.getByText('ogun-archive.7z')).toBeVisible({ timeout: 15_000 });
    await expectCliCommand(page, /\$ ogun archive create .* --format 7z/);
  });

  test('all 4 separated Video & Audio tools render dedicated controls and CLI templates', async ({
    page,
  }) => {
    // 1. Video Format Converter (supports containers, codecs, custom resolution, and audio removal)
    await page.goto('/video');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Video Format Converter' }),
    ).toBeVisible();
    // Technical FFmpeg WASM runtime details are hidden behind the info (i) button by default
    await expect(page.getByText(/COOP\/COEP/i)).toHaveCount(0);
    await page.getByRole('button', { name: 'Technical details for Source Video' }).click();
    await expect(page.getByText(/FFmpeg WASM Engine/i)).toBeVisible();
    await page.getByRole('button', { name: 'Technical details for Source Video' }).click();
    await expect(page.getByText(/FFmpeg WASM Engine/i)).toHaveCount(0);
    await expect(page.locator('main').getByRole('button', { name: 'Convert to MP4' })).toBeDisabled();
    await page.getByRole('radio', { name: 'H.264 (x264)', exact: true }).click();
    await page.getByRole('radio', { name: '720p', exact: true }).click();
    await page.getByRole('switch', { name: /Remove audio track/i }).click();
    await expectCliCommand(
      page,
      /\$ ogun video convert clip\.mp4 --codec libx264 --resolution 720p --no-audio -o out\.mp4/,
    );

    // Custom resolution inputs + switching container updates compatible codecs
    await page.getByRole('radio', { name: 'Custom', exact: true }).click();
    await page.getByLabel('Width (px)').fill('1024');
    await page.getByLabel('Height (px)').fill('576');
    await page.getByRole('radio', { name: 'WebM', exact: true }).click();
    await expect(page.getByRole('radio', { name: 'H.264 (x264)', exact: true })).toHaveCount(0);
    await page.getByRole('radio', { name: 'VP8', exact: true }).click();
    await expectCliCommand(
      page,
      /\$ ogun video convert clip\.mp4 --codec libvpx --resolution 1024x576 --no-audio -o out\.webm/,
    );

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
      if (
        url.includes('worker.min.js') ||
        url.includes('tesseract-core') ||
        url.includes('.traineddata')
      ) {
        tesseractScriptUrls.push(url);
      }
    });

    await page.goto('/ocr');
    await expect(page.getByRole('heading', { level: 1, name: /Local OCR/i })).toBeVisible();
    await expect(page.getByText(/Tesseract\.js WASM/i)).toHaveCount(0);
    await page.getByRole('button', { name: 'Technical details for Source Image' }).click();
    await expect(page.getByText(/Tesseract\.js WASM/i)).toBeVisible();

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

  test('ai-bg-remove: auto-runs local Rust WASM chroma-key background removal on upload', async ({
    page,
  }) => {
    await page.goto('/bg-remove');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Background & Chroma Key Remover' }),
    ).toBeVisible();

    await page.locator('input[type="file"]').setInputFiles({
      name: 'greenscreen.png',
      mimeType: 'image/png',
      buffer: TINY_GREEN_PNG,
    });

    await expect(page.locator('main').getByRole('button', { name: 'Save', exact: true })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByRole('button', { name: 'Before', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'After', exact: true })).toBeVisible();

    await expectCliCommand(page, /\$ ogun img chroma-key photo\.png --color "#00FF00"/);
  });

  test('no tool displays an output box before output is generated', async ({ page }) => {
    const routesWithoutInitialOutput = [
      '/unzip',
      '/zip',
      '/pdf-merge',
      '/pdf-split',
      '/pdf-rotate',
      '/pdf-compress',
      '/pdf-stamp',
      '/pdf-images',
      '/img-to-pdf',
      '/pdf-unlock',
      '/pdf-sign',
      '/image',
      '/image-compress',
      '/image-edit',
      '/exif',
      '/ocr',
      '/bg-remove',
      '/palette',
      '/favicon',
      '/scan',
      '/gif-info',
      '/gif-reverse',
      '/gif-speed',
      '/gif',
      '/gif-optimize',
      '/gif-frames',
      '/spritesheet',
      '/gif-create',
      '/video',
      '/video-crop',
      '/video-trim',
      '/audio',
    ];

    for (const path of routesWithoutInitialOutput) {
      await page.goto(path);
      const outputPanel = page.locator('main [data-slot="output-panel"]');
      await expect(outputPanel, `${path} should mount output-panel`).toBeAttached();
      await expect(
        outputPanel.locator('> *'),
        `${path} should have no output boxes before output is generated`,
      ).toHaveCount(0);
    }
  });
});
