import { useTranslation } from 'react-i18next';
import { useState } from 'react';
import { Platform, StyleSheet, Text } from 'react-native';

import { Turnstile } from '@/components/auth/Turnstile';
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
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);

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
      const result = await raceWithTimeout(sendPasswordReset(email, captchaToken));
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
      <Text style={styles.title}>{t('auth.forgot')}</Text>
      <ConfigNotice />
      <TextField
        label={t('auth.email')}
        value={email}
        onChangeText={setEmail}
        error={error ?? undefined}
        latin
        keyboardType="email-address"
        autoComplete="email"
        textContentType="emailAddress"
        testID="forgot-email"
      />
      <Turnstile onToken={setCaptchaToken} />
      {sent ? <Text style={styles.sent}>{t('err.forgot_sent')}</Text> : null}
      <FormErrorSummary visible={Boolean(error)} />
      <Button
        label={t('screen.send_link')}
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
