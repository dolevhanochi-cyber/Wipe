// @ts-nocheck
/* eslint-disable import/first */
const mockResend = jest.fn();
jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({ auth: { resend: (...args) => mockResend(...args) } }),
}));

jest.mock('@/lib/linking', () => ({ getAuthRedirect: (p) => `https://wipe.test${p}` }));

import fs from 'node:fs';
import path from 'node:path';
import { act, create } from 'react-test-renderer';

import { CheckEmail } from '@/components/auth/CheckEmail';
import { TextField } from '@/components/ui/TextField';
import { t } from '@/i18n';
import he from '@/i18n/he.json';
import en from '@/i18n/en.json';
import { mapAuthError } from '@/lib/auth-errors';
import { RESEND_COOLDOWN_SECONDS, resendConfirmation, resendWaitSeconds } from '@/lib/email-check';
import { PRODUCT_CONFIG } from '@/lib/product-config';

const root = path.join(__dirname, '../..');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
const config = PRODUCT_CONFIG as { emailCheckScreenEnabled: boolean };

beforeEach(() => mockResend.mockReset());

describe('usability 11.12: sign-up and sign-in', () => {
  test('F02: an unconfirmed account gets the confirm-email words, not "something went wrong"', () => {
    expect(mapAuthError({ code: 'email_not_confirmed', message: 'Email not confirmed', status: 400 })).toBe(t('err.login_needs_confirm'));
    expect(mapAuthError({ message: 'Email not confirmed' })).toBe(t('err.login_needs_confirm'));
    expect(mapAuthError({ code: 'invalid_credentials', message: 'Invalid login credentials' })).toBe(t('err.bad_login'));
    const actions = read('src/lib/auth-actions.ts');
    expect(actions).toContain('? { ok: false, message, pendingEmail: email.trim() }');
  });

  test('F01: the check-email screen and resend ship off (decision 64 is open)', async () => {
    expect(PRODUCT_CONFIG.emailCheckScreenEnabled).toBe(false);
    expect((await resendConfirmation('a@b.co')).ok).toBe(false);
    expect(mockResend).not.toHaveBeenCalled();
    expect(read('src/app/sign-up.tsx')).toContain('if (result.pendingEmail && emailCheckEnabled())');
    expect(read('src/app/login.tsx')).toContain('pendingEmail && emailCheckEnabled() ? <CheckEmail');
  });

  test('F01: 60-second cooldown', () => {
    expect(RESEND_COOLDOWN_SECONDS).toBe(60);
    expect(resendWaitSeconds(null, 1000)).toBe(0);
    expect(resendWaitSeconds(0, 1000)).toBe(59);
    expect(resendWaitSeconds(0, 59_500)).toBe(1);
    expect(resendWaitSeconds(0, 60_000)).toBe(0);
  });

  test('F01: resend cannot be double-tapped and then waits 60 s', async () => {
    config.emailCheckScreenEnabled = true;
    try {
      let release;
      mockResend.mockImplementation(() => new Promise((resolve) => (release = () => resolve({ error: null }))));
      let tree;
      act(() => {
        tree = create(<CheckEmail email="a@b.co" sentAtStart={false} />);
      });
      const button = () => tree.root.findAll((node) => node.props.testID === 'check-email-resend' && node.props.onPress)[0];
      act(() => {
        button().props.onPress();
        button().props.onPress();
      });
      expect(mockResend).toHaveBeenCalledTimes(1);
      expect(mockResend.mock.calls[0][0]).toMatchObject({ type: 'signup', email: 'a@b.co' });
      await act(async () => {
        release();
      });
      expect(JSON.stringify(tree.toJSON())).toContain(t('auth.verify_resent'));
      act(() => button().props.onPress());
      expect(mockResend).toHaveBeenCalledTimes(1);
      act(() => tree.unmount());
    } finally {
      config.emailCheckScreenEnabled = false;
    }
  });

  test('F31/F15: password fields can be shown; F16: fixed hints', () => {
    let tree;
    act(() => {
      tree = create(<TextField label="p" value="x" onChangeText={() => undefined} secureTextEntry revealable hint="h" testID="pw" />);
    });
    const input = () => tree.root.findAll((node) => node.props.testID === 'pw' && node.props.onFocus)[0];
    expect(input().props.secureTextEntry).toBe(true);
    act(() => tree.root.findAll((node) => node.props.testID === 'pw-reveal' && node.props.onPress)[0].props.onPress());
    expect(input().props.secureTextEntry).toBe(false);
    expect(JSON.stringify(tree.toJSON())).toContain('"h"');
    const signUp = read('src/app/sign-up.tsx');
    expect(signUp).toContain("hint={t('auth.username_hint')}");
    expect(signUp).toContain("hint={t('auth.password_hint', { n: PRODUCT_CONFIG.passwordMinLength })}");
    expect(signUp.match(/revealable/g)).toHaveLength(2);
    expect(read('src/app/login.tsx')).toContain('revealable');
  });

  test('F15: the birth date is one row with format placeholders', () => {
    const signUp = read('src/app/sign-up.tsx');
    expect(signUp).toMatch(/birth: \{\n\s+flexDirection: 'row'/);
    for (const key of ['day_ph', 'month_ph', 'year_ph']) expect(signUp).toContain(`t('age.${key}')`);
  });

  test('F31: after a wrong password, a direct reset link', () => {
    const login = read('src/app/login.tsx');
    expect(login).toContain("setBadLogin(result.message === t('err.bad_login'))");
    expect(login).toContain("t('auth.forgot_after_error')");
  });

  test('F21: back and auth links are at least 44 tall', () => {
    expect(read('src/components/ui/BackLink.tsx')).toContain('minHeight: 44');
    expect(read('src/app/login.tsx').match(/minHeight: 44/g)?.length).toBeGreaterThanOrEqual(2);
  });

  test('F30: the under-16 screen explains, and Wipe is isolated inside Hebrew', () => {
    expect(he.age.too_young).toContain('\u2066Wipe\u2069');
    expect(read('src/app/sign-up.tsx')).toContain("t('age.too_young_sub')");
    for (const catalog of [he, en]) {
      for (const key of ['too_young_sub', 'day_ph', 'month_ph', 'year_ph']) expect(typeof catalog.age[key]).toBe('string');
      for (const key of ['verify_title', 'verify_sub', 'verify_resend', 'verify_resent', 'verify_change_email', 'show_password', 'hide_password', 'password_hint', 'username_hint', 'forgot_after_error']) {
        expect(typeof catalog.auth[key]).toBe('string');
      }
    }
  });
});
