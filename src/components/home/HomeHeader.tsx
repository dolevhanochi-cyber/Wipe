import { Image } from 'expo-image';
import type { Href } from 'expo-router';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useLocale } from '@/components/i18n/LocaleProvider';
import { Button } from '@/components/ui/Button';
import { feedSep } from '@/constants/feed-sep';
import { colors, font } from '@/constants/theme';
import { useBinUiEnabled } from '@/lib/bin-schema';
import { photoUrl, type FeedPhoto } from '@/lib/feed';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import {
  deletionDeadline,
  formatRemaining,
  missingToNextLabel,
  progressToNext,
  type PhotoStage,
} from '@/lib/photo-rules';

export type HomeTab = 'public' | 'following' | 'theme' | 'bin';

const binTabOn = require('@/assets/brand/bin/bin-tab-on.png');
const binTabOff = require('@/assets/brand/bin/bin-tab-off.png');

function nextStage(stage: PhotoStage): 'silver' | 'gold' | 'star' | null {
  if (stage === 'new') return 'silver';
  if (stage === 'silver') return 'gold';
  if (stage === 'gold') return 'star';
  return null;
}

export function HomeHeader({
  photos,
  viewerId,
  tab,
  onTab,
  nowMs,
  onRetry,
  binCount = 0,
}: {
  photos: FeedPhoto[];
  viewerId: string | null;
  tab: HomeTab;
  onTab: (tab: HomeTab) => void;
  nowMs: number;
  onRetry: () => void;
  /** Photos waiting in the bin tab. A green dot with the number shows when above 0. */
  binCount?: number;
}) {
  const { t } = useTranslation();
  const binOn = useBinUiEnabled(); // L-21: hides itself if the bin schema is missing
  const { locale } = useLocale();
  const heading = locale === 'en' ? font.englishBold : font.heading;
  const body = locale === 'en' ? font.english : font.regular;
  const stars = photos.filter((photo) => photo.stage === 'star' && !photo.demo).slice(0, 8);
  const mine =
    photos.find((photo) => viewerId && photo.owner_id === viewerId && !photo.demo) ?? null;
  const next = mine ? nextStage(mine.stage) : null;
  const missing = mine ? missingToNextLabel(mine.stage, mine.likes_count, mine.thresholds) : null;
  const progress = mine ? progressToNext(mine.stage, mine.likes_count, mine.thresholds) : null;
  const deadline = mine
    ? deletionDeadline({
        stage: mine.stage,
        expires_at: mine.expires_at,
        grace_until: mine.grace_until,
      })
    : null;
  const remaining = deadline ? formatRemaining(deadline.at, nowMs) : null;
  const thumb = mine?.localImage ? mine.localImage : mine ? photoUrl(mine.storage_path) : null;

  return (
    <View style={styles.wrap}>
      {/* F08: with no stars yet the row and its sentence stay on the stars screen only. */}
      {stars.length > 0 ? (
        <>
          <View style={styles.starsHead} testID="home-stars-head">
            <View style={styles.sectionTitle}>
              <View style={styles.sectionMark} />
              <Text style={[styles.section, { fontFamily: heading }]}>{t('home.stars_title')}</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/stars' as Href)}
              style={styles.linkHit}
            >
              <Text style={styles.link}>{t('home.stars_all')}</Text>
            </Pressable>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.starRow}
          >
            {stars.map((photo) => (
              <View key={photo.id} style={styles.star}>
                {/* Initials stand in until profile avatars exist. */}
                <Text style={styles.starName}>{photo.username.slice(0, 1)}</Text>
              </View>
            ))}
          </ScrollView>
        </>
      ) : null}
      {mine ? (
        <View style={styles.mine} testID="owner-card">
          <View style={styles.mineRow}>
            {typeof thumb === 'number' || thumb ? (
              <Image
                testID="owner-thumb"
                alt=""
                accessibilityLabel=""
                accessible={false}
                source={typeof thumb === 'number' ? thumb : { uri: thumb ?? '' }}
                style={styles.thumb}
                contentFit="cover"
              />
            ) : (
              <View testID="owner-thumb" style={styles.thumb} />
            )}
            <View style={styles.mineCopy}>
              <Text style={[styles.mineTitle, { fontFamily: heading }]}>
                {next
                  ? t('home.mine_title', { stage: t(`stage.${next}`) })
                  : t('home.mine_title_star')}
              </Text>
              {missing ? (
                <Text style={[styles.mineBody, { fontFamily: body }]}>{missing}</Text>
              ) : null}
              {remaining ? (
                <Text
                  testID="owner-timer"
                  style={[styles.mineBody, { fontFamily: body }, deadline?.danger && styles.danger]}
                >
                  {deadline?.danger ? t('time.danger', { t: remaining }) : remaining}
                </Text>
              ) : null}
            </View>
          </View>
          {progress && progress.target !== null ? (
            <View testID="owner-progress" style={styles.track}>
              <View
                style={[
                  styles.fill,
                  {
                    width: `${Math.round((progress?.ratio ?? 0) * 100)}%`,
                    backgroundColor:
                      mine.stage === 'silver'
                        ? colors.stage.silver
                        : mine.stage === 'gold'
                          ? colors.stage.gold
                          : colors.gold,
                  },
                ]}
              />
            </View>
          ) : null}
          <View style={styles.lockRow} testID="owner-lock">
            <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
              <Path
                d="M8 11V8a4 4 0 0 1 8 0v3"
                stroke={colors.gold}
                strokeWidth={1.8}
                strokeLinecap="round"
              />
              <Path
                d="M7 11h10v8a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1v-8z"
                stroke={colors.gold}
                strokeWidth={1.8}
              />
            </Svg>
            <Text testID="owner-private" style={[styles.mineBody, { fontFamily: body }]}>
              {t('common.only_you')}
            </Text>
          </View>
          {mine.privateUnavailable ? (
            <View style={styles.retry}>
              <Text style={[styles.mineBody, { fontFamily: body }]}>{t('err.private_counts')}</Text>
              <Button
                label={t('common.retry')}
                variant="secondary"
                onPress={onRetry}
                testID="feed-retry"
              />
            </View>
          ) : null}
        </View>
      ) : null}
      <View style={styles.tabs}>
        {(['public', 'following', 'theme', 'bin'] as const)
          .filter((item) => item !== 'following' || PRODUCT_CONFIG.followingTabEnabled)
          .filter((item) => item !== 'bin' || binOn)
          .map((item) => (
          <Pressable
            key={item}
            accessibilityRole="button"
            accessibilityLabel={item === 'bin' ? t('a11y.bin_tab') : undefined}
            accessibilityState={{ selected: tab === item }}
            testID={`home-tab-${item}`}
            onPress={() => onTab(item)}
            style={[styles.tab, tab === item && styles.tabOn]}
          >
            <Text
              style={[styles.tabLabel, { fontFamily: body }, tab === item && styles.tabLabelOn]}
            >
              {t(`home.tab_${item}`)}
            </Text>
            {item === 'bin' ? (
              <Image
                alt=""
                accessibilityLabel=""
                source={tab === 'bin' ? binTabOn : binTabOff}
                style={styles.binIcon}
                contentFit="contain"
              />
            ) : null}
            {item === 'bin' && binCount > 0 ? (
              <View style={styles.binBadge} testID="bin-count">
                <Text style={styles.binBadgeText}>{binCount > 9 ? '9+' : binCount}</Text>
              </View>
            ) : null}
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingTop: 8,
    gap: 10,
  },
  starsHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: feedSep.sectionHeader.paddingTop,
    paddingHorizontal: feedSep.sectionHeader.paddingX,
    paddingBottom: feedSep.sectionHeader.paddingBottom,
  },
  sectionTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: feedSep.sectionHeader.markerGap,
  },
  sectionMark: {
    width: feedSep.sectionHeader.markerWidth,
    height: feedSep.sectionHeader.markerHeight,
    borderRadius: feedSep.sectionHeader.markerRadius,
    backgroundColor: feedSep.sectionHeader.markerColor,
  },
  section: {
    fontFamily: font.heading,
    fontSize: feedSep.sectionHeader.titleSize,
    color: colors.text,
  },
  linkHit: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  link: {
    fontFamily: font.medium,
    fontSize: 14,
    color: colors.link,
  },
  starRow: {
    gap: 10,
    paddingHorizontal: 16,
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
    marginHorizontal: feedSep.card.marginX,
    backgroundColor: feedSep.card.surfaceTop,
    borderRadius: feedSep.card.radius,
    borderWidth: 1,
    borderColor: feedSep.card.borderColor,
    boxShadow: feedSep.card.shadow,
    padding: 14,
    gap: 10,
  },
  mineRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
  },
  thumb: {
    width: 56,
    height: 72,
    borderRadius: 12,
    backgroundColor: colors.elevated,
  },
  mineCopy: {
    flex: 1,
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
  danger: {
    color: colors.danger,
  },
  track: {
    height: 8,
    borderRadius: 999,
    backgroundColor: colors.elevated,
    overflow: 'hidden',
  },
  fill: {
    height: 8,
    borderRadius: 999,
  },
  lockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  retry: {
    gap: 8,
  },
  tabs: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
    paddingHorizontal: 16,
  },
  tab: {
    borderRadius: 999,
    paddingHorizontal: 12,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.elevated,
  },
  tabOn: {
    backgroundColor: colors.gold,
  },
  binIcon: {
    width: 20,
    height: 20,
  },
  binBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.like,
  },
  binBadgeText: {
    fontFamily: font.bold,
    fontSize: 11,
    color: colors.ink,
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
