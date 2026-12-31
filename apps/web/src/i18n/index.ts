import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import enCommon from './locales/en/common.json';
import {
  DEFAULT_LOCALE,
  getLocaleMeta,
  LOCALE_STORAGE_KEY,
  readStoredLocalePreference,
  resolveEffectiveLocale,
  type LocaleCode,
  type LocalePreference,
} from './locales';

type CommonResource = typeof enCommon;
type LocaleLoader = () => Promise<{ default: Partial<CommonResource> }>;

// Vite splits each non-English locale JSON into its own lazy chunk (100% offline, zero CDN)
const LOCALE_COMMON_LOADERS = import.meta.glob<{ default: Partial<CommonResource> }>(
  './locales/*/common.json',
);

const LOADED_LOCALES = new Set<LocaleCode>([DEFAULT_LOCALE]);

function getCommonLoader(code: LocaleCode): LocaleLoader | null {
  const path = `./locales/${code}/common.json`;
  return LOCALE_COMMON_LOADERS[path] ?? null;
}

export function hasBundledLocalePack(code: LocaleCode): boolean {
  return code === DEFAULT_LOCALE || Boolean(getCommonLoader(code));
}

export function applyDocumentLocale(code: LocaleCode): void {
  if (typeof document === 'undefined') return;
  const meta = getLocaleMeta(code);
  document.documentElement.lang = meta.code;
  document.documentElement.dir = meta.dir;
}

export async function loadLocaleResources(code: LocaleCode): Promise<void> {
  if (LOADED_LOCALES.has(code)) return;
  const loader = getCommonLoader(code);
  if (!loader) return;
  const mod = await loader();
  const data = mod.default ?? (mod as unknown as Partial<CommonResource>);
  i18n.addResourceBundle(code, 'common', data, true, true);
  LOADED_LOCALES.add(code);
}

export async function applyLocalePreference(
  preference: LocalePreference,
  options?: { persist?: boolean },
): Promise<LocaleCode> {
  const effective = resolveEffectiveLocale(preference);
  if (options?.persist !== false) {
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, preference);
    } catch {
      // ignore storage errors
    }
  }
  await loadLocaleResources(effective);
  if (i18n.language !== effective) {
    await i18n.changeLanguage(effective);
  }
  applyDocumentLocale(effective);
  return effective;
}

void i18n.use(initReactI18next).init({
  resources: {
    en: { common: enCommon },
  },
  lng: DEFAULT_LOCALE,
  fallbackLng: DEFAULT_LOCALE,
  defaultNS: 'common',
  ns: ['common'],
  interpolation: {
    escapeValue: false,
  },
  returnNull: false,
});

// Synchronously initialize direction/language from stored preference when running in a browser
if (typeof window !== 'undefined' && import.meta.env?.MODE !== 'test') {
  const initialPref = readStoredLocalePreference();
  const initialEffective = resolveEffectiveLocale(initialPref);
  applyDocumentLocale(initialEffective);
  if (initialEffective !== DEFAULT_LOCALE) {
    void applyLocalePreference(initialPref, { persist: false });
  }
}

export { i18n };
export * from './locales';
