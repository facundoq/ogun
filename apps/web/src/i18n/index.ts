import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { CATEGORY_LABELS, setToolSearchLocalizer } from '../registry/tools';
import enCommon from './locales/en/common.json';
import enPages from './locales/en/pages.json';
import enRegistry from './locales/en/registry.json';
import enUi from './locales/en/ui.json';
import enWorkflows from './locales/en/workflows.json';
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
type RegistryResource = typeof enRegistry;
type UiResource = typeof enUi;
type PagesResource = typeof enPages;
type WorkflowsResource = typeof enWorkflows;
type NamespaceName = 'common' | 'registry' | 'ui' | 'pages' | 'workflows';
type JsonLoader<T> = () => Promise<{ default: Partial<T> }>;

// Vite splits each non-English locale JSON into its own lazy chunk (100% offline, zero CDN)
const LOCALE_LOADERS: Record<NamespaceName, Record<string, JsonLoader<unknown>>> = {
  common: import.meta.glob<{ default: Partial<CommonResource> }>('./locales/*/common.json'),
  registry: import.meta.glob<{ default: Partial<RegistryResource> }>('./locales/*/registry.json'),
  ui: import.meta.glob<{ default: Partial<UiResource> }>('./locales/*/ui.json'),
  pages: import.meta.glob<{ default: Partial<PagesResource> }>('./locales/*/pages.json'),
  workflows: import.meta.glob<{ default: Partial<WorkflowsResource> }>(
    './locales/*/workflows.json',
  ),
};

const LOADED_NAMESPACES: Record<NamespaceName, Set<LocaleCode>> = {
  common: new Set([DEFAULT_LOCALE]),
  registry: new Set([DEFAULT_LOCALE]),
  ui: new Set([DEFAULT_LOCALE]),
  pages: new Set([DEFAULT_LOCALE]),
  workflows: new Set([DEFAULT_LOCALE]),
};

function getLoader(ns: NamespaceName, code: LocaleCode): JsonLoader<unknown> | null {
  return LOCALE_LOADERS[ns][`./locales/${code}/${ns}.json`] ?? null;
}

export function hasBundledLocalePack(code: LocaleCode): boolean {
  return code === DEFAULT_LOCALE || Boolean(getLoader('common', code));
}

export function hasBundledRegistryPack(code: LocaleCode): boolean {
  return code === DEFAULT_LOCALE || Boolean(getLoader('registry', code));
}

export function hasBundledUiPack(code: LocaleCode): boolean {
  return code === DEFAULT_LOCALE || Boolean(getLoader('ui', code));
}

export function hasBundledPagesPack(code: LocaleCode): boolean {
  return code === DEFAULT_LOCALE || Boolean(getLoader('pages', code));
}

export function hasBundledWorkflowsPack(code: LocaleCode): boolean {
  return code === DEFAULT_LOCALE || Boolean(getLoader('workflows', code));
}

export function applyDocumentLocale(code: LocaleCode): void {
  if (typeof document === 'undefined') return;
  const meta = getLocaleMeta(code);
  document.documentElement.lang = meta.code;
  document.documentElement.dir = meta.dir;
}

export async function loadLocaleResources(code: LocaleCode): Promise<void> {
  const namespaces: NamespaceName[] = ['common', 'registry', 'ui', 'pages', 'workflows'];
  const tasks: Promise<void>[] = [];

  for (const ns of namespaces) {
    if (LOADED_NAMESPACES[ns].has(code)) continue;
    const loader = getLoader(ns, code);
    if (!loader) continue;
    tasks.push(
      loader().then((mod) => {
        const data = (mod as { default?: unknown }).default ?? mod;
        i18n.addResourceBundle(code, ns, data as object, true, true);
        LOADED_NAMESPACES[ns].add(code);
      }),
    );
  }

  await Promise.all(tasks);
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

export function getLocalizedCategoryLabel(category: string, fallback: string): string {
  return i18n.t(`categories.${category}`, { ns: 'registry', defaultValue: fallback });
}

export function getLocalizedToolName(tool: { id: string; name: string }): string {
  return i18n.t(`tools.${tool.id}.name`, { ns: 'registry', defaultValue: tool.name });
}

export function getLocalizedToolDescription(tool: { id: string; description: string }): string {
  return i18n.t(`tools.${tool.id}.description`, {
    ns: 'registry',
    defaultValue: tool.description,
  });
}

setToolSearchLocalizer((tool) => ({
  name: getLocalizedToolName(tool),
  description: getLocalizedToolDescription(tool),
  categoryLabel: getLocalizedCategoryLabel(tool.category, CATEGORY_LABELS[tool.category]),
}));

void i18n.use(initReactI18next).init({
  resources: {
    en: {
      common: enCommon,
      registry: enRegistry,
      ui: enUi,
      pages: enPages,
      workflows: enWorkflows,
    },
  },
  lng: DEFAULT_LOCALE,
  fallbackLng: DEFAULT_LOCALE,
  defaultNS: 'common',
  ns: ['common', 'registry', 'ui', 'pages', 'workflows'],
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
