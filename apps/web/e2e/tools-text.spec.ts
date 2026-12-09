import { expect, test } from '@playwright/test';
import { expectCliCommand } from './helpers';

test.describe('Text & Code Tools (+ SVGO)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  test('text-formatter: auto-formats and auto-minifies JSON live', async ({ page }) => {
    await page.goto('/format');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Code & Data Formatter' }),
    ).toBeVisible();

    const output = page.locator('textarea[readonly]').first();
    await expect(output).toHaveValue(/"offline": true/, { timeout: 15_000 });
    await expect(page.locator('main').getByRole('button', { name: 'Copy', exact: true })).toHaveCount(1);

    // Minify toggle auto-minifies live (Rust serde_json sorts object keys alphabetically)
    await page.getByRole('switch', { name: /Minify output/i }).click();
    await expect(output).toHaveValue(
      '{"ogun":{"engines":["rust-wasm","cli"],"offline":true,"tools":67}}',
      { timeout: 10_000 },
    );

    await expectCliCommand(page, /\$ ogun text fmt - --lang json --minify/);

    // Invalid JSON shows error alert, hides stats & output pane, and highlights offending token in red
    const input = page.locator('textarea:not([readonly])').first();
    const alert = page.locator('main [role="alert"]');
    const highlight = page.locator('[data-testid="error-highlight"]');
    const statBar = page.getByTestId('result-stat-bar');
    await expect(statBar).toBeVisible();
    await input.fill('{invalid json');
    await expect(alert).toBeVisible({ timeout: 10_000 });
    await expect(alert).toContainText(/Invalid JSON/i);
    await expect(output).toHaveCount(0);
    await expect(statBar).toHaveCount(0);
    await expect(highlight).toHaveText('invalid');

    // Switching to XML with custom invalid content keeps user input, reports error, hides output & highlights error
    await page.getByRole('radio', { name: 'XML', exact: true }).click();
    await expect(alert).toContainText(/Invalid XML/i, { timeout: 10_000 });
    await expect(output).toHaveCount(0);
    await expect(statBar).toHaveCount(0);
    await expect(highlight).toBeVisible();

    // Switching to SQL rejects non-SQL input, hides output, and highlights offending token
    await page.getByRole('radio', { name: 'SQL', exact: true }).click();
    await input.fill('hello world not sql');
    await expect(alert).toContainText(/Invalid SQL/i, { timeout: 10_000 });
    await expect(output).toHaveCount(0);
    await expect(statBar).toHaveCount(0);
    await expect(highlight).toHaveText('hello');

    // Valid SQL clears the error, removes highlight, and restores output + stats
    await input.fill('select id, name from users where active = 1');
    await expect(alert).toHaveCount(0, { timeout: 10_000 });
    await expect(highlight).toHaveCount(0);
    await expect(output).toHaveValue(/SELECT/i);
    await expect(statBar).toBeVisible();

    // HTML rejects plain text without HTML tags and hides output
    await page.getByRole('radio', { name: 'HTML', exact: true }).click();
    await input.fill('plain text without tags');
    await expect(alert).toContainText(/Invalid HTML/i, { timeout: 10_000 });
    await expect(output).toHaveCount(0);
    await expect(statBar).toHaveCount(0);
    await expect(highlight).toHaveText('plain');

    // CSV rejects mismatched column counts, hides output, and highlights offending row
    await page.getByRole('radio', { name: 'CSV', exact: true }).click();
    await input.fill('a,b,c\n1,2');
    await expect(alert).toContainText(/Invalid CSV/i, { timeout: 10_000 });
    await expect(output).toHaveCount(0);
    await expect(statBar).toHaveCount(0);
    await expect(highlight).toHaveText('1,2');
  });

  test('design-svgo: optimizes SVG live via SVGO', async ({ page }) => {
    await page.goto('/svgo');
    await expect(
      page.getByRole('heading', { level: 1, name: 'SVG Optimizer (SVGO)' }),
    ).toBeVisible();

    const output = page.locator('textarea[readonly]').first();
    await expect(output).toHaveValue(/<svg /, { timeout: 15_000 });
    const svgOut = await output.inputValue();
    expect(svgOut).not.toContain('editor comment');

    await expectCliCommand(page, /\$ ogun text fmt - --lang svg/);
  });

  test('text-counter: computes live Unicode metrics', async ({ page }) => {
    await page.goto('/count');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Word & Character Counter' }),
    ).toBeVisible();

    await page.locator('textarea').first().fill('hello world example');
    await expect(page.getByText('3', { exact: true }).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('19', { exact: true }).first()).toBeVisible();

    await expectCliCommand(page, /\$ ogun text stats - --json/);
  });

  test('text-case: computes 10 live case conversions', async ({ page }) => {
    await page.goto('/case');
    await expect(page.getByRole('heading', { level: 1, name: 'Case Converter' })).toBeVisible();

    await page.locator('textarea').first().fill('hello world example');
    await expect(page.getByText('helloWorldExample', { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText('HelloWorldExample', { exact: true })).toBeVisible();
    await expect(page.getByText('hello_world_example', { exact: true })).toBeVisible();
    await expect(page.getByText('hello-world-example', { exact: true })).toBeVisible();
    await expect(page.getByText('HELLO_WORLD_EXAMPLE', { exact: true })).toBeVisible();
    await expect(page.getByText('hello.world.example', { exact: true })).toBeVisible();

    await expectCliCommand(page, /\$ ogun text case - --all/);
  });

  test('text-diff: diffs Myers & Patience and updates added/removed stats', async ({ page }) => {
    await page.goto('/diff');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Text & File Diff Checker' }),
    ).toBeVisible();

    await expect(page.getByText('+2', { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('-2', { exact: true })).toBeVisible();

    // Switch to Patience algorithm
    await page.getByRole('radio', { name: 'Patience', exact: true }).click();
    await expectCliCommand(page, /\$ ogun text diff before\.txt after\.txt --patience/);

    // Identical inputs yield +0 / -0
    const textareas = page.locator('textarea');
    await textareas.nth(0).fill('same line\n');
    await textareas.nth(1).fill('same line\n');
    await expect(page.getByText('+0', { exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('-0', { exact: true })).toBeVisible();
  });

  test('text-regex: tests Rust regex, capture replacement, JS engine, and error handling', async ({
    page,
  }) => {
    await page.goto('/regex');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Regex Tester & AST Explainer' }),
    ).toBeVisible();

    await expect(page.getByText('ada@ogun.dev').first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('alan.turing@example.org').first()).toBeVisible();

    await page.getByPlaceholder(/Optional replacement template/i).fill('$user [at] $domain');
    await expect(page.locator('textarea[readonly]').first()).toHaveValue(
      /ada \[at\] ogun\.dev/,
      { timeout: 10_000 },
    );

    await page.getByRole('radio', { name: 'JS RegExp', exact: true }).click();
    await expect(page.getByText(/JavaScript RegExp engine/i)).toBeVisible({ timeout: 10_000 });

    await page.getByPlaceholder('Regular expression...').fill('[unclosed');
    await expect(page.getByRole('alert')).toBeVisible({ timeout: 10_000 });

    await expectCliCommand(page, /\$ ogun text regex /);
  });

  test('text-cron: parses presets, updates execution count, and flags invalid expressions', async ({
    page,
  }) => {
    await page.goto('/cron');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Cron Parser & Schedule Preview' }),
    ).toBeVisible();

    const listItems = page.locator('ol li');
    await expect(listItems).toHaveCount(8, { timeout: 15_000 });

    await page.getByRole('button', { name: 'Daily 09:00', exact: true }).click();
    await expect(page.getByPlaceholder('min hour dom month dow')).toHaveValue('0 9 * * *');
    await expect(listItems.first()).toContainText('09:00', { timeout: 10_000 });

    const countInput = page.getByRole('spinbutton', { name: 'Upcoming Executions value' });
    await countInput.fill('4');
    await expect(listItems).toHaveCount(4, { timeout: 10_000 });

    await page.getByPlaceholder('min hour dom month dow').fill('not a cron');
    await expect(page.getByRole('alert')).toBeVisible({ timeout: 10_000 });

    await expectCliCommand(page, /\$ ogun text cron /);
  });

  test('separated writing utilities: lines, replace, slug, accents, lorem & md-table', async ({
    page,
  }) => {
    // 1. Line Sorter & Deduplicator
    await page.goto('/lines');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Line Sorter & Deduplicator' }),
    ).toBeVisible();
    const linesOutput = page.locator('textarea[readonly]').first();
    await expect(linesOutput).toHaveValue('apple\nbanana\ncherry\ndate', { timeout: 15_000 });
    await page.getByRole('radio', { name: 'Z→A', exact: true }).click();
    await expect(linesOutput).toHaveValue('date\ncherry\nbanana\napple', { timeout: 10_000 });

    // 2. Find & Replace
    await page.goto('/replace');
    await expect(page.getByRole('heading', { level: 1, name: 'Find & Replace' })).toBeVisible();
    await expect(page.locator('textarea[readonly]').first()).toHaveValue(/mango/, {
      timeout: 10_000,
    });

    // 3. URL Slug & Safe Filename Generator
    await page.goto('/slug');
    await expect(
      page.getByRole('heading', { level: 1, name: 'URL Slug & Safe Filename Generator' }),
    ).toBeVisible();
    await expect(page.locator('textarea[readonly]').first()).toHaveValue(
      /cafe-creme-brulee-report-2026-pdf/,
      { timeout: 10_000 },
    );

    // 4. Accent & Diacritics Stripper
    await page.goto('/accents');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Accent & Diacritics Stripper' }),
    ).toBeVisible();
    await expect(page.locator('textarea[readonly]').first()).toHaveValue(/Cafe & Creme Brulee/, {
      timeout: 10_000,
    });

    // 5. Lorem Ipsum & Mock JSON Generator
    await page.goto('/lorem');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Lorem Ipsum & Mock JSON Generator' }),
    ).toBeVisible();
    await page.getByRole('radio', { name: 'Mock JSON', exact: true }).click();
    await expect(page.locator('textarea[readonly]').first()).toHaveValue(/^\s*\[/, {
      timeout: 10_000,
    });

    // 6. CSV to Markdown Table
    await page.goto('/md-table');
    await expect(
      page.getByRole('heading', { level: 1, name: 'CSV to Markdown Table' }),
    ).toBeVisible();
    await expect(page.locator('textarea[readonly]').first()).toHaveValue(
      /\|\s*Name\s*\|\s*Role\s*\|\s*Location\s*\|/,
      { timeout: 10_000 },
    );
    await expectCliCommand(page, /\$ ogun text md-table data\.csv/);
  });
});
