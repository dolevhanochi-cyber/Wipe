import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { colors, font, rtlText } from '@/constants/theme';
import { isMissingRpc, restoreAccountOnSignIn } from '@/lib/account-deletion';
import { PRODUCT_CONFIG } from '@/lib/product-config';

export function DeletionChoice() {
  const { t } = useTranslation();
  const { signOut, clearPendingDeletion } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onRestore() {
    setBusy(true);
    setError(null);
    try {
      await restoreAccountOnSignIn();
      clearPendingDeletion();
    } catch (caught) {
      setError(isMissingRpc(caught as { message?: string; code?: string })
        ? t('account.not_available')
        : t('err.generic'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Text style={styles.title}>{t('delete.scheduled_title')}</Text>
      <Text style={styles.body}>
        {t('delete.scheduled_sub', { n: PRODUCT_CONFIG.accountDeleteGraceDays })}
      </Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button
        label={t('delete.restore_account')}
        onPress={() => void onRestore()}
        loading={busy}
        testID="restore-pending-deletion"
      />
      <Button
        label={t('delete.continue')}
        variant="secondary"
        onPress={() => void signOut()}
        testID="continue-pending-deletion"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: {
    ...rtlText,
    fontFamily: font.heading,
    fontSize: 28,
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
