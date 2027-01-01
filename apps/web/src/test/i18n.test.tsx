import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { ThemeProvider } from '../components/ui';
import {
  applyLocalePreference,
  detectSystemLocale,
  getLocalizedToolName,
  hasBundledLocalePack,
  hasBundledPagesPack,
  hasBundledRegistryPack,
  hasBundledToolsPack,
  hasBundledUiPack,
  hasBundledWorkflowsPack,
  i18n,
  LOCALE_STORAGE_KEY,
  matchLocaleTag,
  PILOT_LOCALES,
  resolveEffectiveLocale,
  SUPPORTED_LOCALES,
  TOOL_DOMAINS,
} from '../i18n';
import HomePage from '../pages/HomePage';
import PrivacyPolicyPage from '../pages/PrivacyPolicyPage';
import WorkflowsPage from '../pages/WorkflowsPage';
import { getToolById, searchTools } from '../registry/tools';
import CryptoEncryptTool from '../tools/crypto-encrypt';

describe('i18n foundation (30 languages)', () => {
  afterEach(async () => {
    cleanup();
    localStorage.clear();
    await applyLocalePreference('en', { persist: false });
  });

  it('registers the 30 most used languages with exactly 3 RTL locales', () => {
    expect(SUPPORTED_LOCALES).toHaveLength(30);
    const codes = new Set(SUPPORTED_LOCALES.map((l) => l.code));
    expect(codes.size).toBe(30);
    const rtlCodes = SUPPORTED_LOCALES.filter((l) => l.dir === 'rtl').map((l) => l.code);
    expect(rtlCodes).toEqual(['ar', 'ur', 'fa']);
  });

  it('matches browser tags, script subtags, aliases, and falls back to English', () => {
    expect(matchLocaleTag('pt-BR')).toBe('pt-BR');
    expect(matchLocaleTag('pt-PT')).toBe('pt-BR');
    expect(matchLocaleTag('zh-Hant-HK')).toBe('zh-TW');
    expect(matchLocaleTag('zh-Hans-CN')).toBe('zh-CN');
    expect(matchLocaleTag('zh')).toBe('zh-CN');
    expect(matchLocaleTag('es-AR')).toBe('es');
    expect(matchLocaleTag('fil-PH')).toBe('tl');
    expect(matchLocaleTag('ar_EG')).toBe('ar');
    expect(matchLocaleTag('xx-ZZ')).toBeNull();

    expect(detectSystemLocale(['zz-ZZ', 'de-AT'])).toBe('de');
    expect(detectSystemLocale(['xx-YY'])).toBe('en');
    expect(resolveEffectiveLocale('ar', ['en-US'])).toBe('ar');
    expect(resolveEffectiveLocale('system', ['hi-IN'])).toBe('hi');
  });

  it('switches languages lazily, updates html lang/dir for RTL, and supports Arabic plural rules', async () => {
    for (const code of PILOT_LOCALES) {
      await applyLocalePreference(code, { persist: false });
      expect(document.documentElement.lang).toBe(code);
      expect(document.documentElement.dir).toBe(code === 'ar' ? 'rtl' : 'ltr');
    }

    await applyLocalePreference('ar', { persist: false });
    expect(i18n.t('pdfViewer.pagesCount', { count: 1 })).toBe('صفحة واحدة');
    expect(i18n.t('pdfViewer.pagesCount', { count: 2 })).toBe('صفحتان');
    expect(i18n.t('pdfViewer.pagesCount', { count: 5 })).toBe('5 صفحات');
    expect(i18n.t('pdfViewer.pagesCount', { count: 15 })).toBe('15 صفحة');
  });

  it('bundles common, registry, ui, pages, workflows, and all 8 tool domain packs for all 30 locales', () => {
    for (const locale of SUPPORTED_LOCALES) {
      expect(hasBundledLocalePack(locale.code), `missing common for ${locale.code}`).toBe(true);
      expect(hasBundledRegistryPack(locale.code), `missing registry for ${locale.code}`).toBe(true);
      expect(hasBundledUiPack(locale.code), `missing ui for ${locale.code}`).toBe(true);
      expect(hasBundledPagesPack(locale.code), `missing pages for ${locale.code}`).toBe(true);
      expect(hasBundledWorkflowsPack(locale.code), `missing workflows for ${locale.code}`).toBe(true);
      for (const domain of TOOL_DOMAINS) {
        expect(hasBundledToolsPack(domain, locale.code), `missing ${domain} for ${locale.code}`).toBe(true);
      }
    }
  });

  it('localizes /encrypt tool internals across non-English locales (es, ar)', async () => {
    await applyLocalePreference('es', { persist: false });
    const view = render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/encrypt']}>
          <CryptoEncryptTool />
        </MemoryRouter>
      </ThemeProvider>,
    );
    const esEncryptHeading = i18n.t('tools-crypto:cryptoEncrypt.optionsTitle');
    expect(esEncryptHeading).not.toBe('Encryption Options');
    expect(screen.getByText(esEncryptHeading)).toBeInTheDocument();
    view.unmount();

    await applyLocalePreference('ar', { persist: false });
    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/encrypt']}>
          <CryptoEncryptTool />
        </MemoryRouter>
      </ThemeProvider>,
    );
    const arEncryptHeading = i18n.t('tools-crypto:cryptoEncrypt.optionsTitle');
    expect(arEncryptHeading).not.toBe('Encryption Options');
    expect(screen.getByText(arEncryptHeading)).toBeInTheDocument();
  });

  it('localizes WorkflowsPage templates, buttons, tool names, and workflow plurals', async () => {
    await applyLocalePreference('ar', { persist: false });
    expect(i18n.t('workflows:stepsCount', { count: 1 })).not.toBe(
      i18n.t('workflows:stepsCount', { count: 5 }),
    );
    expect(i18n.t('workflows:stepsCount', { count: 2 })).not.toBe(
      i18n.t('workflows:stepsCount', { count: 5 }),
    );

    await applyLocalePreference('es', { persist: false });
    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/workflows']}>
          <WorkflowsPage />
        </MemoryRouter>
      </ThemeProvider>,
    );

    const esTplName = i18n.t('workflows:templates.tpl-photo-privacy-webp.name');
    expect(esTplName).not.toBe('Photo Privacy & Web Optimize');
    expect(screen.getByText(esTplName)).toBeInTheDocument();

    const saveLabel = i18n.t('workflows:saveLocally');
    expect(saveLabel).not.toBe('Save Locally');
    expect(screen.getByRole('button', { name: saveLabel })).toBeInTheDocument();

    // Opening a template shows localized tool names in the pipeline steps
    fireEvent.click(screen.getByText(esTplName));
    const exifTool = getToolById('img-exif');
    const esExifName = getLocalizedToolName(exifTool);
    expect(esExifName).not.toBe(exifTool.name);
    await waitFor(() => {
      expect(screen.getAllByText(esExifName).length).toBeGreaterThan(0);
    });
  });

  it('shows the English-binding notice on PrivacyPolicyPage only for non-English locales', async () => {
    const view = render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/privacy']}>
          <PrivacyPolicyPage />
        </MemoryRouter>
      </ThemeProvider>,
    );
    expect(screen.queryByRole('note')).toBeNull();
    view.unmount();

    await applyLocalePreference('es', { persist: false });
    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/privacy']}>
          <PrivacyPolicyPage />
        </MemoryRouter>
      </ThemeProvider>,
    );
    expect(screen.getByRole('note')).toHaveTextContent(/versión en inglés/i);
  });

  it('sets RTL for ar/ur/fa, supports Russian plurals, and powers multilingual tool search', async () => {
    for (const rtl of ['ar', 'ur', 'fa'] as const) {
      await applyLocalePreference(rtl, { persist: false });
      expect(document.documentElement.dir).toBe('rtl');
      expect(document.documentElement.lang).toBe(rtl);
    }

    await applyLocalePreference('ru', { persist: false });
    expect(document.documentElement.dir).toBe('ltr');
    expect(i18n.t('pdfViewer.pagesCount', { count: 1 })).not.toBe(
      i18n.t('pdfViewer.pagesCount', { count: 5 }),
    );
    expect(i18n.t('pdfViewer.pagesCount', { count: 3 })).not.toBe(
      i18n.t('pdfViewer.pagesCount', { count: 5 }),
    );

    // Multilingual search matches localized names/descriptions AND canonical English paths/names
    await applyLocalePreference('es', { persist: false });
    const hashTool = getToolById('crypto-hash');
    const esHashName = getLocalizedToolName(hashTool);
    expect(esHashName).not.toBe(hashTool.name);
    expect(searchTools(esHashName.split(' ')[0]).map((t) => t.id)).toContain('crypto-hash');
    expect(searchTools('/hash').map((t) => t.id)).toContain('crypto-hash');
    expect(searchTools('Hash').map((t) => t.id)).toContain('crypto-hash');

    await applyLocalePreference('ja', { persist: false });
    const jaPdfMerge = getLocalizedToolName(getToolById('pdf-merge'));
    expect(jaPdfMerge).not.toBe('PDF Merge');
    expect(searchTools(jaPdfMerge).map((t) => t.id)).toContain('pdf-merge');
    expect(searchTools('/pdf-merge').map((t) => t.id)).toContain('pdf-merge');
  });

  it('lets users change language from the Config panel and persists the selection', async () => {
    render(
      <ThemeProvider>
        <MemoryRouter>
          <HomePage />
        </MemoryRouter>
      </ThemeProvider>,
    );

    const header = screen.getByRole('banner');
    fireEvent.click(within(header).getByRole('button', { name: 'Configuration' }));
    const configPanel = screen.getByRole('region', { name: 'Configuration' });
    const langSelect = within(configPanel).getByRole('combobox', { name: 'Interface language' });

    // All 30 languages plus "System" option are available
    expect(langSelect.querySelectorAll('option')).toHaveLength(31);

    fireEvent.change(langSelect, { target: { value: 'es' } });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Suelta o pega cualquier cosa' })).toBeInTheDocument();
    });
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('es');
    expect(document.documentElement.lang).toBe('es');
    expect(document.documentElement.dir).toBe('ltr');

    fireEvent.change(langSelect, { target: { value: 'ar' } });
    await waitFor(() => {
      expect(document.documentElement.lang).toBe('ar');
      expect(document.documentElement.dir).toBe('rtl');
      expect(screen.getByRole('heading', { name: 'أسقط أو الصق أي شيء' })).toBeInTheDocument();
    });
  });
});
