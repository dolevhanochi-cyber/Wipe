import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useLocale } from '@/components/i18n/LocaleProvider';
import { feedSep } from '@/constants/feed-sep';
import { colors, font } from '@/constants/theme';

export function SectionLabel({
  title,
  compact = false,
  aside,
}: {
  title: string;
  compact?: boolean;
  aside?: ReactNode;
}) {
  const { locale } = useLocale();
  const pad = compact ? feedSep.sectionHeaderCompact : feedSep.sectionHeader;
  return (
    <View
      style={[
        styles.row,
        {
          paddingTop: pad.paddingTop,
          paddingHorizontal: pad.paddingX,
          paddingBottom: pad.paddingBottom,
        },
      ]}
    >
      <View style={styles.title}>
        <View style={styles.mark} />
        <Text style={[styles.text, locale === 'en' && styles.english]}>{title}</Text>
      </View>
      {aside}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: feedSep.sectionHeader.markerGap,
  },
  mark: {
    width: feedSep.sectionHeader.markerWidth,
    height: feedSep.sectionHeader.markerHeight,
    borderRadius: feedSep.sectionHeader.markerRadius,
    backgroundColor: feedSep.sectionHeader.markerColor,
  },
  text: {
    fontFamily: font.heading,
    fontSize: feedSep.sectionHeader.titleSize,
    color: colors.text,
  },
  english: {
    fontFamily: font.englishBold,
  },
});
