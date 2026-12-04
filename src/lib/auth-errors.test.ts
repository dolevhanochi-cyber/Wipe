import { mapAuthError } from './auth-errors';
import { usernameCharsetMessage } from './validation';

describe('mapAuthError', () => {
  test('translates auth and username failures into Hebrew', () => {
    expect(
      mapAuthError({ code: 'invalid_credentials', message: 'Invalid login credentials' }),
    ).toBe('אימייל או סיסמה שגויים');
    expect(mapAuthError({ message: 'User already registered' })).toBe('האימייל כבר רשום');
    expect(
      mapAuthError({ code: '23505', message: 'duplicate key value violates unique constraint' }),
    ).toBe('שם המשתמש תפוס');
    expect(mapAuthError({ message: 'username_invalid' })).toBe(usernameCharsetMessage);
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(mapAuthError({ code: 'PGRST202', message: 'Could not find the function' })).toBe(
      'השירות לא זמין כרגע. נסו שוב מאוחר יותר.',
    );
    expect(warn.mock.calls.flat().join(' ')).toMatch(/Could not find the function/);
    warn.mockRestore();
    expect(mapAuthError(new Error('Failed to fetch'))).toMatch(/אין חיבור/);
    expect(mapAuthError({ message: 'Error sending recovery email' })).toBe(
      'לא הצלחנו לשלוח את האימייל. נסו שוב מאוחר יותר.',
    );
    expect(mapAuthError({ status: 429, code: 'over_email_send_rate_limit' })).toMatch(
      /יותר מדי בקשות/,
    );
    expect(
      mapAuthError({ statusCode: '413', message: 'The object exceeded the maximum allowed size' }),
    ).toMatch(/5MB/);
    expect(mapAuthError({ message: 'Database error saving new user' })).toBe(
      'שם המשתמש תפוס או לא תקין',
    );
    expect(
      mapAuthError({ status: 500, code: 'unexpected_failure', message: 'signup failed' }),
    ).toBe('שם המשתמש תפוס או לא תקין');
    const aborted = new Error('The operation was aborted');
    aborted.name = 'AbortError';
    expect(mapAuthError(aborted)).toBe('החיבור איטי. נסו שוב.');
    expect(mapAuthError({ message: 'something unexpected' })).toBe('משהו השתבש. נסו שוב.');
  });
});
