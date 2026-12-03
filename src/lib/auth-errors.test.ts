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
    expect(mapAuthError({ code: 'PGRST202', message: 'Could not find the function' })).toMatch(
      /מיגרציות/,
    );
    expect(mapAuthError(new Error('Failed to fetch'))).toMatch(/אין חיבור/);
    expect(mapAuthError({ message: 'Error sending recovery email' })).toMatch(/SMTP/);
    expect(mapAuthError({ message: 'something unexpected' })).toBe('משהו השתבש. נסו שוב.');
  });
});
