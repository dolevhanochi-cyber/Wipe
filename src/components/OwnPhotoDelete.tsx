import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, font, rtlText } from '@/constants/theme';
import { deleteOwnPhoto } from '@/lib/own-photo-delete';

type Props = {
  photoId: string;
  onDeleted: () => void;
  onCancel: () => void;
};

/** v7.8a item 1: the owner's confirm step. Nothing is sent until the second press. */
export function OwnPhotoDeleteConfirm({ photoId, onDeleted, onCancel }: Props) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <View style={styles.box} testID={`own-delete-confirm-${photoId}`} accessibilityRole="alert">
      <Text style={styles.title}>{t('photo.delete_confirm_title')}</Text>
      <Text style={styles.sub}>{t('photo.delete_confirm_sub')}</Text>
      {error ? (
        <Text style={styles.error} accessibilityLiveRegion="polite" testID={`own-delete-error-${photoId}`}>
          {error}
        </Text>
      ) : null}
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: busy, busy }}
          disabled={busy}
          testID={`own-delete-yes-${photoId}`}
          onPress={() => {
            setBusy(true);
            setError(null);
            void deleteOwnPhoto(photoId)
              .then(() => onDeleted())
              .catch((failure: unknown) => {
                setError(failure instanceof Error ? failure.message : t('err.generic'));
                setBusy(false);
              });
          }}
          style={({ pressed }) => [styles.button, styles.danger, pressed && styles.pressed]}
        >
          {busy ? <ActivityIndicator color={colors.onDanger} /> : <Text style={styles.dangerText}>{t('common.delete')}</Text>}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          testID={`own-delete-cancel-${photoId}`}
          onPress={onCancel}
          style={({ pressed }) => [styles.button, styles.cancel, pressed && styles.pressed]}
        >
          <Text style={styles.cancelText}>{t('common.cancel')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { paddingHorizontal: 14, paddingBottom: 10, gap: 6 },
  title: { ...rtlText, fontFamily: font.bold, fontSize: 15, color: colors.text },
  sub: { ...rtlText, fontFamily: font.regular, fontSize: 13, color: colors.textSecondary },
  error: { ...rtlText, fontFamily: font.medium, fontSize: 13, color: colors.dangerText },
  row: { flexDirection: 'row', gap: 10, marginTop: 4 },
  button: { flexGrow: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, borderRadius: 999 },
  danger: { backgroundColor: colors.dangerFill },
  dangerText: { fontFamily: font.bold, fontSize: 15, color: colors.onDanger },
  cancel: { backgroundColor: colors.sunken },
  cancelText: { fontFamily: font.bold, fontSize: 15, color: colors.text },
  pressed: { opacity: 0.8 },
});
