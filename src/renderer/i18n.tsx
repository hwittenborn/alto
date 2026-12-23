import {
  DEFAULT_LOCALE,
  type LanguagePreference,
  type Locale,
  type MessageKey,
  resolveLocale,
  t as translate,
} from '@alto/core';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { host } from './ui';

export type TranslateFn = (key: MessageKey, params?: Record<string, string | number>) => string;

export interface I18nContextValue {
  locale: Locale;
  language: LanguagePreference;
  setLanguage: (language: LanguagePreference) => Promise<void>;
  t: TranslateFn;
}

const initialLocale = () => {
  if (typeof navigator === 'undefined') return DEFAULT_LOCALE;
  const list = navigator.languages?.length ? navigator.languages : [navigator.language];
  return resolveLocale('system', list);
};

export const I18nContext = createContext<I18nContextValue>({
  locale: DEFAULT_LOCALE,
  language: 'system',
  setLanguage: async () => {},
  t: (key, params) => translate(DEFAULT_LOCALE, key, params),
});

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<LanguagePreference>('system');
  const [locale, setLocale] = useState<Locale>(initialLocale);

  useEffect(() => {
    let active = true;
    void host.info().then((info) => {
      if (!active) return;
      setLanguageState(info.language);
      setLocale(info.locale);
    });
    const unsubscribe = window.electronAPI.onLocaleChanged((info) => {
      setLanguageState(info.language);
      setLocale(info.locale);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const setLanguage = useCallback(async (next: LanguagePreference) => {
    const info = await host.setLanguage(next);
    setLanguageState(info.language);
    setLocale(info.locale);
  }, []);

  const t = useCallback<TranslateFn>((key, params) => translate(locale, key, params), [locale]);

  const value = useMemo<I18nContextValue>(
    () => ({ locale, language, setLanguage, t }),
    [locale, language, setLanguage, t],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
