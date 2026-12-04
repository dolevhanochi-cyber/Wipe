import { localeFromDevice, resolveLocale } from './locale';

describe('language choice', () => {
  test('Hebrew and the old iw code stay RTL, everything else is English', () => {
    expect(localeFromDevice('he')).toBe('he');
    expect(localeFromDevice('iw')).toBe('he');
    expect(localeFromDevice('he-IL')).toBe('he');
    expect(localeFromDevice('en')).toBe('en');
    expect(localeFromDevice('fr')).toBe('en');
    expect(localeFromDevice(null)).toBe('en');
  });

  test('a manual choice wins over the device, and auto follows the device', () => {
    expect(resolveLocale('en', 'he')).toBe('en');
    expect(resolveLocale('he', 'en')).toBe('he');
    expect(resolveLocale('auto', 'fr')).toBe('en');
    expect(resolveLocale('auto', 'he')).toBe('he');
  });
});
