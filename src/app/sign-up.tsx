import type { Href } from 'expo-router';
import { Link } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useRef, useState, type ComponentRef } from 'react';
import { Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { ConfigNotice } from '@/components/ConfigNotice';
import { BackLink } from '@/components/ui/BackLink';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { FormErrorSummary, TextField } from '@/components/ui/TextField';
import { CheckEmail } from '@/components/auth/CheckEmail';
import { TermsConsent } from '@/components/auth/TermsConsent';
import { Turnstile } from '@/components/auth/Turnstile';
import { colors, font, rtlText } from '@/constants/theme';
import { t } from '@/i18n';
import { signUp } from '@/lib/auth-actions';
import { emailCheckEnabled } from '@/lib/email-check';
import { termsConsentCanShow } from '@/lib/terms';
import { checkAgeOnDevice } from '@/lib/age-gate';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { mapAuthError } from '@/lib/auth-errors';
import { raceWithTimeout } from '@/lib/request-timeout';
import {
  firstInvalidSignUpField,
  hasErrors,
  validateSignUp,
  type SignUpErrors,
} from '@/lib/validation';

export default function SignUpScreen() {
  useTranslation();
  const { adoptSession } = useAuth();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [birthDay, setBirthDay] = useState('');
  const [birthMonth, setBirthMonth] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [tooYoung, setTooYoung] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const termsShown = termsConsentCanShow();
  const [errors, setErrors] = useState<SignUpErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const displayNameRef = useRef<ComponentRef<typeof TextInput>>(null);
  const usernameRef = useRef<ComponentRef<typeof TextInput>>(null);
  const emailRef = useRef<ComponentRef<typeof TextInput>>(null);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const confirmRef = useRef<ComponentRef<typeof TextInput>>(null);

  function reveal(field: NonNullable<ReturnType<typeof firstInvalidSignUpField>>) {
    if (field === 'age') {
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        document
          .querySelector('[data-testid="signup-age"]')
          ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
      return;
    }
    const input = {
      username: usernameRef,
      email: emailRef,
      password: passwordRef,
      confirmPassword: confirmRef,
      displayName: displayNameRef,
    }[field].current;
    input?.focus();
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document
        .querySelector(`[data-testid="signup-${field}"]`)
        ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }

  async function onSubmit() {
    const gate = checkAgeOnDevice(Number(birthYear), Number(birthMonth), Number(birthDay));
    if (gate === 'too_young') {
      setTooYoung(true);
      return;
    }
    const ageConfirmed = gate === 'ok';
    const nextErrors = validateSignUp({
      username,
      email,
      password,
      confirmPassword,
      displayName,
      ageConfirmed,
    });
    if (gate === 'missing' || gate === 'invalid') {
      nextErrors.age = t(gate === 'invalid' ? 'err.age_invalid' : 'err.age_required');
    }
    setErrors(nextErrors);
    setFormError(null);
    const first = firstInvalidSignUpField(nextErrors);
    if (first) {
      reveal(first);
      return;
    }

    setSubmitting(true);
    try {
      const result = await raceWithTimeout(
        signUp(
          { username, email, password, confirmPassword, displayName, ageConfirmed: true, termsAccepted },
          captchaToken,
        ),
      );
      if (!result.ok) {
        if (result.pendingEmail && emailCheckEnabled()) {
          setPendingEmail(result.pendingEmail);
          return;
        }
        if (
          result.message === t('err.username_taken') ||
          result.message === t('err.username_rejected')
        ) {
          setErrors({ username: result.message });
          reveal('username');
        } else {
          setFormError(result.message);
        }
        return;
      }
      adoptSession(result.session, { needsAvatar: true });
    } catch (error) {
      setFormError(mapAuthError(error));
    } finally {
      setSubmitting(false);
    }
  }

  if (pendingEmail) {
    return (
      <Screen>
        <CheckEmail email={pendingEmail} onChangeEmail={() => setPendingEmail(null)} />
      </Screen>
    );
  }

  if (tooYoung) {
    return (
      <Screen>
        <Text style={styles.title} testID="age-too-young">
          {t('age.too_young', { n: PRODUCT_CONFIG.minAge })}
        </Text>
        <Text style={styles.ageLabel} testID="age-too-young-sub">
          {t('age.too_young_sub')}
        </Text>
        <Button label={t('common.back')} onPress={() => setTooYoung(false)} testID="age-too-young-back" />
      </Screen>
    );
  }

  return (
    <Screen ref={scrollRef}>
      <BackLink />
      <Text style={styles.title}>{t('splash.signup')}</Text>
      <ConfigNotice />
      <TextField
        label={t('auth.display_name')}
        value={displayName}
        onChangeText={setDisplayName}
        error={errors.displayName}
        ref={displayNameRef}
        testID="signup-display-name"
      />
      <TextField
        label={t('auth.username')}
        value={username}
        onChangeText={setUsername}
        error={errors.username}
        hint={t('auth.username_hint')}
        autoComplete="username"
        textContentType="username"
        ref={usernameRef}
        testID="signup-username"
      />
      <TextField
        label={t('auth.email')}
        value={email}
        onChangeText={setEmail}
        error={errors.email}
        latin
        keyboardType="email-address"
        autoComplete="email"
        textContentType="emailAddress"
        ref={emailRef}
        testID="signup-email"
      />
      <TextField
        label={t('auth.password')}
        value={password}
        onChangeText={setPassword}
        error={errors.password}
        hint={t('auth.password_hint', { n: PRODUCT_CONFIG.passwordMinLength })}
        latin
        secureTextEntry
        revealable
        autoComplete="password-new"
        textContentType="newPassword"
        ref={passwordRef}
        testID="signup-password"
      />
      <TextField
        label={t('screen.confirm_password')}
        value={confirmPassword}
        onChangeText={setConfirmPassword}
        error={errors.confirmPassword}
        latin
        secureTextEntry
        revealable
        autoComplete="password-new"
        textContentType="newPassword"
        ref={confirmRef}
        testID="signup-confirm"
      />
      <Text style={styles.ageLabel}>{t('age.sub')}</Text>
      <View style={styles.birth}>
        <View style={styles.birthDay}>
          <TextField
            label={t('age.day')}
            placeholder={t('age.day_ph')}
            value={birthDay}
            onChangeText={setBirthDay}
            keyboardType="numeric"
            testID="signup-birth-day"
          />
        </View>
        <View style={styles.birthDay}>
          <TextField
            label={t('age.month')}
            placeholder={t('age.month_ph')}
            value={birthMonth}
            onChangeText={setBirthMonth}
            keyboardType="numeric"
            testID="signup-birth-month"
          />
        </View>
        <View style={styles.birthYear}>
          <TextField
            label={t('age.year')}
            placeholder={t('age.year_ph')}
            value={birthYear}
            onChangeText={setBirthYear}
            keyboardType="numeric"
            testID="signup-birth-year"
          />
        </View>
      </View>
      {termsShown ? <TermsConsent checked={termsAccepted} onChange={setTermsAccepted} /> : null}
      <Turnstile onToken={setCaptchaToken} />
      {errors.age ? <Text style={styles.formError}>{errors.age}</Text> : null}
      {formError ? <Text style={styles.formError}>{formError}</Text> : null}
      <FormErrorSummary visible={hasErrors(errors)} />
      <Button
        label={t('splash.signup')}
        onPress={() => {
          void onSubmit();
        }}
        loading={submitting}
        disabled={termsShown && !termsAccepted}
        testID="signup-submit"
      />
      <Link href={'/login' as Href} style={styles.link}>
        <Text style={styles.linkText}>{t('screen.has_account')}</Text>
      </Link>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: {
    ...rtlText,
    fontFamily: font.heading,
    fontSize: 32,
    color: colors.text,
    marginBottom: 16,
  },
  formError: {
    ...rtlText,
    fontFamily: font.bold,
    fontSize: 14,
    lineHeight: 21,
    color: colors.danger,
    marginBottom: 12,
  },
  /** F15: day 25%, month 25%, year 50%, in one row. */
  birth: {
    flexDirection: 'row',
    gap: 8,
  },
  birthDay: { flex: 1 },
  birthYear: { flex: 2 },
  age: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  box: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.muted,
  },
  boxOn: {
    backgroundColor: colors.gold,
    borderColor: colors.gold,
  },
  ageLabel: {
    ...rtlText,
    flex: 1,
    fontFamily: font.medium,
    fontSize: 15,
    color: colors.text,
  },
  link: {
    marginTop: 16,
    alignSelf: 'flex-start',
  },
  linkText: {
    fontFamily: font.medium,
    fontSize: 15,
    color: colors.link,
    textDecorationLine: 'underline',
    writingDirection: 'rtl',
  },
});
