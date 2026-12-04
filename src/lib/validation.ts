export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;

// Hebrew letters alef (U+05D0) through tav (U+05EA), including final forms.
// Dots are allowed, but not at either end and not twice in a row.
// No lookbehind: old Safari rejects it. This matches public.username_is_valid.
const USERNAME_CHAR = /^[A-Za-z0-9_\u05D0-\u05EA]$/u;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const usernameCharsetMessage =
  'שם המשתמש יכול להכיל אותיות בעברית או באנגלית, מספרים, קו תחתון ונקודה';

export type SignUpInput = {
  username: string;
  email: string;
  password: string;
  confirmPassword: string;
};

export type SignUpErrors = {
  username?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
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
  if (!username) return 'יש להזין שם משתמש';
  if (username.length < USERNAME_MIN) return 'שם המשתמש חייב להכיל לפחות 3 תווים';
  if (username.length > USERNAME_MAX) return 'שם המשתמש יכול להכיל עד 20 תווים';
  if (username.startsWith('.')) return 'שם המשתמש לא יכול להתחיל בנקודה';
  if (username.endsWith('.')) return 'שם המשתמש לא יכול להסתיים בנקודה';
  if (username.includes('..')) return 'שם המשתמש לא יכול להכיל שתי נקודות ברצף';
  for (const character of username) {
    if (character !== '.' && !USERNAME_CHAR.test(character)) return usernameCharsetMessage;
  }
  return null;
}

const SIGN_UP_FIELDS = ['username', 'email', 'password', 'confirmPassword'] as const;

export function firstInvalidSignUpField(
  errors: SignUpErrors,
): (typeof SIGN_UP_FIELDS)[number] | null {
  return SIGN_UP_FIELDS.find((field) => errors[field]) ?? null;
}

export function validateEmail(value: string): string | null {
  const email = value.trim();
  if (!email) return 'יש להזין אימייל';
  if (!EMAIL_PATTERN.test(email)) return 'האימייל אינו תקין';
  return null;
}

export function validatePassword(value: string): string | null {
  if (!value) return 'יש להזין סיסמה';
  if (value.length < 8) return 'הסיסמה חייבת להכיל לפחות 8 תווים';
  return null;
}

export function validatePasswordConfirm(password: string, confirm: string): string | null {
  if (!confirm) return 'יש לאמת את הסיסמה';
  if (password !== confirm) return 'הסיסמאות אינן תואמות';
  return null;
}

export function validateSignUp(input: SignUpInput): SignUpErrors {
  const errors: SignUpErrors = {};
  const username = validateUsername(input.username);
  const email = validateEmail(input.email);
  const password = validatePassword(input.password);
  const confirmPassword = validatePasswordConfirm(input.password, input.confirmPassword);
  if (username) errors.username = username;
  if (email) errors.email = email;
  if (password) errors.password = password;
  if (confirmPassword) errors.confirmPassword = confirmPassword;
  return errors;
}

export function validateLogin(input: { email: string; password: string }): LoginErrors {
  const errors: LoginErrors = {};
  const email = validateEmail(input.email);
  if (email) errors.email = email;
  if (!input.password) errors.password = 'יש להזין סיסמה';
  return errors;
}

export function hasErrors(errors: object): boolean {
  return Object.keys(errors).length > 0;
}
