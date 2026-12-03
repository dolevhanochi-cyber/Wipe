import type { Href } from 'expo-router';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { TextField } from '@/components/ui/TextField';
import { colors, font, rtlText } from '@/constants/theme';
import { updatePassword } from '@/lib/auth-actions';

export default function ResetPasswordScreen() {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit() {
    setError(null);
    setSubmitting(true);
    const result = await updatePassword(password, confirm);
    setSubmitting(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setDone(true);
  }

  return (
    <Screen edges={['bottom']}>
      <Text style={styles.title}>סיסמה חדשה</Text>
      <Text style={styles.note}>
        המסך הזה נפתח מהקישור באימייל. השליחה עצמה תעבוד רק אחרי שמגדירים SMTP ב-Supabase.
      </Text>
      <TextField
        label="סיסמה חדשה"
        value={password}
        onChangeText={setPassword}
        latin
        secureTextEntry
        autoComplete="password-new"
        textContentType="newPassword"
        testID="reset-password"
      />
      <TextField
        label="אימות סיסמה"
        value={confirm}
        onChangeText={setConfirm}
        error={error ?? undefined}
        latin
        secureTextEntry
        autoComplete="password-new"
        textContentType="newPassword"
        testID="reset-confirm"
      />
      {done ? <Text style={styles.done}>הסיסמה עודכנה.</Text> : null}
      {done ? (
        <Button label="אל הבית" onPress={() => router.replace('/' as Href)} />
      ) : (
        <Button label="עדכון סיסמה" onPress={() => void onSubmit()} loading={submitting} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: {
    ...rtlText,
    fontFamily: font.bold,
    fontSize: 32,
    color: colors.text,
    marginBottom: 12,
  },
  note: {
    ...rtlText,
    fontFamily: font.regular,
    fontSize: 14,
    lineHeight: 21,
    color: colors.muted,
    marginBottom: 16,
  },
  done: {
    ...rtlText,
    fontFamily: font.medium,
    fontSize: 15,
    color: colors.text,
    marginBottom: 12,
  },
});
