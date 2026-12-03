import type { Href } from 'expo-router';
import { Link, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { ConfigNotice } from '@/components/ConfigNotice';
import { BackLink } from '@/components/ui/BackLink';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { TextField } from '@/components/ui/TextField';
import { colors, font, rtlText } from '@/constants/theme';
import { signUp } from '@/lib/auth-actions';
import { hasErrors, validateSignUp, type SignUpErrors } from '@/lib/validation';

export default function SignUpScreen() {
  const { session, adoptSession } = useAuth();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState<SignUpErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [continueToAvatar, setContinueToAvatar] = useState(false);

  useEffect(() => {
    if (continueToAvatar && session) router.replace('/avatar' as Href);
  }, [continueToAvatar, session]);

  async function onSubmit() {
    const nextErrors = validateSignUp({ username, email, password, confirmPassword });
    setErrors(nextErrors);
    setFormError(null);
    if (hasErrors(nextErrors)) return;

    setSubmitting(true);
    const result = await signUp({ username, email, password, confirmPassword });
    setSubmitting(false);
    if (!result.ok) {
      setFormError(result.message);
      return;
    }
    adoptSession(result.session);
    setContinueToAvatar(true);
  }

  return (
    <Screen>
      <BackLink />
      <Text style={styles.title}>הרשמה</Text>
      <ConfigNotice />
      <TextField
        label="שם משתמש"
        value={username}
        onChangeText={setUsername}
        error={errors.username}
        autoComplete="username"
        textContentType="username"
        testID="signup-username"
      />
      <TextField
        label="אימייל"
        value={email}
        onChangeText={setEmail}
        error={errors.email}
        latin
        keyboardType="email-address"
        autoComplete="email"
        textContentType="emailAddress"
        testID="signup-email"
      />
      <TextField
        label="סיסמה"
        value={password}
        onChangeText={setPassword}
        error={errors.password}
        latin
        secureTextEntry
        autoComplete="password-new"
        textContentType="newPassword"
        testID="signup-password"
      />
      <TextField
        label="אימות סיסמה"
        value={confirmPassword}
        onChangeText={setConfirmPassword}
        error={errors.confirmPassword}
        latin
        secureTextEntry
        autoComplete="password-new"
        textContentType="newPassword"
        testID="signup-confirm"
      />
      {formError ? <Text style={styles.formError}>{formError}</Text> : null}
      <Button label="הרשמה" onPress={onSubmit} loading={submitting} testID="signup-submit" />
      <Link href={'/login' as Href} style={styles.link}>
        <Text style={styles.linkText}>יש כבר חשבון? כניסה</Text>
      </Link>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: {
    ...rtlText,
    fontFamily: font.bold,
    fontSize: 32,
    color: colors.text,
    marginBottom: 16,
  },
  formError: {
    ...rtlText,
    fontFamily: font.medium,
    fontSize: 14,
    lineHeight: 21,
    color: colors.text,
    marginBottom: 12,
  },
  link: {
    marginTop: 16,
    alignSelf: 'flex-start',
  },
  linkText: {
    fontFamily: font.medium,
    fontSize: 15,
    color: colors.text,
    writingDirection: 'rtl',
  },
});
