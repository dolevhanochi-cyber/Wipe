import { useState } from 'react';
import { Platform, StyleSheet, Text } from 'react-native';

import { ConfigNotice } from '@/components/ConfigNotice';
import { BackLink } from '@/components/ui/BackLink';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { FormErrorSummary, TextField } from '@/components/ui/TextField';
import { colors, font, rtlText } from '@/constants/theme';
import { sendPasswordReset } from '@/lib/auth-actions';
import { mapAuthError } from '@/lib/auth-errors';
import { raceWithTimeout } from '@/lib/request-timeout';
import { validateEmail } from '@/lib/validation';

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit() {
    const emailError = validateEmail(email);
    setError(emailError);
    setSent(false);
    if (emailError) {
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        document.querySelector('[data-testid="forgot-email"]')?.scrollIntoView({ block: 'center' });
      }
      return;
    }

    setSubmitting(true);
    try {
      const result = await raceWithTimeout(sendPasswordReset(email));
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setSent(true);
    } catch (error) {
      setError(mapAuthError(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Screen>
      <BackLink href="/login" />
      <Text style={styles.title}>שכחתי סיסמה</Text>
      <ConfigNotice />
      <TextField
        label="אימייל"
        value={email}
        onChangeText={setEmail}
        error={error ?? undefined}
        latin
        keyboardType="email-address"
        autoComplete="email"
        textContentType="emailAddress"
        testID="forgot-email"
      />
      {sent ? <Text style={styles.sent}>נשלח לך קישור לאיפוס אם החשבון קיים</Text> : null}
      <FormErrorSummary visible={Boolean(error)} />
      <Button
        label="שליחת קישור"
        onPress={() => {
          void onSubmit();
        }}
        loading={submitting}
        testID="forgot-submit"
      />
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
  sent: {
    ...rtlText,
    fontFamily: font.medium,
    fontSize: 14,
    lineHeight: 21,
    color: colors.text,
    marginBottom: 12,
  },
});
