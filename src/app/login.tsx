import type { Href } from 'expo-router';
import { Link, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { ConfigNotice } from '@/components/ConfigNotice';
import { BackLink } from '@/components/ui/BackLink';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { FormErrorSummary, TextField } from '@/components/ui/TextField';
import { colors, font, rtlText } from '@/constants/theme';
import { signIn } from '@/lib/auth-actions';
import { mapAuthError } from '@/lib/auth-errors';
import { raceWithTimeout } from '@/lib/request-timeout';
import { hasErrors, validateLogin, type LoginErrors } from '@/lib/validation';

export default function LoginScreen() {
  const { session, adoptSession, resetLinkError } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<LoginErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [continueHome, setContinueHome] = useState(false);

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
      const result = await raceWithTimeout(signIn(email, password));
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
      <Text style={styles.title}>כניסה</Text>
      {resetLinkError ? (
        <Text style={styles.formError} testID="auth-link-error">
          {resetLinkError}
        </Text>
      ) : null}
      <ConfigNotice />
      <TextField
        label="אימייל"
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
        label="סיסמה"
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
        <Text style={styles.forgotText}>שכחתי סיסמה</Text>
      </Link>
      {formError ? <Text style={styles.formError}>{formError}</Text> : null}
      <FormErrorSummary visible={hasErrors(errors)} />
      <Button
        label="כניסה"
        onPress={() => {
          void onSubmit();
        }}
        loading={submitting}
        testID="login-submit"
      />
      <Link href={'/sign-up' as Href} style={styles.switchLink}>
        <Text style={styles.forgotText}>אין חשבון? הרשמה</Text>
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
  forgotText: {
    fontFamily: font.medium,
    fontSize: 15,
    color: colors.text,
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
