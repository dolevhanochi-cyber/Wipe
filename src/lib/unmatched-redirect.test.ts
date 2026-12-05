import en from '@/i18n/en.json';

import { redirectForUnmatched } from './unmatched-redirect';

describe('unmatched paths', () => {
  test('a language deep link opens the language screen', () => {
    expect(redirectForUnmatched('/settings/language')).toBe('/settings');
    expect(redirectForUnmatched('/settings/language/')).toBe('/settings');
    expect(redirectForUnmatched('/missing')).toBe('/');
  });

  test('the English Hebrew option is left-to-right with the native name first', () => {
    const label = en.lang.he;
    expect(label.startsWith('\u200E\u2066')).toBe(true);
    expect(label.split('\u200E').length - 1).toBe(1);
    expect(label.includes('\u2067')).toBe(false);
    expect(label.indexOf('עברית')).toBeLessThan(label.indexOf('(Hebrew)'));
  });
});
