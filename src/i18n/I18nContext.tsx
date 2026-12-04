import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import enMessages from './messages/en.json';
import frMessages from './messages/fr.json';
import arMessages from './messages/ar.json';
import type { Locale } from '../types/database';

type Messages = typeof enMessages;

const MESSAGE_MAP: Record<Locale, Messages> = {
  en: enMessages,
  fr: frMessages,
  ar: arMessages,
};

interface I18nContextValue {
  locale: Locale;
  dir: 'ltr' | 'rtl';
  setLocale: (next: Locale) => void;
  t: (path: string) => string;
}

const I18nContext = createContext<I18nContextValue | undefined>(undefined);

function resolvePath(obj: Record<string, unknown>, path: string): string {
  const parts = path.split('.');
  let current: unknown = obj;
  for (const part of parts) {
    if (current && typeof current === 'object' && part in current) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return path;
    }
  }
  return typeof current === 'string' ? current : path;
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  // Arabic is the default language with full RTL support per Sadaqati platform specification
  const [locale, setLocaleState] = useState<Locale>(() => {
    try {
      const saved = window.localStorage.getItem('sadaqati_locale');
      return saved === 'en' || saved === 'fr' || saved === 'ar' ? saved : 'ar';
    } catch {
      return 'ar';
    }
  });

  const dir: 'ltr' | 'rtl' = locale === 'ar' ? 'rtl' : 'ltr';

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = dir;
    try {
      window.localStorage.setItem('sadaqati_locale', locale);
    } catch {
      // Ignore storage errors
    }
  }, [locale, dir]);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
  }, []);

  const t = useCallback(
    (path: string): string => {
      return resolvePath(MESSAGE_MAP[locale] as unknown as Record<string, unknown>, path);
    },
    [locale]
  );

  return (
    <I18nContext.Provider value={{ locale, dir, setLocale, t }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within I18nProvider');
  }
  return ctx;
}
