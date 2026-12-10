import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

const __dirname = dirname(fileURLToPath(import.meta.url));
const VIDEOS_DIR = resolve(__dirname, 'fixtures/videos');

interface ProbeResult {
  format: {
    format_name?: string;
    duration?: string;
  };
  streams: Array<{
    codec_type?: string;
    codec_name?: string;
    width?: number;
    height?: number;
  }>;
}

function probeMedia(filePath: string): ProbeResult {
  const out = execFileSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-show_entries',
      'format=format_name,duration:stream=codec_type,codec_name,width,height',
      '-of',
      'json',
      filePath,
    ],
    { encoding: 'utf8' },
  );
  return JSON.parse(out) as ProbeResult;
}

async function convertAndDownload(page: Page, expectedExt: string): Promise<string> {
  await page
    .locator('main')
    .getByRole('button', { name: `Convert to ${expectedExt.toUpperCase()}`, exact: true })
    .click();

  await expect(page.getByText('Processed Media Ready')).toBeVisible({ timeout: 90_000 });
  await expect(page.getByRole('alert')).toHaveCount(0);

  // Confirm preview video is rendered and Save/Share are not duplicated
  await expect(page.locator('main video')).toBeVisible();
  await expect(page.locator('main').getByRole('button', { name: 'Save', exact: true })).toHaveCount(1);

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('main').getByRole('button', { name: 'Save', exact: true }).click(),
  ]);
  expect(download.suggestedFilename().toLowerCase()).toMatch(new RegExp(`\\.${expectedExt}$`));
  const downloadPath = await download.path();
  expect(downloadPath).not.toBeNull();
  expect(statSync(downloadPath!).size).toBeGreaterThan(1024);
  return downloadPath!;
}

