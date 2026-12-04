import {
  expiredResetLinkMessage,
  genericResetLinkMessage,
  parseAuthCallbackError,
  resetLinkMessage,
} from './auth-link';

describe('reset link errors', () => {
  test('reads an expired link from the hash', () => {
    const hash =
      '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired';
    const parsed = parseAuthCallbackError(hash, '');
    expect(parsed).toEqual({
      error: 'access_denied',
      code: 'otp_expired',
      description: 'Email link is invalid or has expired',
    });
    expect(resetLinkMessage(hash, '', '/reset-password')).toBe(expiredResetLinkMessage);
  });

  test('reads the same error from the query string', () => {
    const search = '?error=access_denied&error_code=otp_expired&error_description=expired';
    expect(parseAuthCallbackError('', search)?.code).toBe('otp_expired');
    expect(resetLinkMessage('', search, '/reset-password')).toBe(expiredResetLinkMessage);
  });

  test('uses a generic Hebrew message for other auth errors', () => {
    const hash = '#error=server_error&error_code=unexpected_failure&error_description=something';
    expect(resetLinkMessage(hash, '', '/reset-password')).toBe(genericResetLinkMessage);
  });

  test('ignores a reset page with no error, including a bare visit', () => {
    expect(parseAuthCallbackError('', '')).toBeNull();
    expect(parseAuthCallbackError('#access_token=abc&type=recovery', '')).toBeNull();
    expect(resetLinkMessage('', '', '/reset-password')).toBeNull();
    expect(
      resetLinkMessage('#error=access_denied&error_code=otp_expired', '', '/upload'),
    ).toBeNull();
  });

  test('shows the same message when the error lands on the site root or login', () => {
    const hash = '#error=access_denied&error_code=otp_expired&error_description=expired';
    expect(resetLinkMessage(hash, '', '/')).toBe(expiredResetLinkMessage);
    expect(resetLinkMessage(hash, '', '/login')).toBe(expiredResetLinkMessage);
    expect(resetLinkMessage(hash, '', '/welcome')).toBe(expiredResetLinkMessage);
  });
});
