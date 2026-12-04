import type { Href } from 'expo-router';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useLocale } from '@/components/i18n/LocaleProvider';
import { colors, font } from '@/constants/theme';
import type { FeedPhoto } from '@/lib/feed';
import { missingToNextLabel } from '@/lib/photo-rules';

export type HomeTab = 'public' | 'following' | 'theme';

export function HomeHeader({
  photos,
  viewerId,
  tab,
  onTab,
}: {
  photos: FeedPhoto[];
  viewerId: string | null;
  tab: HomeTab;
  onTab: (tab: HomeTab) => void;
}) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const heading = locale === 'en' ? font.englishBold : font.heading;
  const body = locale === 'en' ? font.english : font.regular;
  const stars = photos.filter((photo) => photo.stage === 'star').slice(0, 8);
  const mine = photos.find((photo) => viewerId && photo.owner_id === viewerId) ?? null;
  const missing = mine ? missingToNextLabel(mine.stage, mine.likes_count) : null;

  return (
    <View style={styles.wrap}>
      <View style={styles.starsHead}>
        <Text style={[styles.section, { fontFamily: heading }]}>{t('home.stars_title')}</Text>
        <Pressable accessibilityRole="button" onPress={() => router.push('/stars' as Href)}>
          <Text style={styles.link}>{t('home.stars_all')}</Text>
        </Pressable>
      </View>
      {stars.length === 0 ? (
        <Text style={[styles.empty, { fontFamily: body }]}>{t('stars.empty')}</Text>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.starRow}
        >
          {stars.map((photo) => (
            <View key={photo.id} style={styles.star}>
              <Text style={styles.starName}>{photo.username.slice(0, 1)}</Text>
            </View>
          ))}
        </ScrollView>
      )}
      {mine ? (
        <View style={styles.mine}>
          <Text style={[styles.mineTitle, { fontFamily: heading }]}>{t('home.mine_title')}</Text>
          {mine.privateUnavailable ? (
            <Text style={[styles.mineBody, { fontFamily: body }]}>{t('err.private_counts')}</Text>
          ) : missing ? (
            <Text style={[styles.mineBody, { fontFamily: body }]}>{missing}</Text>
          ) : (
            <Text style={[styles.mineBody, { fontFamily: body }]}>{t('common.only_you_card')}</Text>
          )}
        </View>
      ) : null}
      <View style={styles.tabs}>
        {(['public', 'following', 'theme'] as const).map((item) => (
          <Pressable
            key={item}
            accessibilityRole="button"
            accessibilityState={{ selected: tab === item }}
            onPress={() => onTab(item)}
            style={[styles.tab, tab === item && styles.tabOn]}
          >
            <Text
              style={[styles.tabLabel, { fontFamily: body }, tab === item && styles.tabLabelOn]}
            >
              {t(`home.tab_${item}`)}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: 16,
    paddingTop: 8,
    gap: 10,
  },
  starsHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  section: {
    fontFamily: font.heading,
    fontSize: 18,
    color: colors.text,
  },
  link: {
    fontFamily: font.medium,
    fontSize: 14,
    color: colors.gold,
  },
  empty: {
    fontFamily: font.regular,
    fontSize: 14,
    color: colors.muted,
  },
  starRow: {
    gap: 10,
  },
  star: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 2,
    borderColor: colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.elevated,
  },
  starName: {
    fontFamily: font.bold,
    color: colors.text,
    fontSize: 18,
  },
  mine: {
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 14,
    gap: 4,
  },
  mineTitle: {
    fontFamily: font.bold,
    fontSize: 16,
    color: colors.text,
  },
  mineBody: {
    fontFamily: font.regular,
    fontSize: 14,
    color: colors.muted,
  },
  tabs: {
    flexDirection: 'row',
    gap: 8,
  },
  tab: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.elevated,
  },
  tabOn: {
    backgroundColor: colors.gold,
  },
  tabLabel: {
    fontFamily: font.medium,
    fontSize: 14,
    color: colors.text,
  },
  tabLabelOn: {
    color: colors.ink,
  },
});
