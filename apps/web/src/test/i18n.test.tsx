import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { ThemeProvider } from '../components/ui';
import {
  applyLocalePreference,
  detectSystemLocale,
  i18n,
  LOCALE_STORAGE_KEY,
  matchLocaleTag,
  PILOT_LOCALES,
  resolveEffectiveLocale,
  SUPPORTED_LOCALES,
} from '../i18n';
import HomePage from '../pages/HomePage';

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
