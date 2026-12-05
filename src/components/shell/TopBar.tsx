import type { Href } from 'expo-router';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useLocale } from '@/components/i18n/LocaleProvider';
import { Wordmark } from '@/components/logo/Wordmark';
import { NavIcon } from '@/components/shell/NavIcon';
import { colors, font } from '@/constants/theme';

export function TopBar({ showUpload = true, title }: { showUpload?: boolean; title?: string }) {
  const { t } = useTranslation();
  const { locale } = useLocale();

  return (
    <View style={[styles.bar, locale === 'he' && styles.barRtl]} testID="topbar">
      {title ? (
        <Text
          style={[styles.title, locale === 'en' ? styles.titleEn : styles.titleHe]}
          numberOfLines={1}
        >
          {title}
        </Text>
      ) : (
        <Wordmark width={92} />
      )}
      {showUpload ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('nav.aria_upload')}
          testID="topbar-upload"
          onPress={() => router.push('/upload' as Href)}
          style={({ pressed }) => [styles.plus, pressed && styles.pressed]}
        >
          <NavIcon name="plus" color={colors.ink} size={26} />
        </Pressable>
      ) : (
        <View style={styles.plusSpacer} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 56,
    paddingHorizontal: 16,
    backgroundColor: colors.background,
  },
  // The page is RTL in Hebrew, which would put the plus on the left.
  // Reversing the row keeps the wordmark on the left and the plus on the right.
  barRtl: {
    flexDirection: 'row-reverse',
  },
  title: {
    flex: 1,
    fontFamily: font.heading,
    fontSize: 22,
    color: colors.text,
  },
  titleHe: {
    textAlign: 'right',
    marginRight: 12,
  },
  titleEn: {
    textAlign: 'left',
    marginLeft: 4,
    fontFamily: font.englishBold,
  },
  plus: {
    width: 48,
    height: 48,
    minWidth: 48,
    minHeight: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.gold,
    boxShadow: '0 8px 22px rgba(255,201,40,0.28)',
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
  plusSpacer: {
    width: 48,
    height: 48,
  },
});
