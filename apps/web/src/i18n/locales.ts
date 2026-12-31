export type LocaleDirection = 'ltr' | 'rtl';

export interface LocaleMeta {
  code: LocaleCode;
  nativeName: string;
  englishName: string;
  dir: LocaleDirection;
  aliases?: readonly string[];
}

export const LOCALE_STORAGE_KEY = 'ogun-locale';
export const DEFAULT_LOCALE: LocaleCode = 'en';

export const SUPPORTED_LOCALES = [
  { code: 'en', nativeName: 'English', englishName: 'English', dir: 'ltr' },
  {
    code: 'zh-CN',
    nativeName: '中文（简体）',
    englishName: 'Chinese (Simplified)',
    dir: 'ltr',
    aliases: ['zh', 'zh-hans', 'zh-sg'],
  },
  { code: 'hi', nativeName: 'हिन्दी', englishName: 'Hindi', dir: 'ltr' },
  { code: 'es', nativeName: 'Español', englishName: 'Spanish', dir: 'ltr' },
  { code: 'fr', nativeName: 'Français', englishName: 'French', dir: 'ltr' },
  { code: 'ar', nativeName: 'العربية', englishName: 'Arabic', dir: 'rtl' },
  { code: 'bn', nativeName: 'বাংলা', englishName: 'Bengali', dir: 'ltr' },
  {
    code: 'pt-BR',
    nativeName: 'Português (Brasil)',
    englishName: 'Portuguese (Brazil)',
    dir: 'ltr',
    aliases: ['pt', 'pt-pt'],
  },
  { code: 'ru', nativeName: 'Русский', englishName: 'Russian', dir: 'ltr' },
  { code: 'ur', nativeName: 'اردو', englishName: 'Urdu', dir: 'rtl' },
  {
    code: 'id',
    nativeName: 'Bahasa Indonesia',
    englishName: 'Indonesian',
    dir: 'ltr',
    aliases: ['in'],
  },
  { code: 'de', nativeName: 'Deutsch', englishName: 'German', dir: 'ltr' },
  { code: 'ja', nativeName: '日本語', englishName: 'Japanese', dir: 'ltr' },
  { code: 'sw', nativeName: 'Kiswahili', englishName: 'Swahili', dir: 'ltr' },
  { code: 'mr', nativeName: 'मराठी', englishName: 'Marathi', dir: 'ltr' },
  { code: 'te', nativeName: 'తెలుగు', englishName: 'Telugu', dir: 'ltr' },
  { code: 'tr', nativeName: 'Türkçe', englishName: 'Turkish', dir: 'ltr' },
  { code: 'ta', nativeName: 'தமிழ்', englishName: 'Tamil', dir: 'ltr' },
  {
    code: 'zh-TW',
    nativeName: '中文（繁體）',
    englishName: 'Chinese (Traditional)',
    dir: 'ltr',
    aliases: ['zh-hant', 'zh-hk', 'zh-mo'],
  },
  { code: 'vi', nativeName: 'Tiếng Việt', englishName: 'Vietnamese', dir: 'ltr' },
  { code: 'ko', nativeName: '한국어', englishName: 'Korean', dir: 'ltr' },
  { code: 'fa', nativeName: 'فارسی', englishName: 'Persian (Farsi)', dir: 'rtl' },
  { code: 'it', nativeName: 'Italiano', englishName: 'Italian', dir: 'ltr' },
  { code: 'pl', nativeName: 'Polski', englishName: 'Polish', dir: 'ltr' },
  { code: 'uk', nativeName: 'Українська', englishName: 'Ukrainian', dir: 'ltr' },
  { code: 'th', nativeName: 'ไทย', englishName: 'Thai', dir: 'ltr' },
  { code: 'gu', nativeName: 'ગુજરાતી', englishName: 'Gujarati', dir: 'ltr' },
  { code: 'kn', nativeName: 'ಕನ್ನಡ', englishName: 'Kannada', dir: 'ltr' },
  { code: 'nl', nativeName: 'Nederlands', englishName: 'Dutch', dir: 'ltr' },
  {
    code: 'tl',
    nativeName: 'Tagalog',
    englishName: 'Filipino / Tagalog',
    dir: 'ltr',
    aliases: ['fil'],
  },
] as const;

export type LocaleCode = (typeof SUPPORTED_LOCALES)[number]['code'];
export type LocalePreference = 'system' | LocaleCode;

export const PILOT_LOCALES: readonly LocaleCode[] = ['en', 'es', 'ar', 'zh-CN', 'hi', 'de'];

const LOCALE_BY_CODE = new Map<string, LocaleMeta>(
  SUPPORTED_LOCALES.map((meta) => [meta.code.toLowerCase(), meta]),
);

const ALIAS_TO_CODE = new Map<string, LocaleCode>();
for (const meta of SUPPORTED_LOCALES) {
  ALIAS_TO_CODE.set(meta.code.toLowerCase(), meta.code);
  if ('aliases' in meta && meta.aliases) {
    for (const alias of meta.aliases) {
      ALIAS_TO_CODE.set(alias.toLowerCase(), meta.code);
    }
  }
}

export function isSupportedLocale(value: string | null | undefined): value is LocaleCode {
  if (!value) return false;
  return LOCALE_BY_CODE.has(value.toLowerCase());
}

export function getLocaleMeta(code: LocaleCode): LocaleMeta {
  return LOCALE_BY_CODE.get(code.toLowerCase()) ?? SUPPORTED_LOCALES[0];
}

export function matchLocaleTag(rawTag: string): LocaleCode | null {
  const normalized = rawTag.trim().replace(/_/g, '-').toLowerCase();
  if (!normalized) return null;

  const exact = ALIAS_TO_CODE.get(normalized);
  if (exact) return exact;

  // Handle script subtags like zh-Hant-TW or zh-Hans-CN before base fallback
  const parts = normalized.split('-');
  if (parts.length >= 2) {
    const langScript = `${parts[0]}-${parts[1]}`;
    const byScript = ALIAS_TO_CODE.get(langScript);
    if (byScript) return byScript;
  }

  const base = parts[0];
  return ALIAS_TO_CODE.get(base) ?? null;
}

export function detectSystemLocale(preferredLanguages?: readonly string[]): LocaleCode {
  const langs =
    preferredLanguages ??
    (typeof navigator !== 'undefined'
      ? navigator.languages && navigator.languages.length > 0
        ? navigator.languages
        : navigator.language
          ? [navigator.language]
          : []
      : []);

  for (const tag of langs) {
    const matched = matchLocaleTag(tag);
    if (matched) return matched;
  }
  return DEFAULT_LOCALE;
}

export function readStoredLocalePreference(): LocalePreference {
  try {
    const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
    if (!saved || saved === 'system') return 'system';
    const matched = matchLocaleTag(saved);
    if (matched) return matched;
  } catch {
    // ignore storage errors
  }
  return 'system';
}

export function resolveEffectiveLocale(
  preference: LocalePreference,
  preferredLanguages?: readonly string[],
): LocaleCode {
  if (preference !== 'system') return preference;
  return detectSystemLocale(preferredLanguages);
}
