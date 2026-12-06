import { PRODUCT_CONFIG } from '@/lib/product-config';

export type AgeGate = 'missing' | 'invalid' | 'too_young' | 'ok';

/** Checked on the device. The date is not returned and must not be stored. */
export function checkAgeOnDevice(
  year: number,
  month: number,
  day: number,
  now = new Date(),
  minAge = PRODUCT_CONFIG.minAge,
): AgeGate {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return 'missing';
  }
  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) return 'invalid';
  const born = new Date(year, month - 1, day);
  if (
    born.getFullYear() !== year ||
    born.getMonth() !== month - 1 ||
    born.getDate() !== day ||
    born.getTime() > now.getTime()
  ) {
    return 'invalid';
  }
  let age = now.getFullYear() - year;
  const beforeBirthday =
    now.getMonth() + 1 < month || (now.getMonth() + 1 === month && now.getDate() < day);
  if (beforeBirthday) age -= 1;
  return age >= minAge ? 'ok' : 'too_young';
}
