export type LocaleChoice = 'auto' | 'he' | 'en';
export type AppLocale = 'he' | 'en';

export const LOCALE_STORAGE_KEY = 'wipe.locale';

export function localeFromDevice(languageCode: string | null | undefined): AppLocale {
  const code = (languageCode ?? '').toLowerCase();
  if (code === 'he' || code === 'iw' || code.startsWith('he-') || code.startsWith('iw-')) {
    return 'he';
  }
  return 'en';
}

export function parseLocaleChoice(value: string | null | undefined): LocaleChoice {
  if (value === 'he' || value === 'en' || value === 'auto') return value;
  return 'auto';
}

export function resolveLocale(
  choice: LocaleChoice,
  deviceLanguage: string | null | undefined,
): AppLocale {
  if (choice === 'he' || choice === 'en') return choice;
  return localeFromDevice(deviceLanguage);
}

export function directionFor(locale: AppLocale): 'rtl' | 'ltr' {
  return locale === 'he' ? 'rtl' : 'ltr';
}
