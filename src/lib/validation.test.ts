import {
  firstInvalidSignUpField,
  hasErrors,
  normalizeUsername,
  usernamesEqual,
  validateEmail,
  validateLogin,
  validatePassword,
  validatePasswordConfirm,
  validateSignUp,
  validateUsername,
} from './validation';

describe('username', () => {
  test('requires a value and a length of 3 to 20', () => {
    expect(validateUsername('   ')).toBe('יש להזין שם משתמש');
    expect(validateUsername('ab')).toBe('שם המשתמש חייב להכיל לפחות 3 תווים');
    expect(validateUsername('a'.repeat(21))).toBe('שם המשתמש יכול להכיל עד 20 תווים');
    expect(validateUsername('abc')).toBeNull();
  });

  test('follows username.pattern and blocks reserved names in any case', () => {
    expect(validateUsername('דולב')).toMatch(/אנגלית/);
    expect(validateUsername('משתמש_1')).toMatch(/אנגלית/);
    expect(validateUsername('Wipe_user')).toBeNull();
    expect(validateUsername('dolev.h')).toBeNull();
    expect(validateUsername('a.b.c')).toBeNull();
    expect(validateUsername('dlv_hawk')).toBeNull();
    expect(validateUsername('DLVHAWK')).toBeNull();
    expect(usernamesEqual('DLVHAWK', 'dlvhawk')).toBe(true);
    expect(validateUsername('.dolev')).toMatch(/נקודה/);
    expect(validateUsername('dolev.')).toMatch(/נקודה/);
    expect(validateUsername('do..lev')).toMatch(/נקודות/);
    expect(validateUsername('a b')).toMatch(/קו תחתון/);
    expect(validateUsername('שם משתמש')).toMatch(/קו תחתון/);
    expect(validateUsername('wipe!')).toMatch(/אנגלית/);
    expect(validateUsername('admin')).toMatch(/שמור/);
    expect(validateUsername('Wipe')).toMatch(/שמור/);
    expect(validateUsername('SUPPORT')).toMatch(/שמור/);
    expect(validateUsername('אבג\u05B0')).toMatch(/קו תחתון/);
  });

  test('compares usernames the same way as lower(username) in Postgres', () => {
    expect(normalizeUsername('  Dolev ')).toBe('dolev');
    expect(usernamesEqual('Dolev', 'dolev')).toBe(true);
    expect(usernamesEqual('דולב', 'דולב')).toBe(true);
    expect(usernamesEqual('Dolev', 'Dolev2')).toBe(false);
  });
});

describe('email and password', () => {
  test('checks email shape', () => {
    expect(validateEmail('')).toBe('יש להזין אימייל');
    expect(validateEmail('not-an-email')).toBe('האימייל אינו תקין');
    expect(validateEmail(' person@example.com ')).toBeNull();
  });

  test('requires ten characters, a letter and a digit, and rejects a common password', () => {
    expect(validatePassword('')).toBe('יש להזין סיסמה');
    expect(validatePassword('short')).toBe('הסיסמה חייבת להכיל לפחות 10 תווים');
    expect(validatePassword('long-enough')).toBe('הסיסמה צריכה לכלול אות ומספר');
    expect(validatePassword('password123')).toBe('הסיסמה הזאת נפוצה מדי');
    expect(validatePassword('long-enough1')).toBeNull();
    expect(validatePasswordConfirm('long-enough1', '')).toBe('יש לאמת את הסיסמה');
    expect(validatePasswordConfirm('long-enough1', 'other-one')).toBe('הסיסמאות אינן תואמות');
    expect(validatePasswordConfirm('long-enough1', 'long-enough1')).toBeNull();
  });

  test('collects every sign-up field and only requires a password on login', () => {
    const errors = validateSignUp({
      username: 'a',
      email: 'bad',
      password: 'short',
      confirmPassword: 'other',
      ageConfirmed: false,
    });
    expect(hasErrors(errors)).toBe(true);
    expect(errors.username).toBeTruthy();
    expect(errors.email).toBeTruthy();
    expect(errors.password).toBeTruthy();
    expect(errors.confirmPassword).toBeTruthy();

    expect(
      hasErrors(
        validateSignUp({
          username: 'dolev',
          email: 'dolev@example.com',
          password: 'long-enough1',
          confirmPassword: 'long-enough1',
          ageConfirmed: true,
        }),
      ),
    ).toBe(false);
    expect(
      validateSignUp({
        username: 'dolev',
        email: 'dolev@example.com',
        password: 'long-enough1',
        confirmPassword: 'long-enough1',
        ageConfirmed: false,
      }).age,
    ).toBeTruthy();

    expect(validateLogin({ email: 'dolev@example.com', password: '' }).password).toBe(
      'יש להזין סיסמה',
    );
    expect(hasErrors(validateLogin({ email: 'dolev@example.com', password: 'x' }))).toBe(false);
  });

  test('submit with invalid fields returns errors instead of failing silently', () => {
    const errors = validateSignUp({
      username: 'do..lev',
      email: 'not-an-email',
      password: 'short',
      confirmPassword: 'other',
      ageConfirmed: true,
    });
    expect(hasErrors(errors)).toBe(true);
    expect(errors.username).toBeTruthy();
    expect(errors.email).toBeTruthy();
    expect(errors.password).toBeTruthy();
    expect(errors.confirmPassword).toBeTruthy();
    expect(firstInvalidSignUpField(errors)).toBe('username');
    expect(firstInvalidSignUpField({})).toBeNull();
    expect(
      firstInvalidSignUpField({
        displayName: 'long',
        username: 'bad',
      }),
    ).toBe('displayName');
  });
});
