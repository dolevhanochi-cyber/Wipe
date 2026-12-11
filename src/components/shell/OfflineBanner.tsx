import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, font, rtlText } from '@/constants/theme';
import { isOnline, subscribeOnline } from '@/lib/online';
import { notifyPhotosChanged } from '@/lib/photo-refresh';

/** F29: a fixed line at the top with err.offline_title / err.offline_sub and common.retry. */
export function OfflineBanner() {
  const { t } = useTranslation();
  const [online, setOnline] = useState(isOnline);

  useEffect(() => subscribeOnline(setOnline), []);

  if (online) return null;
  return (
    <View style={styles.banner} accessibilityRole="alert" testID="offline-banner">
      <View style={styles.copy}>
        <Text style={styles.title}>{t('err.offline_title')}</Text>
        <Text style={styles.sub}>{t('err.offline_sub')}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        testID="offline-retry"
        onPress={() => {
          const now = isOnline();
          setOnline(now);
          if (now) notifyPhotosChanged();
        }}
        style={styles.retry}
      >
        <Text style={styles.retryText}>{t('common.retry')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: colors.dangerFill,
  },
  copy: {
    flex: 1,
  },
  title: {
    ...rtlText,
    fontFamily: font.medium,
    fontSize: 14,
    color: colors.onDanger,
  },
  sub: {
    ...rtlText,
    fontFamily: font.regular,
    fontSize: 13,
    color: colors.onDanger,
  },
  retry: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  retryText: {
    fontFamily: font.medium,
    fontSize: 14,
    color: colors.onDanger,
    textDecorationLine: 'underline',
  },
});
