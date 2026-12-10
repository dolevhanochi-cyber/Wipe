import type { Href } from 'expo-router';
import { Link, router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { ConfigNotice } from '@/components/ConfigNotice';
import { BackLink } from '@/components/ui/BackLink';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { FormErrorSummary, TextField } from '@/components/ui/TextField';
import { colors, font, rtlText } from '@/constants/theme';
import { Turnstile } from '@/components/auth/Turnstile';
import { signIn } from '@/lib/auth-actions';
import { mapAuthError } from '@/lib/auth-errors';
import { raceWithTimeout } from '@/lib/request-timeout';
import { hasErrors, validateLogin, type LoginErrors } from '@/lib/validation';

export default function LoginScreen() {
  const { t } = useTranslation();
  const { session, adoptSession, resetLinkError } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<LoginErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [continueHome, setContinueHome] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);

  useEffect(() => {
    if (continueHome && session) router.replace('/' as Href);
  }, [continueHome, session]);

  async function onSubmit() {
    const nextErrors = validateLogin({ email, password });
    setErrors(nextErrors);
    setFormError(null);
    if (hasErrors(nextErrors)) {
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        const field = nextErrors.email ? 'login-email' : 'login-password';
        document.querySelector(`[data-testid="${field}"]`)?.scrollIntoView({ block: 'center' });
      }
      return;
    }

    setSubmitting(true);
    try {
      const result = await raceWithTimeout(signIn(email, password, captchaToken));
      if (!result.ok) {
        setFormError(result.message);
        return;
      }
      adoptSession(result.session);
      setContinueHome(true);
    } catch (error) {
      setFormError(mapAuthError(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Screen>
      <BackLink />
      <Text style={styles.title}>{t('splash.login')}</Text>
      {resetLinkError ? (
        <Text style={styles.formError} testID="auth-link-error">
          {resetLinkError}
        </Text>
      ) : null}
      <ConfigNotice />
      <TextField
        label={t('auth.email')}
        value={email}
        onChangeText={setEmail}
        error={errors.email}
        latin
        keyboardType="email-address"
        autoComplete="email"
        textContentType="emailAddress"
        testID="login-email"
      />
      <TextField
        label={t('auth.password')}
        value={password}
        onChangeText={setPassword}
        error={errors.password}
        latin
        secureTextEntry
        autoComplete="password"
        textContentType="password"
        testID="login-password"
      />
      <Link href={'/forgot-password' as Href} style={styles.forgot}>
        <Text style={styles.forgotText}>{t('auth.forgot')}</Text>
      </Link>
      <Turnstile onToken={setCaptchaToken} />
      {formError ? <Text style={styles.formError}>{formError}</Text> : null}
      <FormErrorSummary visible={hasErrors(errors)} />
      <Button
        label={t('splash.login')}
        onPress={() => {
          void onSubmit();
        }}
        loading={submitting}
        testID="login-submit"
      />
      <Link href={'/sign-up' as Href} style={styles.switchLink}>
        <Text style={styles.forgotText}>{t('screen.no_account')}</Text>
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
  forgot: {
    alignSelf: 'flex-start',
    marginTop: -4,
    marginBottom: 16,
  },
  /** theme_b link: #FFE07A, underlined. */
  forgotText: {
    fontFamily: font.medium,
    fontSize: 15,
    color: colors.link,
    textDecorationLine: 'underline',
    writingDirection: 'rtl',
  },
  formError: {
    ...rtlText,
    fontFamily: font.bold,
    fontSize: 14,
    lineHeight: 21,
    color: colors.danger,
    marginBottom: 12,
  },
  switchLink: {
    marginTop: 16,
    alignSelf: 'flex-start',
  },
});
