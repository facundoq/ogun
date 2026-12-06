import { expect, test } from '@playwright/test';
import { expectCliCommand } from './helpers';

test.describe('Documents & Citations Tools', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  test('doc-data-converter: converts CSV to JSON, YAML, and XLSX', async ({ page }) => {
    await page.goto('/tools/doc-data-converter');
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Structured Data Converter (CSV / JSON / YAML / XLSX)',
      }),
    ).toBeVisible();

    const output = page.locator('textarea[readonly]').first();

    // CSV -> JSON
    await page.locator('main').getByRole('button', { name: 'Convert CSV → JSON' }).click();
    await expect(output).toHaveValue(/"Ada Lovelace"/, { timeout: 15_000 });

    // CSV -> YAML
    const toGroup = page.getByRole('radiogroup', { name: 'To Format' });
    await toGroup.getByRole('radio', { name: 'YAML', exact: true }).click();
    await page.locator('main').getByRole('button', { name: 'Convert CSV → YAML' }).click();
    await expect(output).toHaveValue(/Ada Lovelace/, { timeout: 10_000 });

    // CSV -> XLSX binary generation
    await toGroup.getByRole('radio', { name: 'XLSX', exact: true }).click();
    await page.locator('main').getByRole('button', { name: 'Convert CSV → XLSX' }).click();
    await expect(output).toHaveValue(/Generated Excel spreadsheet/, { timeout: 10_000 });
    await expect(page.locator('main').getByRole('button', { name: 'Save', exact: true })).toBeVisible();

    await expectCliCommand(page, /\$ ogun doc data input\.csv --from csv --to xlsx -o output\.xlsx/);
  });

  test('doc-citations: cleans & sorts BibTeX and converts BibTeX to RIS and CSL-JSON', async ({
    page,
  }) => {
    await page.goto('/tools/doc-citations');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Academic Citations (BibTeX / RIS / CSL-JSON)' }),
    ).toBeVisible();

    const output = page.locator('textarea[readonly]').first();

    // Clean & Validate BibTeX (sorts knuth1968 before turing1950)
    await page.locator('main').getByRole('button', { name: 'Clean & Validate BibTeX' }).click();
    await expect(output).toHaveValue(/@book\{knuth1968[\s\S]*@article\{turing1950/, {
      timeout: 15_000,
    });
    await expectCliCommand(page, /\$ ogun doc bibtex refs\.bib --sort --dedupe/);

    // Convert BibTeX -> RIS
    await page.getByRole('radio', { name: 'Convert Format', exact: true }).click();
    await page.locator('main').getByRole('button', { name: 'Convert BIBTEX → RIS' }).click();
    await expect(output).toHaveValue(/TY {2}-[\s\S]*ER {2}-/, { timeout: 10_000 });

    // Convert BibTeX -> CSL-JSON
    const toGroup = page.getByRole('radiogroup', { name: 'To' });
    await toGroup.getByRole('radio', { name: 'CSL-JSON', exact: true }).click();
    await page.locator('main').getByRole('button', { name: 'Convert BIBTEX → CSLJSON' }).click();
    await expect(output).toHaveValue(/^\s*\[/, { timeout: 10_000 });

    await expectCliCommand(page, /\$ ogun doc cite refs\.bib --from bibtex --to csljson/);
  });

  test('doc-converter: converts Markdown to HTML, PDF, and DOCX', async ({ page }) => {
    await page.goto('/tools/doc-converter');
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Universal Document Converter (MD / HTML / DOCX / PDF)',
      }),
    ).toBeVisible();

    const output = page.locator('textarea[readonly]').first();

    // Markdown -> HTML
    await page.locator('main').getByRole('button', { name: 'Convert to HTML' }).click();
    await expect(output).toHaveValue(/<h1>Ogun Document Converter<\/h1>/, { timeout: 15_000 });
    await expect(output).toHaveValue(/<strong>Markdown<\/strong>/);

    // Markdown -> PDF
    const toGroup = page.getByRole('radiogroup', { name: 'To' });
    await toGroup.getByRole('radio', { name: 'PDF', exact: true }).click();
    await page.locator('main').getByRole('button', { name: 'Convert to PDF' }).click();
    await expect(output).toHaveValue(/Generated PDF binary/, { timeout: 15_000 });
    await expect(page.locator('main').getByRole('button', { name: 'Save', exact: true })).toBeVisible();

    // Markdown -> DOCX
    await toGroup.getByRole('radio', { name: 'DOCX', exact: true }).click();
    await page.locator('main').getByRole('button', { name: 'Convert to DOCX' }).click();
    await expect(output).toHaveValue(/Generated DOCX binary/, { timeout: 15_000 });

    await expectCliCommand(
      page,
      /\$ ogun doc convert input\.markdown --from markdown --to docx -o out\.docx/,
    );
  });
});
