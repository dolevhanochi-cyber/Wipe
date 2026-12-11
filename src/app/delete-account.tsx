import type { Href } from 'expo-router';
import { Redirect, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { TextField } from '@/components/ui/TextField';
import { colors, font, rtlText } from '@/constants/theme';
import {
  accountDeletionReady,
  armDeleteReturn,
  deletionContactLine,
  takeDeleteReturn,
  isMissingRpc,
  requestAccountDeletion,
} from '@/lib/account-deletion';
import { PRODUCT_CONFIG } from '@/lib/product-config';

export default function DeleteAccountScreen() {
  return <DeleteAccountBody />;
}

function DeleteAccountBody() {
  const { t } = useTranslation();
  const { isAuthed, signOut, profile } = useAuth();
  const [ready, setReady] = useState<boolean | null>(() =>
    PRODUCT_CONFIG.accountDeletionEnabled ? null : false,
  );
  const [confirming, setConfirming] = useState(false);
  const [typedName, setTypedName] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!PRODUCT_CONFIG.accountDeletionEnabled) return undefined;
    let active = true;
    accountDeletionReady()
      .then((next) => {
        if (active) setReady(next);
      })
      .catch(() => {
        if (active) setReady(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const expected = profile?.username?.trim().toLowerCase() ?? '';
  const nameMatches = expected.length > 0 && typedName.trim().toLowerCase() === expected;
  const contact = deletionContactLine();
  if (isAuthed) takeDeleteReturn();

  if (!PRODUCT_CONFIG.accountDeletionEnabled) return <Redirect href={'/' as Href} />;

  async function onConfirm() {
    if (!nameMatches) return;
    setBusy(true);
    setError(null);
    try {
      await requestAccountDeletion();
      setDone(true);
      await signOut();
    } catch (caught) {
      const missing = isMissingRpc(caught as { message?: string; code?: string });
      setError(missing ? t('account.not_available') : t('err.generic'));
      if (missing) setReady(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Text style={styles.title}>{t('account.title')}</Text>
      <Text style={styles.body} testID="delete-account-public">
        {t('account.public_body')}
      </Text>
      {contact ? (
        <Text style={styles.body} testID="delete-account-email">
          {contact}
        </Text>
      ) : null}
      <Text style={styles.body}>{t('account.body')}</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {done ? <Text style={styles.body}>{t('account.done')}</Text> : null}
      {ready === false && !done ? (
        <Text style={styles.body} testID="delete-not-available">
          {t('account.not_available')}
        </Text>
      ) : null}
      {isAuthed && !done && ready === true && !confirming ? (
        <Button
          label={t('account.request')}
          onPress={() => setConfirming(true)}
          testID="request-account-deletion"
        />
      ) : null}
      {isAuthed && !done && ready === true && confirming ? (
        <>
          <Text style={styles.title} testID="delete-grace-title">
            {t('delete.grace_title')}
          </Text>
          <Text style={styles.body} testID="delete-grace-sub">
            {t('delete.grace_sub')}
          </Text>
          <Text style={styles.body}>{t('delete.confirm_label')}</Text>
          <TextField
            label={t('auth.username')}
            value={typedName}
            onChangeText={setTypedName}
            autoComplete="username"
            textContentType="username"
            testID="confirm-username"
          />
          <Button
            label={t('delete.grace_confirm')}
            onPress={() => void onConfirm()}
            loading={busy}
            disabled={!nameMatches}
            testID="confirm-account-deletion"
          />
          <Button
            label={t('common.cancel')}
            variant="secondary"
            onPress={() => setConfirming(false)}
            testID="cancel-account-deletion"
          />
        </>
      ) : null}
      {!isAuthed ? (
        <Button
          label={t('account.sign_in')}
          variant="secondary"
          onPress={() => {
            armDeleteReturn();
            router.push('/login' as Href);
          }}
          testID="delete-account-sign-in"
        />
      ) : null}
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
  body: {
    ...rtlText,
    fontFamily: font.regular,
    fontSize: 16,
    lineHeight: 24,
    color: colors.text,
    marginBottom: 16,
  },
  error: {
    ...rtlText,
    fontFamily: font.medium,
    fontSize: 14,
    color: colors.danger,
    marginBottom: 12,
  },
});
