import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { ConfigNotice } from '@/components/ConfigNotice';
import { BackLink } from '@/components/ui/BackLink';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { TextField } from '@/components/ui/TextField';
import { colors, font, rtlText } from '@/constants/theme';
import { sendPasswordReset } from '@/lib/auth-actions';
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
    if (emailError) return;

    setSubmitting(true);
    const result = await sendPasswordReset(email);
    setSubmitting(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setSent(true);
  }

  return (
    <Screen>
      <BackLink href="/login" />
      <Text style={styles.title}>שכחתי סיסמה</Text>
      <ConfigNotice />
      <Text style={styles.note}>
        איפוס הסיסמה נשלח באימייל רק אחרי שמגדירים SMTP ב-Supabase. כרגע אין שרת דואר מותאם, אז
        הקישור לא יישלח בפועל עד אז.
      </Text>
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
      {sent ? (
        <Text style={styles.sent}>
          אם החשבון קיים והדואר מוגדר, נשלח קישור לאיפוס. בלי SMTP האימייל לא יוצא.
        </Text>
      ) : null}
      <Button label="שליחת קישור" onPress={onSubmit} loading={submitting} testID="forgot-submit" />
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
  note: {
    ...rtlText,
    fontFamily: font.regular,
    fontSize: 14,
    lineHeight: 21,
    color: colors.muted,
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
