import { t } from '@/i18n';
import { SlowConnectionError } from '@/lib/request-timeout';
import { usernameCharsetMessage } from '@/lib/validation';

const usernameTakenMessage = t('err.username_taken');
const usernameRejectedMessage = t('err.username_rejected');
export const slowConnectionMessage = t('err.slow');
const rateLimitMessage = t('err.rate');
const fileTooLargeMessage = t('err.file_large');
const emailFailedMessage = t('err.email_failed');

export function mapAuthError(error: unknown): string {
  const { message, code, status } = readError(error);
  const text = message.toLowerCase();
  const normalized = code.toLowerCase();

  if (
    error instanceof SlowConnectionError ||
    (error instanceof Error && error.name === 'AbortError') ||
    text === 'slow-connection' ||
    text.includes('aborted') ||
    text.includes('abort') ||
    normalized === 'aborterror'
  ) {
    return slowConnectionMessage;
  }

  if (
    status === 429 ||
    normalized === 'over_email_send_rate_limit' ||
    normalized === 'over_request_rate_limit' ||
    text.includes('rate limit') ||
    text.includes('too many requests')
  ) {
    return rateLimitMessage;
  }

  if (
    status === 413 ||
    text.includes('payload too large') ||
    text.includes('maximum allowed size') ||
    text.includes('exceeded the maximum') ||
    text.includes('entity too large') ||
    text.includes('file size limit')
  ) {
    return fileTooLargeMessage;
  }

  // F02: Supabase refuses the sign-in of an unconfirmed account with email_not_confirmed.
  if (normalized === 'email_not_confirmed' || text.includes('email not confirmed')) {
    return t('err.login_needs_confirm');
  }

  if (
    normalized === 'invalid_credentials' ||
    text.includes('invalid login') ||
    text.includes('invalid credentials')
  ) {
    return t('err.bad_login');
  }

  if (
    normalized === 'user_already_exists' ||
    text.includes('already registered') ||
    text.includes('already been registered') ||
    text.includes('user already')
  ) {
    return t('err.email_taken');
  }

  if (normalized === 'weak_password' || text.includes('password should be at least')) {
    return t('err.password_short');
  }

  if (text.includes('username_reserved')) {
    return t('err.username_reserved');
  }

  if (text.includes('username_invalid')) {
    return usernameCharsetMessage;
  }

  if (text.includes('email_unverified')) {
    return t('err.email_unverified');
  }

  if (text.includes('age_required')) {
    return t('err.age_required');
  }

  if (
    text.includes('username_taken') ||
    text.includes('duplicate key') ||
    text.includes('profiles_username_lower') ||
    normalized === '23505'
  ) {
    return usernameTakenMessage;
  }

  if (
    text.includes('database error saving new user') ||
    (status === 500 &&
      (normalized === 'unexpected_failure' ||
        text.includes('database error') ||
        text.includes('saving new user') ||
        text.includes('signup') ||
        text.includes('sign up')))
  ) {
    return usernameRejectedMessage;
  }

  if (
    normalized === 'pgrst202' ||
    text.includes('could not find the function') ||
    text.includes('schema cache')
  ) {
    console.warn(
      `[wipe] Supabase schema is not ready (${code}): ${message}. Apply the SQL migrations, then try again.`,
    );
    return t('err.schema');
  }

  if (
    text.includes('smtp') ||
    text.includes('error sending') ||
    text.includes('recovery email') ||
    text.includes('error sending confirmation')
  ) {
    return emailFailedMessage;
  }

  if (text.includes('auth session missing') || text.includes('session not found')) {
    return t('err.reset_invalid');
  }

  if (
    text.includes('failed to fetch') ||
    text.includes('network request failed') ||
    text.includes('fetch failed') ||
    normalized === 'network_error'
  ) {
    return t('err.network');
  }

  if (text.includes('invalid') && text.includes('email')) {
    return t('err.email_invalid');
  }

  return t('err.generic');
}

function readError(error: unknown): { message: string; code: string; status: number | null } {
  if (typeof error === 'string') return { message: error, code: '', status: null };
  if (typeof error === 'object' && error !== null) {
    const record = error as {
      message?: unknown;
      code?: unknown;
      details?: unknown;
      hint?: unknown;
      status?: unknown;
      statusCode?: unknown;
    };
    const parts = [record.message, record.details, record.hint].filter(
      (part): part is string => typeof part === 'string',
    );
    const rawStatus = record.status ?? record.statusCode;
    const status =
      typeof rawStatus === 'number'
        ? rawStatus
        : typeof rawStatus === 'string' && rawStatus.trim() !== ''
          ? Number(rawStatus)
          : null;
    return {
      message: parts.join(' '),
      code: typeof record.code === 'string' ? record.code : '',
      status: Number.isFinite(status) ? status : null,
    };
  }
  return { message: '', code: '', status: null };
}
