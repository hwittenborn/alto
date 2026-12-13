import { en } from './en.ts';
import { es } from './es.ts';
import { fr } from './fr.ts';
import { ptBR } from './pt-BR.ts';

export const SUPPORTED_LOCALES = ['en', 'pt-BR', 'es', 'fr'] as const;

export type Locale = (typeof SUPPORTED_LOCALES)[number];
export type LanguagePreference = 'system' | Locale;

export const DEFAULT_LOCALE: Locale = 'en';

export const LOCALE_LABELS: Record<Locale, string> = {
  en: 'English',
  'pt-BR': 'Português (Brasil)',
  es: 'Español',
  fr: 'Français',
};

export type MessageKey = keyof typeof en;
export type Messages = Record<MessageKey, string>;

const CATALOGS: Record<Locale, Messages> = {
  en,
  'pt-BR': ptBR,
  es,
  fr,
};

export function isSupportedLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

export function isLanguagePreference(value: unknown): value is LanguagePreference {
  return value === 'system' || isSupportedLocale(value);
}

/**
 * Match a POSIX or BCP-47 locale tag (e.g. `pt_BR.UTF-8`, `es-MX`, `fr_FR@euro`)
 * to a supported locale, or `null` if none matches.
 */
export function matchLocale(tag: string): Locale | null {
  const cleaned = tag
    .trim()
    .replace(/\.[^@]+/, '')
    .replace(/@.+/, '')
    .replace(/_/g, '-')
    .toLowerCase();
  if (!cleaned || cleaned === 'c' || cleaned === 'posix') return null;

  for (const locale of SUPPORTED_LOCALES) {
    if (locale.toLowerCase() === cleaned) return locale;
  }

  const base = cleaned.split('-')[0];
  switch (base) {
    case 'pt':
      return 'pt-BR';
    case 'es':
      return 'es';
    case 'fr':
      return 'fr';
    case 'en':
      return 'en';
    default:
      return null;
  }
}

/**
 * Resolve the effective locale from a user preference and candidate system locales,
 * falling back to English (`en`) when no system locale matches.
 */
export function resolveLocale(
  preferred: LanguagePreference | string | null | undefined,
  systemLocales?: readonly string[] | string,
): Locale {
  if (isSupportedLocale(preferred)) return preferred;

  const candidates =
    systemLocales === undefined
      ? [Intl.DateTimeFormat().resolvedOptions().locale]
      : typeof systemLocales === 'string'
        ? [systemLocales]
        : systemLocales;

  for (const candidate of candidates) {
    if (!candidate) continue;
    const matched = matchLocale(candidate);
    if (matched) return matched;
  }
  return DEFAULT_LOCALE;
}

/** Format a localized message with optional `{placeholder}` interpolation. */
export function t(locale: Locale, key: MessageKey, params?: Record<string, string | number>): string {
  const template = CATALOGS[locale]?.[key] ?? en[key];
  if (!params) return template;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (full, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : full,
  );
}

export { en, es, fr, ptBR };
