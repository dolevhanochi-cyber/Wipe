import { Image } from 'expo-image';
import type { Href } from 'expo-router';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { UserFace } from '@/components/ui/UserFace';
import { useLocale } from '@/components/i18n/LocaleProvider';
import { FloatingSurface } from '@/components/shell/FloatingSurface';
import { SectionLabel } from '@/components/shell/SectionLabel';
import { feedSep } from '@/constants/feed-sep';
import { TAB_SCROLL_INDICATOR_INSETS, tabScrollPaddingStyle } from '@/constants/tabbar';
import { photoScrim, photoScrimPanel, photoScrimPill } from '@/constants/photo-scrim';
import { colors, font } from '@/constants/theme';
import { avatarSource } from '@/lib/avatar-url';
import { photoUrl } from '@/lib/feed';
import { profileHref } from '@/lib/profile-link';
import {
  compactLikes,
  daysUntilReset,
  emptyWeeklyStars,
  fullLikes,
  loadWeeklyStars,
  starSections,
  type StarCreator,
  type WeeklyStars,
} from '@/lib/weekly-stars';

const iso = (value: string) => `\u2066${value}\u2069`;

function Face({
  person,
  size,
}: {
  person: Pick<StarCreator, 'avatarUrl' | 'avatarFace' | 'username'>;
  size: number;
}) {
  const frame = { width: size, height: size, borderRadius: size / 2 };
  return (
    <UserFace
      face={person.avatarFace}
      uri={avatarSource(person.avatarUrl)}
      letter={person.username.slice(0, 1)}
      style={[styles.face, frame]}
      letterStyle={[styles.faceLetter, { fontFamily: font.bold }]}
    />
  );
}

