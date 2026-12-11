import { t } from '@/i18n';
import { isCommonPassword } from '@/lib/common-passwords';
import { PRODUCT_CONFIG, usernameIsReserved, usernameMatchesPattern } from '@/lib/product-config';

export const USERNAME_MIN = PRODUCT_CONFIG.usernameMinLength;
export const USERNAME_MAX = PRODUCT_CONFIG.usernameMaxLength;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const usernameCharsetMessage = t('err.username_charset');

export type SignUpInput = {
  username: string;
  email: string;
  password: string;
  confirmPassword: string;
  ageConfirmed: boolean;
  displayName?: string;
  /** The consent box (A4). Only checked while termsConsentCanShow(). */
  termsAccepted?: boolean;
};

export type SignUpErrors = {
  username?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
  age?: string;
  displayName?: string;
};

export type LoginErrors = {
  email?: string;
  password?: string;
};

export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

export function usernamesEqual(a: string, b: string): boolean {
  return normalizeUsername(a) === normalizeUsername(b);
}

export function validateUsername(value: string): string | null {
  const username = value.trim();
  if (!username) return t('err.username_required');
  if (usernameIsReserved(username)) return t('err.username_reserved');
  if (username.length < USERNAME_MIN) return t('err.username_short');
  if (username.length > USERNAME_MAX) return t('err.username_long');
  if (username.startsWith('.')) return t('err.username_dot_start');
  if (username.endsWith('.')) return t('err.username_dot_end');
  if (username.includes('..')) return t('err.username_dots');
  if (!usernameMatchesPattern(username)) return usernameCharsetMessage;
  return null;
}

export function validateDisplayName(value: string): string | null {
  const name = value.trim();
  if (!name) return null;
  if ([...name].length > PRODUCT_CONFIG.displayNameMaxLength) return t('err.display_name_long');
  return null;
}

export function validateAge(confirmed: boolean): string | null {
  if (!confirmed) return t('err.age_required');
  return null;
}

const SIGN_UP_FIELDS = [
  'displayName',
  'username',
  'email',
  'password',
  'confirmPassword',
  'age',
] as const;

export function firstInvalidSignUpField(
  errors: SignUpErrors,
): (typeof SIGN_UP_FIELDS)[number] | null {
  return SIGN_UP_FIELDS.find((field) => errors[field]) ?? null;
}

export function validateEmail(value: string): string | null {
  const email = value.trim();
  if (!email) return t('err.email_required');
  if (!EMAIL_PATTERN.test(email)) return t('err.email_invalid');
  return null;
}

export function validatePassword(value: string): string | null {
  if (!value) return t('err.password_required');
  if (value.length < PRODUCT_CONFIG.passwordMinLength) return t('err.password_short');
  if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) return t('err.password_mix');
  if (isCommonPassword(value)) return t('err.password_common');
  return null;
}

export function validatePasswordConfirm(password: string, confirm: string): string | null {
  if (!confirm) return t('err.password_confirm_required');
  if (password !== confirm) return t('err.password_mismatch');
  return null;
}

export function validateSignUp(input: SignUpInput): SignUpErrors {
  const errors: SignUpErrors = {};
  const username = validateUsername(input.username);
  const email = validateEmail(input.email);
  const password = validatePassword(input.password);
  const confirmPassword = validatePasswordConfirm(input.password, input.confirmPassword);
  const age = validateAge(input.ageConfirmed);
  const displayName = validateDisplayName(input.displayName ?? '');
  if (username) errors.username = username;
  if (email) errors.email = email;
  if (password) errors.password = password;
  if (confirmPassword) errors.confirmPassword = confirmPassword;
  if (age) errors.age = age;
  if (displayName) errors.displayName = displayName;
  return errors;
}

export function validateLogin(input: { email: string; password: string }): LoginErrors {
  const errors: LoginErrors = {};
  const email = validateEmail(input.email);
  if (email) errors.email = email;
  if (!input.password) errors.password = t('err.password_required');
  return errors;
}

export function hasErrors(errors: object): boolean {
  return Object.keys(errors).length > 0;
}
