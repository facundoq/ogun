import { expect, test } from '@playwright/test';
import { expectCliCommand } from './helpers';

test.describe('Text & Code Tools', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  test('text-formatter: formats JSON, minifies JSON, and optimizes SVG via SVGO', async ({
    page,
  }) => {
    await page.goto('/tools/text-formatter');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Code & Data Formatter + SVGO' }),
    ).toBeVisible();

    const output = page.locator('textarea[readonly]').first();
    await page.locator('main').getByRole('button', { name: 'Format', exact: true }).click();
    await expect(output).toHaveValue(/"offline": true/, { timeout: 15_000 });

    // Minify toggle (Rust serde_json sorts object keys alphabetically)
    await page.getByRole('switch', { name: /Minify output/i }).click();
    await page.locator('main').getByRole('button', { name: 'Minify', exact: true }).click();
    await expect(output).toHaveValue(
      '{"ogun":{"engines":["rust-wasm","cli"],"offline":true,"tools":60}}',
      { timeout: 10_000 },
    );

    // SVGO optimization strips editor comment
    await page.getByRole('radio', { name: 'SVGO', exact: true }).click();
    await page.locator('main').getByRole('button', { name: 'Optimize SVG', exact: true }).click();
    await expect(output).toHaveValue(/<svg /, { timeout: 15_000 });
    const svgOut = await output.inputValue();
    expect(svgOut).not.toContain('editor comment');

    await expectCliCommand(page, /\$ ogun text fmt - --lang svg/);
  });

  test('text-counter-case: computes Unicode metrics and 10 live case conversions', async ({
    page,
  }) => {
    await page.goto('/tools/text-counter-case');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Word Counter & Case Converter' }),
    ).toBeVisible();

    await page.locator('textarea').first().fill('hello world example');
    await expect(page.getByText('helloWorldExample', { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText('HelloWorldExample', { exact: true })).toBeVisible();
    await expect(page.getByText('hello_world_example', { exact: true })).toBeVisible();
    await expect(page.getByText('hello-world-example', { exact: true })).toBeVisible();
    await expect(page.getByText('HELLO_WORLD_EXAMPLE', { exact: true })).toBeVisible();
    await expect(page.getByText('hello.world.example', { exact: true })).toBeVisible();

    await expectCliCommand(page, /\$ ogun text stats - --json/);
  });

  test('text-diff: diffs Myers & Patience and updates added/removed stats', async ({ page }) => {
    await page.goto('/tools/text-diff');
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
    await page.goto('/tools/text-regex');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Regex Tester & AST Explainer' }),
    ).toBeVisible();

    // Default Rust regex matches 2 emails
    await expect(page.getByText('ada@ogun.dev').first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('alan.turing@example.org').first()).toBeVisible();

    // Replacement preview
    await page.getByPlaceholder(/Optional replacement template/i).fill('$user [at] $domain');
    await expect(page.locator('textarea[readonly]').first()).toHaveValue(
      /ada \[at\] ogun\.dev/,
      { timeout: 10_000 },
    );

    // Switch to JS engine
    await page.getByRole('radio', { name: 'JS RegExp', exact: true }).click();
    await expect(page.getByText(/JavaScript RegExp engine/i)).toBeVisible({ timeout: 10_000 });

    // Invalid regex triggers alert
    await page.getByPlaceholder('Regular expression...').fill('[unclosed');
    await expect(page.getByRole('alert')).toBeVisible({ timeout: 10_000 });

    await expectCliCommand(page, /\$ ogun text regex /);
  });

  test('text-cron: parses presets, updates execution count, and flags invalid expressions', async ({
    page,
  }) => {
    await page.goto('/tools/text-cron');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Cron Parser & Schedule Preview' }),
    ).toBeVisible();

    const listItems = page.locator('ol li');
    await expect(listItems).toHaveCount(8, { timeout: 15_000 });

    // Preset button updates expression and schedule
    await page.getByRole('button', { name: 'Daily 09:00', exact: true }).click();
    await expect(page.getByPlaceholder('min hour dom month dow')).toHaveValue('0 9 * * *');
    await expect(listItems.first()).toContainText('09:00', { timeout: 10_000 });

    // Change upcoming count to 4
    const countInput = page.getByRole('spinbutton', { name: 'Upcoming Executions value' });
    await countInput.fill('4');
    await expect(listItems).toHaveCount(4, { timeout: 10_000 });

    // Invalid expression renders alert
    await page.getByPlaceholder('min hour dom month dow').fill('not a cron');
    await expect(page.getByRole('alert')).toBeVisible({ timeout: 10_000 });

    await expectCliCommand(page, /\$ ogun text cron /);
  });

  test('text-utilities: exercises Lines, Find/Replace, Slug, Accents, Lorem/Fake & MD Table', async ({
    page,
  }) => {
    await page.goto('/tools/text-utilities');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Lines, Find/Replace, Slug, Lorem & MD Table' }),
    ).toBeVisible();

    const output = page.locator('textarea[readonly]').first();

    // Default Lines (dedupe + trim + A->Z)
    await expect(output).toHaveValue('apple\nbanana\ncherry\ndate', { timeout: 15_000 });

    // Reverse sort Z->A
    await page.getByRole('radio', { name: 'Z→A', exact: true }).click();
    await expect(output).toHaveValue('date\ncherry\nbanana\napple', { timeout: 10_000 });

    // Find/Replace
    await page.getByRole('radio', { name: 'Find/Replace', exact: true }).click();
    await expect(output).toHaveValue(/mango/, { timeout: 10_000 });

    // Slug
    await page.getByRole('radio', { name: 'Slug', exact: true }).click();
    await expect(output).toHaveValue(/cafe-creme-brulee-report-2026-pdf/, { timeout: 10_000 });

    // Accents
    await page.getByRole('radio', { name: 'Accents', exact: true }).click();
    await expect(output).toHaveValue(/Cafe & Creme Brulee/, { timeout: 10_000 });

    // Lorem/Fake -> Mock JSON
    await page.getByRole('radio', { name: 'Lorem/Fake', exact: true }).click();
    await page.getByRole('radio', { name: 'Mock JSON', exact: true }).click();
    await expect(output).toHaveValue(/^\s*\[/, { timeout: 10_000 });

    // MD Table
    await page.getByRole('radio', { name: 'MD Table', exact: true }).click();
    await expect(output).toHaveValue(/\|\s*Name\s*\|\s*Role\s*\|\s*Location\s*\|/, {
      timeout: 10_000,
    });

    await expectCliCommand(page, /\$ ogun text md-table data\.csv/);
  });
});
