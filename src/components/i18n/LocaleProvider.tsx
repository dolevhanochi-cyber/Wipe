import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocales } from 'expo-localization';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { I18nManager, Platform } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { i18n } from '@/i18n';
import {
  directionFor,
  LOCALE_STORAGE_KEY,
  parseLocaleChoice,
  resolveLocale,
  type AppLocale,
  type LocaleChoice,
} from '@/i18n/locale';
import { saveProfileLocale } from '@/lib/profile';

type LocaleValue = {
  ready: boolean;
  locale: AppLocale;
  choice: LocaleChoice;
  setChoice: (choice: LocaleChoice) => Promise<void>;
};

const LocaleContext = createContext<LocaleValue | null>(null);

export function LocaleProvider({ children }: { children: ReactNode }) {
  const { session, profile } = useAuth();
  const device = getLocales()[0]?.languageCode ?? null;
  const [stored, setStored] = useState<LocaleChoice>('auto');
  const [override, setOverride] = useState<LocaleChoice | null>(null);
  const [ready, setReady] = useState(false);
  const server = profile?.locale === 'he' || profile?.locale === 'en' ? profile.locale : null;
  const choice = override ?? (stored === 'auto' ? (server ?? 'auto') : stored);
  const locale = resolveLocale(choice, device);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(LOCALE_STORAGE_KEY)
      .then((stored) => {
        if (!active) return;
        setStored(parseLocaleChoice(stored));
        setReady(true);
      })
      .catch(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    void i18n.changeLanguage(locale);
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.documentElement.lang = locale;
      document.documentElement.dir = directionFor(locale);
    }
    if (!ready) return;
    const rtl = locale === 'he';
    if (I18nManager.isRTL !== rtl) {
      I18nManager.allowRTL(true);
      I18nManager.forceRTL(rtl);
    }
  }, [locale, ready]);

  async function setChoice(next: LocaleChoice) {
    setOverride(next);
    setStored(next);
    await AsyncStorage.setItem(LOCALE_STORAGE_KEY, next);
    const userId = session?.user.id;
    if (userId) await saveProfileLocale(userId, next);
  }

  const value = { ready, locale, choice, setChoice };

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleValue {
  const value = useContext(LocaleContext);
  if (!value) {
    return {
      ready: true,
      locale: 'he',
      choice: 'auto',
      setChoice: async () => undefined,
    };
  }
  return value;
}
