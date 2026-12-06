import { checkAgeOnDevice } from './age-gate';

describe('on-device age check', () => {
  const now = new Date(2026, 11, 5);

  test('a 16th birthday today is old enough, and the day before is not', () => {
    expect(checkAgeOnDevice(2010, 12, 5, now)).toBe('ok');
    expect(checkAgeOnDevice(2010, 12, 6, now)).toBe('too_young');
  });

  test('an incomplete or impossible date is not a birthdate we keep', () => {
    expect(checkAgeOnDevice(Number.NaN, 1, 1, now)).toBe('missing');
    expect(checkAgeOnDevice(2010, 2, 31, now)).toBe('invalid');
    expect(checkAgeOnDevice(2030, 1, 1, now)).toBe('invalid');
  });
});
