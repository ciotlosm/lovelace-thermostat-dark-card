/**
 * i18n system — one JSON file per language in ./languages/
 *
 * To add a new language:
 * 1. Copy languages/en.json to languages/<your-locale>.json (e.g. fr.json, de.json)
 * 2. Translate all values (keep keys unchanged)
 * 3. Rebuild — the new language is auto-discovered at compile time
 */

/**
 * The language the card's own strings are rendered in.
 *
 * The card picker entry is built while this module loads, before Home
 * Assistant has handed the card a `hass` object, so the browser language is
 * the best guess at that point. As soon as the card receives a `hass` object,
 * the language Home Assistant reports wins: that is the language of the
 * dashboard, which does not have to be the browser's.
 */
function detectLanguage(): string {
  if (typeof document !== 'undefined' && document.documentElement.lang) {
    return document.documentElement.lang;
  }
  if (typeof navigator !== 'undefined' && navigator.language) {
    return navigator.language;
  }
  return 'en';
}

let currentLanguage = detectLanguage();

/**
 * Set the language Home Assistant reports for the dashboard.
 *
 * Ignores an empty value, so a frontend that does not report a language keeps
 * the browser's one.
 */
export function setLanguage(language: string | undefined): void {
  if (language) currentLanguage = language;
}

// Vite glob import — auto-discovers all JSON files in languages/ at build time
const languageModules = import.meta.glob('./languages/*.json', { eager: true }) as Record<
  string,
  { default: Record<string, string> }
>;

// Build the language map: { "en": {...}, "zh-Hant": {...}, ... }
const languages: Record<string, Record<string, string>> = {};
for (const [path, module] of Object.entries(languageModules)) {
  // Extract locale from path: "./languages/zh-Hant.json" → "zh-Hant"
  const locale = path.replace('./languages/', '').replace('.json', '');
  languages[locale] = module.default;
}

// The Chinese locales, mapped the way Home Assistant maps them: zh-CN, zh-SG
// and zh-MY are Simplified, zh-TW, zh-HK and zh-MO are Traditional, and a bare
// "zh" is Traditional there as well.
//
// See home-assistant/frontend: src/util/common-translation.ts
const CHINESE_LOCALES: Record<string, string> = {
  'zh-Hans': 'zh-Hans',
  'zh-CN': 'zh-Hans',
  'zh-SG': 'zh-Hans',
  'zh-MY': 'zh-Hans',
  'zh-Hant': 'zh-Hant',
  'zh-TW': 'zh-Hant',
  'zh-HK': 'zh-Hant',
  'zh-MO': 'zh-Hant',
  zh: 'zh-Hant',
};
for (const [locale, script] of Object.entries(CHINESE_LOCALES)) {
  const translations = languages[script];
  if (translations) languages[locale] = translations;
}

// A browser is not required to report a language with a specific casing, so
// the lookup tries the lowercase spelling of the locale as well.
const languagesLower = new Map(
  Object.entries(languages).map(([locale, strings]) => [locale.toLowerCase(), strings]),
);

/**
 * Get a localized string. Falls back to English if the language is not supported.
 */
export function localize(key: string, language?: string): string {
  const lang = language ?? currentLanguage;
  const translations =
    languages[lang] ??
    languagesLower.get(lang.toLowerCase()) ??
    languagesLower.get(lang.split('-')[0].toLowerCase()) ??
    languages['en'];
  return translations?.[key] ?? languages['en']?.[key] ?? key;
}
