import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import en from '@/i18n/en.json';
import he from '@/i18n/he.json';

void i18n.use(initReactI18next).init({
  resources: {
    he: { translation: he },
    en: { translation: en },
  },
  lng: 'he',
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
  returnNull: false,
});

export { i18n };

export function t(key: string, options?: object): string {
  const value = options ? i18n.t(key, options as never) : i18n.t(key);
  return typeof value === 'string' ? value : key;
}
