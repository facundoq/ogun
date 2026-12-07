import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { expectCliCommand } from './helpers';

test.describe('Documents & Citations Tools', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  test('doc-data-converter: converts CSV to JSON, YAML, and XLSX', async ({ page }) => {
    await page.goto('/csv');
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Structured Data Converter (CSV / JSON / YAML / XLSX)',
      }),
    ).toBeVisible();

    const output = page.locator('textarea[readonly]').first();

    // CSV -> JSON auto-converts live
    await expect(output).toHaveValue(/"Ada Lovelace"/, { timeout: 15_000 });

    // CSV -> YAML auto-converts live
    const toGroup = page.getByRole('radiogroup', { name: 'To Format' });
    await toGroup.getByRole('radio', { name: 'YAML', exact: true }).click();
    await expect(output).toHaveValue(/Ada Lovelace/, { timeout: 10_000 });

    // CSV -> XLSX binary generation auto-converts live
    await toGroup.getByRole('radio', { name: 'XLSX', exact: true }).click();
    await expect(output).toHaveValue(/Generated Excel spreadsheet/, { timeout: 10_000 });
    await expect(page.locator('main').getByRole('button', { name: 'Save', exact: true })).toBeVisible();

    await expectCliCommand(page, /\$ ogun doc data input\.csv --from csv --to xlsx -o output\.xlsx/);
  });

  test('doc-bibtex: live-cleans, sorts, and validates BibTeX on input change', async ({
    page,
  }) => {
    await page.goto('/bibtex');
    await expect(
      page.getByRole('heading', { level: 1, name: 'BibTeX Cleaner & Validator' }),
    ).toBeVisible();

    const input = page.locator('main textarea:not([readonly])').first();
    const output = page.locator('main textarea[readonly]').first();

    // Auto-cleans & sorts default BibTeX without pressing a button
    await expect(output).toHaveValue(/@book\{knuth1968[\s\S]*@article\{turing1950/, {
      timeout: 15_000,
    });

    // Editing input live-updates cleaned output automatically
    await input.fill(
      '@misc{zeta2026,\n  author = {Ada},\n  title = {Zeta},\n  year = {2026}\n}\n@misc{alpha2025,\n  author = {Alan},\n  title = {Alpha},\n  year = {2025}\n}',
    );
    await expect(output).toHaveValue(/@misc\{alpha2025[\s\S]*@misc\{zeta2026/, {
      timeout: 10_000,
    });
    await expectCliCommand(page, /\$ ogun doc bibtex refs\.bib --sort --dedupe/);
  });

  test('doc-citations: live-converts BibTeX to APA, Chicago, IEEE, MLA, RIS, and CSL-JSON (one-way styles)', async ({
    page,
  }) => {
    await page.goto('/cite');
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Citation Converter (APA, Chicago, IEEE, MLA, RIS & CSL)',
      }),
    ).toBeVisible();

    const fromGroup = page.getByRole('radiogroup', { name: 'From' });
    const toGroup = page.getByRole('radiogroup', { name: 'To' });
    const output = page.locator('main textarea[readonly]').first();

    // APA/Chicago/IEEE are output-only (not present in From)
    await expect(fromGroup.getByRole('radio', { name: 'APA', exact: true })).toHaveCount(0);
    await expect(fromGroup.getByRole('radio', { name: 'IEEE', exact: true })).toHaveCount(0);
    await expect(fromGroup.getByRole('radio', { name: 'Chicago', exact: true })).toHaveCount(0);

    // Default To = APA
    await expect(output).toHaveValue(/Turing, A\. \(1950\)/, { timeout: 15_000 });
    await expect(output).toHaveValue(/Knuth, D\. E\. \(1968\)/);

    // Switch To -> Chicago
    await toGroup.getByRole('radio', { name: 'Chicago', exact: true }).click();
    await expect(output).toHaveValue(/Turing, Alan\. 1950\./, { timeout: 10_000 });

    // Switch To -> IEEE
    await toGroup.getByRole('radio', { name: 'IEEE', exact: true }).click();
    await expect(output).toHaveValue(/\[1\] A\. Turing/, { timeout: 10_000 });

    // Switch To -> MLA
    await toGroup.getByRole('radio', { name: 'MLA', exact: true }).click();
    await expect(output).toHaveValue(/Knuth, Donald E\..*1968\./, { timeout: 10_000 });

    // Switch To -> RIS & CSL-JSON
    await toGroup.getByRole('radio', { name: 'RIS', exact: true }).click();
    await expect(output).toHaveValue(/TY {2}-[\s\S]*ER {2}-/, { timeout: 10_000 });

    await toGroup.getByRole('radio', { name: 'CSL-JSON', exact: true }).click();
    await expect(output).toHaveValue(/^\s*\[/, { timeout: 10_000 });

    await expectCliCommand(page, /\$ ogun doc cite refs\.bib --from bibtex --to csljson/);
  });

  test('doc-converter: converts Markdown to HTML, PDF, and DOCX', async ({ page }) => {
    await page.goto('/doc');
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Universal Document Converter (MD / HTML / DOCX / PDF)',
      }),
    ).toBeVisible();

    const output = page.locator('textarea[readonly]').first();

    // Markdown -> HTML auto-converts live
    await expect(output).toHaveValue(/<h1>Ogun Document Converter<\/h1>/, { timeout: 15_000 });
    await expect(output).toHaveValue(/<strong>Markdown<\/strong>/);

    // Markdown -> PDF auto-converts live
    const toGroup = page.getByRole('radiogroup', { name: 'To' });
    await toGroup.getByRole('radio', { name: 'PDF', exact: true }).click();
    await expect(output).toHaveValue(/Generated PDF binary/, { timeout: 15_000 });
    await expect(page.locator('main').getByRole('button', { name: 'Save', exact: true })).toBeVisible();

    // Markdown -> DOCX auto-converts live (with Spanish accents)
    await page
      .locator('main textarea:not([readonly])')
      .first()
      .fill('# ¡Informe de España!\n\nLa **acción** rápida y el *año* del pingüino.');
    await toGroup.getByRole('radio', { name: 'DOCX', exact: true }).click();
    await expect(output).toHaveValue(/Generated DOCX binary/, { timeout: 15_000 });
    const [docxDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('main').getByRole('button', { name: 'Save', exact: true }).click(),
    ]);
    const docxPath = await docxDownload.path();
    expect(docxPath).not.toBeNull();
    const docxBytes = readFileSync(docxPath!);

    // DOCX -> PDF preserves Spanish accents via WinAnsiEncoding and respects source filename
    const fromGroup = page.getByRole('radiogroup', { name: 'From' });
    await fromGroup.getByRole('radio', { name: 'DOCX', exact: true }).click();
    await toGroup.getByRole('radio', { name: 'PDF', exact: true }).click();
    await page.locator('input[type="file"]').setInputFiles({
      name: 'informe.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: docxBytes,
    });
    await expect(output).toHaveValue(/Generated PDF binary/, { timeout: 15_000 });
    const [pdfDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('main').getByRole('button', { name: 'Save', exact: true }).click(),
    ]);
    expect(pdfDownload.suggestedFilename()).toBe('informe.pdf');
    const pdfPath = await pdfDownload.path();
    expect(pdfPath).not.toBeNull();
    const pdfRaw = readFileSync(pdfPath!).toString('latin1');
    expect(pdfRaw).toContain('/Encoding /WinAnsiEncoding');
    expect(pdfRaw).toContain('Espa\\361a');
    expect(pdfRaw).toContain('acci\\363n');
    expect(pdfRaw).toContain('ping\\374ino');
    expect(pdfRaw).not.toContain('Espa?a');

    await expectCliCommand(
      page,
      /\$ ogun doc convert input\.docx --from docx --to pdf -o out\.pdf/,
    );
  });
});
