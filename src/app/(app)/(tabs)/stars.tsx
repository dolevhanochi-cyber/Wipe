import type { Href } from 'expo-router';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useLocale } from '@/components/i18n/LocaleProvider';
import { FloatingSurface } from '@/components/shell/FloatingSurface';
import { SectionLabel } from '@/components/shell/SectionLabel';
import { feedSep } from '@/constants/feed-sep';
import { TAB_SCROLL_INDICATOR_INSETS, tabScrollPaddingStyle } from '@/constants/tabbar';
import { colors, font } from '@/constants/theme';

function daysUntilTuesday(now: Date): number {
  const day = now.getDay();
  const diff = (2 - day + 7) % 7;
  return diff === 0 ? 7 : diff;
}

export default function StarsScreen() {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const family = locale === 'en' ? font.english : font.regular;
  const strong = locale === 'en' ? font.englishBold : font.bold;
  const days = daysUntilTuesday(new Date());
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.screen} testID="stars-screen">
      <ScrollView
        scrollIndicatorInsets={TAB_SCROLL_INDICATOR_INSETS}
        contentContainerStyle={[styles.content, { paddingBottom: tabScrollPaddingStyle(insets.bottom, Platform.OS) as number }]}>
        <View style={styles.rulesRow}>
          <Text style={[styles.rules, { fontFamily: family }]}>{t('stars.rules')}</Text>
          <View style={styles.reset}>
            <Text style={[styles.resetText, { fontFamily: family }]}>
              {t('stars.resets', { n: `\u2066${days}\u2069` })}
            </Text>
          </View>
        </View>
        <FloatingSurface testID="stars-photo-week">
          <View style={styles.hero}>
            <View style={styles.crown}>
              <Text style={[styles.crownText, { fontFamily: strong }]}>{t('stars.photo_of_week')}</Text>
            </View>
            <Text style={[styles.empty, { fontFamily: family }]}>{t('stars.empty')}</Text>
          </View>
        </FloatingSurface>
        <View>
          <SectionLabel
            title={t('stars.top_creators')}
            aside={
              <Pressable accessibilityRole="button" onPress={() => router.push('/leaderboard' as Href)}>
                <Text style={[styles.link, { fontFamily: family }]}>{t('common.see_all')}</Text>
              </Pressable>
            }
          />
          <FloatingSurface>
            <Text style={[styles.empty, { fontFamily: family }]}>{t('stars.creators_sub')}</Text>
          </FloatingSurface>
        </View>
        <View>
          <SectionLabel
            title={t('stars.top_photos')}
            aside={
              <Pressable accessibilityRole="button" onPress={() => router.push('/leaderboard' as Href)}>
                <Text style={[styles.link, { fontFamily: family }]}>{t('common.see_all')}</Text>
              </Pressable>
            }
          />
          <FloatingSurface>
            <Text style={[styles.empty, { fontFamily: family }]}>{t('stars.empty')}</Text>
          </FloatingSurface>
        </View>
      </ScrollView>
      <FloatingSurface testID="stars-my-rank">
        <View style={styles.rank}>
          <View style={styles.rankCopy}>
            <Text style={[styles.rankTitle, { fontFamily: strong }]}>{t('stars.my_rank_title')}</Text>
            <Text style={[styles.rankSub, { fontFamily: family }]}>
              {t('stars.my_rank_photos_sub', { n: '\u20660\u2069' })}
            </Text>
          </View>
          <Text style={[styles.rankLikes, { fontFamily: strong }]}>{t('stars.likes_n', { n: '\u20660\u2069' })}</Text>
          <Text style={[styles.rankMark, { fontFamily: strong }]}>{'\u2066—\u2069'}</Text>
        </View>
      </FloatingSurface>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    gap: feedSep.grouped.gap,
  },
  rulesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  rules: {
    flex: 1,
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18,
  },
  reset: {
    borderRadius: 14,
    backgroundColor: colors.elevated,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  resetText: {
    color: colors.text,
    fontSize: 12,
  },
  hero: {
    minHeight: 140,
    padding: 14,
    justifyContent: 'flex-end',
    gap: 10,
  },
  crown: {
    alignSelf: 'flex-start',
    backgroundColor: colors.gold,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  crownText: {
    color: colors.ink,
    fontSize: 13,
  },
  empty: {
    padding: 14,
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
  },
  link: {
    color: colors.muted,
    fontSize: feedSep.sectionHeader.linkSize,
  },
  rank: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  rankMark: {
    color: colors.gold,
    fontSize: 18,
  },
  rankCopy: {
    flex: 1,
    gap: 2,
  },
  rankTitle: {
    color: colors.text,
    fontSize: 15,
  },
  rankSub: {
    color: colors.muted,
    fontSize: 12,
  },
  rankLikes: {
    color: colors.text,
    fontSize: 14,
  },
});