test.describe('Video Format Converter — Real Desktop FFmpeg WASM Conversions', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  test('sample 1 (MP4 / H.264 / 320x180 / 3s): stream copy to MKV and re-encode to WebM (VP8)', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/video');
    await page
      .locator('input[type="file"]')
      .setInputFiles(resolve(VIDEOS_DIR, 'sample-h264-320x180.mp4'));

    // 1. Stream copy: MP4 (H.264) -> MKV (Copy)
    await page.getByRole('radio', { name: 'MKV', exact: true }).click();
    await page.getByRole('radio', { name: 'Copy', exact: true }).click();
    const mkvPath = await convertAndDownload(page, 'mkv');
    const mkvProbe = probeMedia(mkvPath);
    const mkvVideo = mkvProbe.streams.find((s) => s.codec_type === 'video');
    expect(mkvProbe.format.format_name).toContain('matroska');
    expect(mkvVideo?.codec_name).toBe('h264');
    expect(mkvVideo?.width).toBe(320);
    expect(mkvVideo?.height).toBe(180);
    expect(Number(mkvProbe.format.duration)).toBeGreaterThan(2.5);
    expect(Number(mkvProbe.format.duration)).toBeLessThan(3.6);

    // 2. Re-encode: MP4 (H.264) -> WebM (Auto -> VP8 + Vorbis)
    await page.getByRole('radio', { name: 'WebM', exact: true }).click();
    await page.getByRole('radio', { name: 'Auto', exact: true }).click();
    const webmPath = await convertAndDownload(page, 'webm');
    const webmProbe = probeMedia(webmPath);
    const webmVideo = webmProbe.streams.find((s) => s.codec_type === 'video');
    const webmAudio = webmProbe.streams.find((s) => s.codec_type === 'audio');
    expect(webmProbe.format.format_name).toContain('webm');
    expect(webmVideo?.codec_name).toBe('vp8');
    expect(webmVideo?.width).toBe(320);
    expect(webmVideo?.height).toBe(180);
    expect(webmAudio?.codec_name).toBe('vorbis');
    expect(Number(webmProbe.format.duration)).toBeGreaterThan(2.5);
    expect(Number(webmProbe.format.duration)).toBeLessThan(3.6);

    expect(pageErrors).toEqual([]);
  });

  test('sample 2 (WebM / VP8 / 320x240 / 3s): stream copy to MKV and re-encode+resize to MP4 (H.264)', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/video');
    await page
      .locator('input[type="file"]')
      .setInputFiles(resolve(VIDEOS_DIR, 'sample-vp8-320x240.webm'));

    // 1. Stream copy: WebM (VP8) -> MKV (Copy)
    await page.getByRole('radio', { name: 'MKV', exact: true }).click();
    await page.getByRole('radio', { name: 'Copy', exact: true }).click();
    const mkvPath = await convertAndDownload(page, 'mkv');
    const mkvProbe = probeMedia(mkvPath);
    const mkvVideo = mkvProbe.streams.find((s) => s.codec_type === 'video');
    expect(mkvProbe.format.format_name).toContain('matroska');
    expect(mkvVideo?.codec_name).toBe('vp8');
    expect(mkvVideo?.width).toBe(320);
    expect(mkvVideo?.height).toBe(240);
    expect(Number(mkvProbe.format.duration)).toBeGreaterThan(2.5);
    expect(Number(mkvProbe.format.duration)).toBeLessThan(3.6);

    // 2. Re-encode + Custom Resolution: WebM (VP8) -> MP4 (H.264 x264, Width=160, Auto Height -> 160x120)
    await page.getByRole('radio', { name: 'MP4', exact: true }).click();
    await page.getByRole('radio', { name: 'H.264 (x264)', exact: true }).click();
    await page.getByRole('radio', { name: 'Custom', exact: true }).click();
    await page.getByLabel('Width (px)').fill('160');
    await page.getByLabel('Height (px)').fill('');
    const mp4Path = await convertAndDownload(page, 'mp4');
    const mp4Probe = probeMedia(mp4Path);
    const mp4Video = mp4Probe.streams.find((s) => s.codec_type === 'video');
    const mp4Audio = mp4Probe.streams.find((s) => s.codec_type === 'audio');
    expect(mp4Probe.format.format_name).toContain('mp4');
    expect(mp4Video?.codec_name).toBe('h264');
    expect(mp4Video?.width).toBe(160);
    expect(mp4Video?.height).toBe(120);
    expect(mp4Audio?.codec_name).toBe('aac');
    expect(Number(mp4Probe.format.duration)).toBeGreaterThan(2.5);
    expect(Number(mp4Probe.format.duration)).toBeLessThan(3.6);

    expect(pageErrors).toEqual([]);
  });

  test('sample 3 (MKV / MPEG-4 / 240x320 / 3s): stream copy to MP4 and re-encode silent MP4 (H.264)', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/video');
    await page
      .locator('input[type="file"]')
      .setInputFiles(resolve(VIDEOS_DIR, 'sample-mpeg4-240x320.mkv'));

    // 1. Stream copy: MKV (MPEG-4) -> MP4 (Copy)
    await page.getByRole('radio', { name: 'MP4', exact: true }).click();
    await page.getByRole('radio', { name: 'Copy', exact: true }).click();
    const copyPath = await convertAndDownload(page, 'mp4');
    const copyProbe = probeMedia(copyPath);
    const copyVideo = copyProbe.streams.find((s) => s.codec_type === 'video');
    expect(copyProbe.format.format_name).toContain('mp4');
    expect(copyVideo?.codec_name).toBe('mpeg4');
    expect(copyVideo?.width).toBe(240);
    expect(copyVideo?.height).toBe(320);
    expect(Number(copyProbe.format.duration)).toBeGreaterThan(2.5);
    expect(Number(copyProbe.format.duration)).toBeLessThan(3.6);

    // 2. Re-encode + Remove Audio: MKV (MPEG-4) -> MP4 (H.264 x264, no audio)
    await page.getByRole('radio', { name: 'H.264 (x264)', exact: true }).click();
    await page.getByRole('switch', { name: /Remove audio track/i }).click();
    const reencodePath = await convertAndDownload(page, 'mp4');
    const reencodeProbe = probeMedia(reencodePath);
    const reencodeVideo = reencodeProbe.streams.find((s) => s.codec_type === 'video');
    const reencodeAudios = reencodeProbe.streams.filter((s) => s.codec_type === 'audio');
    expect(reencodeProbe.format.format_name).toContain('mp4');
    expect(reencodeVideo?.codec_name).toBe('h264');
    expect(reencodeVideo?.width).toBe(240);
    expect(reencodeVideo?.height).toBe(320);
    expect(reencodeAudios).toHaveLength(0);
    expect(Number(reencodeProbe.format.duration)).toBeGreaterThan(2.5);
    expect(Number(reencodeProbe.format.duration)).toBeLessThan(3.6);

    expect(pageErrors).toEqual([]);
  });

  test('Video Crop & Social Resizer crops AV1 WebM (grinch.webm stream) to 9:16 via WebCodecs', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/video-crop');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Video Crop & Social Resizer' }),
    ).toBeVisible();

    await page
      .locator('input[type="file"]')
      .setInputFiles(resolve(__dirname, 'fixtures/grinch-av1-3s.webm'));

    // Choose 9:16 preset at width 320 -> 320x568
    await page.getByRole('radio', { name: '9:16', exact: true }).click();
    const widthInput = page.getByRole('spinbutton', { name: 'Output Width value' });
    await widthInput.fill('320');

    await page.locator('main').getByRole('button', { name: 'Crop & Export MP4' }).click();

    await expect(page.getByText('Processed Media Ready')).toBeVisible({ timeout: 90_000 });
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.locator('main video')).toBeVisible();

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('main').getByRole('button', { name: 'Save', exact: true }).click(),
    ]);
    const outPath = await download.path();
    expect(outPath).not.toBeNull();
    expect(statSync(outPath!).size).toBeGreaterThan(1024);

    const probe = probeMedia(outPath!);
    const video = probe.streams.find((s) => s.codec_type === 'video');
    expect(video?.width).toBe(320);
    expect(video?.height).toBe(568);
    expect(Number(probe.format.duration)).toBeGreaterThan(2.0);
    expect(Number(probe.format.duration)).toBeLessThan(4.0);
    expect(pageErrors).toEqual([]);
  });
});
