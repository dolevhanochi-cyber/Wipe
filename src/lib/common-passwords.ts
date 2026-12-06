/** A small free list. Leaked-password protection is a paid Supabase plan and stays off. */
const COMMON_PASSWORDS = [
  'password',
  'password1',
  'password12',
  'password123',
  'passw0rd',
  'passw0rd1',
  'qwerty123',
  'qwerty1234',
  'qwertyuiop',
  '123456789a',
  '1234567890',
  'abc1234567',
  'iloveyou1',
  'iloveyou12',
  'letmein123',
  'welcome1',
  'welcome123',
  'admin123',
  'admin12345',
  'football1',
  'baseball1',
  'monkey123',
  'monkey1234',
  'dragon123',
  'dragon1234',
  'master123',
  'master1234',
  'shadow123',
  'sunshine1',
  'princess1',
  'trustno1',
  'changeme1',
  '1q2w3e4r',
  '1q2w3e4r5t',
  'zaq12wsx',
  'qazwsx123',
] as const;

const COMMON = new Set<string>(COMMON_PASSWORDS);

export function isCommonPassword(value: string): boolean {
  return COMMON.has(value.trim().toLowerCase());
}
