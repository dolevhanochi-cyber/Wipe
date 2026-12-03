import { usernameCharsetMessage } from '@/lib/validation';

export function mapAuthError(error: unknown): string {
  const { message, code } = readError(error);
  const text = message.toLowerCase();
  const normalized = code.toLowerCase();

  if (
    normalized === 'invalid_credentials' ||
    text.includes('invalid login') ||
    text.includes('invalid credentials')
  ) {
    return 'אימייל או סיסמה שגויים';
  }

  if (
    normalized === 'user_already_exists' ||
    text.includes('already registered') ||
    text.includes('already been registered') ||
    text.includes('user already')
  ) {
    return 'האימייל כבר רשום';
  }

  if (normalized === 'weak_password' || text.includes('password should be at least')) {
    return 'הסיסמה חייבת להכיל לפחות 8 תווים';
  }

  if (text.includes('username_invalid')) {
    return usernameCharsetMessage;
  }

  if (
    text.includes('username_taken') ||
    text.includes('duplicate key') ||
    text.includes('profiles_username_lower') ||
    normalized === '23505'
  ) {
    return 'שם המשתמש תפוס';
  }

  if (
    normalized === 'pgrst202' ||
    text.includes('could not find the function') ||
    text.includes('schema cache')
  ) {
    return 'הטבלאות עדיין לא הותקנו ב-Supabase. צריך להריץ את המיגרציות ואז לנסות שוב.';
  }

  if (text.includes('smtp') || text.includes('error sending') || text.includes('recovery email')) {
    return 'לא הצלחנו לשלוח אימייל. איפוס הסיסמה יישלח רק אחרי שמגדירים SMTP ב-Supabase.';
  }

  if (
    text.includes('failed to fetch') ||
    text.includes('network request failed') ||
    text.includes('fetch failed') ||
    normalized === 'network_error'
  ) {
    return 'אין חיבור לשרת. בדקו את הרשת ואת כתובת הפרויקט.';
  }

  if (text.includes('invalid') && text.includes('email')) {
    return 'האימייל אינו תקין';
  }

  return 'משהו השתבש. נסו שוב.';
}

function readError(error: unknown): { message: string; code: string } {
  if (typeof error === 'string') return { message: error, code: '' };
  if (typeof error === 'object' && error !== null) {
    const record = error as { message?: unknown; code?: unknown };
    return {
      message: typeof record.message === 'string' ? record.message : '',
      code: typeof record.code === 'string' ? record.code : '',
    };
  }
  return { message: '', code: '' };
}