export default function StarsScreen() {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const family = locale === 'en' ? font.english : font.regular;
  const strong = locale === 'en' ? font.englishBold : font.bold;
  const insets = useSafeAreaInsets();
  const [stars, setStars] = useState<WeeklyStars>(emptyWeeklyStars);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      loadWeeklyStars()
        .then((next) => {
          if (live) setStars(next);
        })
        .catch(() => {
          // The board could not be read: the screen stays on the empty week.
          if (live) setStars(emptyWeeklyStars());
        });
      return () => {
        live = false;
      };
    }, []),
  );

  const days = daysUntilReset(new Date(), stars.me?.resetsAt);
  const { hero, topPhotos, topCreators } = starSections(stars);
  const heroUri = hero ? photoUrl(hero.storagePath) : null;
  const me = stars.me;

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
            {heroUri ? <Image alt="" accessibilityLabel="" source={{ uri: heroUri }} style={styles.heroImage} contentFit="cover" /> : null}
            <View style={styles.crown}>
              <Text style={[styles.crownText, { fontFamily: strong }]}>{t('stars.photo_of_week')}</Text>
            </View>
            {hero ? (
              <Pressable
                accessibilityRole="link"
                onPress={() => router.push(profileHref(hero.username) as Href)}
                style={styles.heroFoot}
                testID="stars-hero"
              >
                <Face person={hero} size={36} />
                <View style={styles.heroWho}>
                  <Text style={[styles.heroName, { fontFamily: strong }]} numberOfLines={1}>
                    {hero.displayName ?? hero.username}
                  </Text>
                  <Text style={[styles.heroHandle, { fontFamily: font.english }]} numberOfLines={1}>
                    {iso(`@${hero.username}`)}
                  </Text>
                </View>
                <Text style={[styles.heroLikes, { fontFamily: strong }]} accessibilityLabel={t('stars.likes_n', { n: hero.likes })}>
                  {iso(fullLikes(hero.likes))}
                </Text>
              </Pressable>
            ) : (
              <Text style={[styles.empty, { fontFamily: family }]}>{t('stars.empty')}</Text>
            )}
          </View>
        </FloatingSurface>
        {/* F19: in the content, not pinned behind the tab bar. */}
        <FloatingSurface testID="stars-my-rank">
          <View style={styles.rank}>
            <View style={styles.rankCopy}>
              <Text style={[styles.rankTitle, { fontFamily: strong }]}>{t('stars.my_rank_title')}</Text>
              <Text style={[styles.rankSub, { fontFamily: family }]}>
                {me?.photoRank != null && me.photoRank <= me.topN
                  ? t('stars.my_rank_creators_sub')
                  : t('stars.my_rank_photos_sub', { n: iso(String(me?.photoToTop ?? 0)) })}
              </Text>
            </View>
            <Text style={[styles.rankLikes, { fontFamily: strong }]}>
              {t('stars.likes_n', { n: iso(fullLikes(me?.photoLikes ?? 0)) })}
            </Text>
            <Text style={[styles.rankMark, { fontFamily: strong }]} testID="stars-my-rank-mark">
              {iso(me?.photoRank != null ? `#${me.photoRank}` : '—')}
            </Text>
          </View>
        </FloatingSurface>
        <View>
          <SectionLabel
            title={t('stars.top_creators')}
            aside={
              <Pressable accessibilityRole="button" onPress={() => router.push('/leaderboard' as Href)} style={styles.linkHit}>
                <Text style={[styles.link, { fontFamily: family }]}>{t('common.see_all')}</Text>
              </Pressable>
            }
          />
          {topCreators.length > 0 ? (
            <View style={styles.cards} testID="stars-creators">
              {topCreators.map((person) => (
                <FloatingSurface key={person.ownerId} style={styles.cardSlot}>
                  <Pressable
                    accessibilityRole="link"
                    onPress={() => router.push(profileHref(person.username) as Href)}
                    style={styles.creator}
                    testID={`stars-creator-${person.ownerId}`}
                  >
                    <Face person={person} size={56} />
                    <Text style={[styles.creatorName, { fontFamily: font.englishBold }]} numberOfLines={1}>
                      {person.username}
                    </Text>
                    <Text style={[styles.creatorLikes, { fontFamily: strong }]}>
                      {t('stars.likes_n', { n: iso(compactLikes(person.likes)) })}
                    </Text>
                  </Pressable>
                </FloatingSurface>
              ))}
            </View>
          ) : (
            <FloatingSurface>
              <Text style={[styles.empty, { fontFamily: family }]} testID="stars-creators-empty">{t('stars.empty_creators')}</Text>
            </FloatingSurface>
          )}
        </View>
        <View>
          <SectionLabel
            title={t('stars.top_photos')}
            aside={
              <Pressable accessibilityRole="button" onPress={() => router.push('/leaderboard' as Href)} style={styles.linkHit}>
                <Text style={[styles.link, { fontFamily: family }]}>{t('common.see_all')}</Text>
              </Pressable>
            }
          />
          {topPhotos.length > 0 ? (
            <View style={styles.cards} testID="stars-photos">
              {topPhotos.map((item) => {
                const uri = photoUrl(item.storagePath);
                return (
                  <FloatingSurface key={item.photoId} style={styles.cardSlot}>
                    <Pressable
                      accessibilityRole="link"
                      accessibilityLabel={item.username}
                      onPress={() => router.push(profileHref(item.username) as Href)}
                      style={styles.tile}
                      testID={`stars-photo-${item.photoId}`}
                    >
                      {uri ? <Image alt="" accessibilityLabel="" source={{ uri }} style={styles.tileImage} contentFit="cover" /> : null}
                      <Text style={[styles.tileLikes, { fontFamily: strong }]} accessibilityLabel={t('stars.likes_n', { n: item.likes })}>
                        {iso(fullLikes(item.likes))}
                      </Text>
                    </Pressable>
                  </FloatingSurface>
                );
              })}
            </View>
          ) : (
            <FloatingSurface>
              <Text style={[styles.empty, { fontFamily: family }]} testID="stars-photos-empty">{t('stars.empty_photos')}</Text>
            </FloatingSurface>
          )}
        </View>
      </ScrollView>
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
    overflow: 'hidden',
  },
  heroImage: {
    ...StyleSheet.absoluteFill,
  },
  heroFoot: {
    ...photoScrimPanel,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  heroWho: {
    flex: 1,
    gap: 2,
  },
  heroName: {
    color: photoScrim.text,
    fontSize: 15,
  },
  heroHandle: {
    color: photoScrim.textMuted,
    fontSize: 12,
  },
  heroLikes: {
    color: photoScrim.text,
    fontSize: 18,
  },
  face: {
    backgroundColor: colors.elevated,
    borderWidth: 1.5,
    borderColor: colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  faceLetter: {
    color: colors.text,
  },
  cards: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: feedSep.grouped.marginX,
  },
  cardSlot: {
    flex: 1,
    marginHorizontal: 0,
  },
  creator: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: 14,
    paddingHorizontal: 8,
  },
  creatorName: {
    color: colors.text,
    fontSize: 14,
  },
  creatorLikes: {
    color: colors.link,
    fontSize: 12,
  },
  tile: {
    aspectRatio: 1,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  tileImage: {
    ...StyleSheet.absoluteFill,
  },
  tileLikes: {
    ...photoScrimPill,
    alignSelf: 'flex-start',
    margin: 8,
    fontSize: 13,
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
  linkHit: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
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
    color: colors.link,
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
