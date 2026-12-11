import type { Href } from 'expo-router';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text } from 'react-native';

import { colors, font } from '@/constants/theme';

export function BackLink({ href = '/welcome' as Href }: { href?: Href }) {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('common.back')}
      hitSlop={8}
      onPress={() => {
        if (router.canGoBack()) router.back();
        else router.replace(href);
      }}
      style={styles.back}
    >
      <Text style={styles.text}>{t('common.back')}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  back: {
    alignSelf: 'flex-start',
    marginBottom: 12,
    minHeight: 44,
    minWidth: 44,
    justifyContent: 'center',
    paddingVertical: 12,
  },
  text: {
    fontFamily: font.medium,
    fontSize: 16,
    color: colors.text,
    writingDirection: 'rtl',
  },
});
