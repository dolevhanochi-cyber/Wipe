import type { Href } from 'expo-router';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { TextField } from '@/components/ui/TextField';
import { colors, font, rtlText } from '@/constants/theme';
import { updatePassword } from '@/lib/auth-actions';

export default function ResetPasswordScreen() {
  const { t } = useTranslation();
  const { finishRecovery, signOut, resetLinkError } = useAuth();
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

  if (resetLinkError) {
    return (
      <Screen>
        <Text style={styles.title}>{t('screen.link_invalid')}</Text>
        <Text style={styles.note} testID="reset-link-error">
          {resetLinkError}
        </Text>
        <Button
          label={t('screen.request_new_link')}
          onPress={() => router.replace('/forgot-password' as Href)}
          testID="reset-request-new"
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <Text style={styles.title}>{t('screen.new_password')}</Text>
      <Text style={styles.note}>{t('screen.new_password_note')}</Text>
      <TextField
        label={t('screen.new_password')}
        value={password}
        onChangeText={setPassword}
        latin
        secureTextEntry
        autoComplete="password-new"
        textContentType="newPassword"
        testID="reset-password"
      />
      <TextField
        label={t('screen.confirm_password')}
        value={confirm}
        onChangeText={setConfirm}
        error={error ?? undefined}
        latin
        secureTextEntry
        autoComplete="password-new"
        textContentType="newPassword"
        testID="reset-confirm"
      />
      {done ? <Text style={styles.done}>{t('err.password_updated')}</Text> : null}
      {done ? (
        <Button label={t('screen.go_home')} onPress={finishRecovery} testID="reset-done" />
      ) : (
        <>
          <Button
            label={t('screen.update_password')}
            onPress={() => void onSubmit()}
            loading={submitting}
          />
          <View style={styles.gap} />
          <Button
            label={t('common.cancel')}
            variant="secondary"
            onPress={() => void signOut()}
            testID="reset-cancel"
          />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: {
    ...rtlText,
    fontFamily: font.heading,
    fontSize: 32,
    color: colors.text,
    marginBottom: 12,
  },
  note: {
    ...rtlText,
    fontFamily: font.regular,
    fontSize: 16,
    lineHeight: 24,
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
  gap: {
    height: 12,
  },
});
