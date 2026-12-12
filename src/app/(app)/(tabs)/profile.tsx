import { Image } from 'expo-image';
import type { Href } from 'expo-router';
import { router, useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IosInstallHint } from '@/components/IosInstallHint';
import { ProfileBio } from '@/components/profile/ProfileBio';
import { UserFace } from '@/components/ui/UserFace';
import { useAuth } from '@/auth/AuthProvider';
import { useLocale } from '@/components/i18n/LocaleProvider';
import { FloatingSurface } from '@/components/shell/FloatingSurface';
import { SectionLabel } from '@/components/shell/SectionLabel';
import { Button } from '@/components/ui/Button';
import { gradientBg } from '@/constants/colors';
import { feedSep } from '@/constants/feed-sep';
import { cubeFrame, PHOTO_CUBE } from '@/constants/photo-cube';
import { TAB_SCROLL_INDICATOR_INSETS, tabScrollPaddingStyle } from '@/constants/tabbar';
import { photoScrimPill } from '@/constants/photo-scrim';
import { colors, font } from '@/constants/theme';
import { adminBadgeLabel } from '@/lib/admin';
import { avatarSource } from '@/lib/avatar-url';
import { loadOwnPhotos, photoUrl, type FeedPhoto } from '@/lib/feed';
import { photoDetailVisibility, deletionDeadline, formatRemaining, missingToNextLabel, progressToNext } from '@/lib/photo-rules';
import { subscribePhotoRefresh } from '@/lib/photo-refresh';
import { bioEnabled, loadOwnBio, takeProfileSaved } from '@/lib/bio';
import { loadOwnNames, profileEditEnabled, shownName } from '@/lib/edit-profile';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { loadStarWeeks } from '@/lib/weekly-stars';
import { achieveNumbers, achieveSub } from '@/lib/achievements';
import { defaultUploadThresholds, loadUploadThresholds } from '@/lib/thresholds';

type ProfileTab = 'gallery' | 'ontheway' | 'favorites';

export default function ProfileScreen() {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const { session, profile, preview, isAdmin } = useAuth();
  const userId = session?.user.id ?? null;
  const username = profile?.username ?? (preview ? t('err.preview_name') : t('nav.profile'));
  const badge = adminBadgeLabel(Boolean(profile?.is_admin));
  const [ownPhotos, setOwnPhotos] = useState<FeedPhoto[]>([]);
  const [galleryError, setGalleryError] = useState<string | null>(null);
  const [gridWidth, setGridWidth] = useState(0);
  const [galleryLoaded, setGalleryLoaded] = useState(false);
  const [nowMs] = useState(() => Date.now());
  const [tab, setTab] = useState<ProfileTab>('gallery');
  const [starWeeks, setStarWeeks] = useState(0);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [bio, setBio] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState(false);
  // With 63 or the bio on, "עריכת פרופיל" opens the edit screen; otherwise settings, as before.
  const editHref = profileEditEnabled() || bioEnabled() ? '/settings/profile' : '/settings';
  const insets = useSafeAreaInsets();
  const family = locale === 'en' ? font.english : font.regular;
  const strong = locale === 'en' ? font.englishBold : font.bold;
  const owner = photoDetailVisibility(userId ?? (preview ? 'preview' : null), userId ?? (preview ? 'preview' : ''));
  const kept = ownPhotos.filter((photo) => photo.stage !== 'new');
  const live = ownPhotos.filter((photo) => photo.stage === 'new' || photo.stage === 'silver');
  const silver = ownPhotos.filter((photo) => photo.stage === 'silver').length;
  const gold = ownPhotos.filter((photo) => photo.stage === 'gold').length;
  const star = ownPhotos.filter((photo) => photo.stage === 'star').length;
  const banner = ownPhotos.find((photo) => photo.stage === 'gold' || photo.stage === 'star');

  const reloadGallery = useCallback(() => {
    if (!userId) return undefined;
    let active = true;
    loadOwnPhotos(userId)
      .then((next) => {
        if (!active) return;
        setOwnPhotos(next);
        setGalleryError(null);
        setGalleryLoaded(true);
      })
      .catch(() => {
        if (!active) return;
        setGalleryError(t('err.gallery'));
      });
    return () => {
      active = false;
    };
  }, [userId, t]);

  useFocusEffect(reloadGallery);
  useFocusEffect(
    useCallback(() => {
      if (!userId) return undefined;
      let active = true;
      void loadStarWeeks(userId).then((n) => {
        if (active) setStarWeeks(n);
      });
      return () => {
        active = false;
      };
    }, [userId]),
  );
  useFocusEffect(
    useCallback(() => {
      if (!userId || !profileEditEnabled()) return undefined;
      let active = true;
      loadOwnNames(userId)
        .then((names) => {
          if (active) setDisplayName(names.displayName);
        })
        .catch(() => {
          if (active) setDisplayName(null);
        });
      return () => {
        active = false;
      };
    }, [userId]),
  );
  useFocusEffect(
    useCallback(() => {
      if (takeProfileSaved()) setSavedNote(true);
      if (!userId || !bioEnabled()) return undefined;
      let active = true;
      loadOwnBio(userId)
        .then((next) => {
          if (active) setBio(next);
        })
        .catch(() => undefined);
      return () => {
        active = false;
      };
    }, [userId]),
  );
  useEffect(() => {
    if (!savedNote) return undefined;
    const timer = setTimeout(() => setSavedNote(false), 2500);
    return () => clearTimeout(timer);
  }, [savedNote]);
  useEffect(() => subscribePhotoRefresh(() => void reloadGallery()), [reloadGallery]);
  // F24: what silver / gold / star mean, from the live goals (decision 23 makes them adjustable).
  const [goals, setGoals] = useState(defaultUploadThresholds);
  useEffect(() => {
    let active = true;
    void loadUploadThresholds()
      .then((value) => {
        if (active) setGoals(value);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  return (
    <ScrollView
      style={styles.screen}
      scrollIndicatorInsets={TAB_SCROLL_INDICATOR_INSETS}
      contentContainerStyle={[styles.content, { paddingBottom: tabScrollPaddingStyle(insets.bottom, Platform.OS) as number }]}
      testID="profile-screen"
    >
      <FloatingSurface testID="profile-identity">
        <View style={styles.identity}>
          <View style={styles.avatarRing}>
            <UserFace
              face={profile?.avatar_face}
              uri={avatarSource(profile?.avatar_url)}
              letter={username.slice(0, 1)}
              style={styles.avatar}
              letterStyle={[styles.avatarLetter, { fontFamily: strong }]}
              testID="profile-avatar"
            />
          </View>
          <View style={styles.stats}>
            <Stat n={ownPhotos.length} label={t('common.photos')} family={family} strong={strong} />
            {PRODUCT_CONFIG.followingTabEnabled ? (
              <>
                <Stat n={0} label={t('common.followers')} family={family} strong={strong} />
                <Stat n={0} label={t('common.following_count')} family={family} strong={strong} />
              </>
            ) : null}
          </View>
        </View>
        <Text style={[styles.name, { fontFamily: strong }]} testID="profile-name">
          {displayName?.trim() ? `\u2068${shownName(displayName, username)}\u2069` : `\u2066${username}\u2069`}
        </Text>
        {badge ? (
          <Text style={[styles.badge, { fontFamily: family }]} testID="admin-badge">
            {badge}
          </Text>
        ) : null}
        {starWeeks > 0 ? (
          <Text style={[styles.crownLine, { fontFamily: strong }]} testID="profile-star-weeks">
            {t('stars.crown_x', { n: `\u2066${starWeeks}\u2069` })}
          </Text>
        ) : null}
        {bioEnabled() ? (
          <ProfileBio
            bio={bio}
            own
            family={family}
            onAdd={() => router.push('/settings/profile?focus=bio' as Href)}
          />
        ) : null}
        {savedNote ? (
          <Text style={[styles.savedNote, { fontFamily: family }]} accessibilityLiveRegion="polite" testID="profile-saved">
            {t('profile.bio_saved')}
          </Text>
        ) : null}
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            testID="open-settings"
            onPress={() => router.push(editHref as Href)}
            style={styles.action}
          >
            <Text style={[styles.actionText, { fontFamily: strong }]}>{t('profile.edit')}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.action}>
            <Text style={[styles.actionText, { fontFamily: strong }]}>{t('profile.share')}</Text>
          </Pressable>
        </View>
      </FloatingSurface>

      {isAdmin ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/admin' as Href)}
          testID="admin-entry"
          style={styles.adminLink}
        >
          <Text style={[styles.adminText, { fontFamily: family }]}>{t('screen.manage')}</Text>
        </Pressable>
      ) : null}

      {/* F34: the iPhone install line once more after sign-in, closable. */}
      <IosInstallHint card />
      <SectionLabel title={t('profile.achievements')} />
      <Text style={[styles.hint, styles.achieveSub, { fontFamily: family }]} testID="profile-achieve-sub">
        {achieveSub(String(t('profile.achieve_sub', achieveNumbers(goals))))}
      </Text>
      <FloatingSurface>
        <View style={styles.achieve}>
          <Achieve n={silver} label={t('stage.silver')} color={colors.stage.silver} strong={strong} family={family} />
          <View style={styles.vdiv} />
          <Achieve n={gold} label={t('stage.gold')} color={colors.stage.gold} strong={strong} family={family} />
          <View style={styles.vdiv} />
          <Achieve n={star} label={t('stage.star')} color={colors.stage.star} strong={strong} family={family} />
        </View>
      </FloatingSurface>

      {banner ? (
        <View style={styles.banner}>
          <Text style={[styles.bannerTitle, { fontFamily: strong }]}>
            {t('gold.body', { t: banner.caption || t('stage.gold') })}
          </Text>
          <Text style={[styles.bannerSub, { fontFamily: family }]}>{t('gold.sub')}</Text>
        </View>
      ) : null}

      <View style={styles.tabs}>
        <TabButton
          id="gallery"
          label={t('profile.tab_gallery')}
          active={tab === 'gallery'}
          onPress={() => setTab('gallery')}
          family={strong}
        />
        {owner.showProgress ? (
          <TabButton
            id="ontheway"
            label={`${t('profile.live_now')} \u2066${live.length}\u2069`}
            active={tab === 'ontheway'}
            onPress={() => setTab('ontheway')}
            family={strong}
          />
        ) : null}
        <TabButton
          id="favorites"
          label={t('profile.tab_favorites')}
          active={tab === 'favorites'}
          onPress={() => setTab('favorites')}
          family={strong}
        />
      </View>

      {galleryError ? (
        <View style={styles.galleryError}>
          <Text style={[styles.error, { fontFamily: family }]}>{galleryError}</Text>
          <Button
            label={t('common.retry')}
            variant="secondary"
            onPress={() => void reloadGallery()}
            testID="own-photos-retry"
          />
        </View>
      ) : null}

      {tab === 'gallery' ? (
        <FloatingSurface testID="profile-gallery">
          {!galleryError && galleryLoaded && kept.length === 0 ? (
            <Text style={[styles.empty, { fontFamily: family }]}>{t('profile.empty_gallery')}</Text>
          ) : null}
          {!galleryLoaded && !galleryError ? (
            <Text style={[styles.empty, { fontFamily: family }]}>{t('profile.empty_gallery')}</Text>
          ) : null}
          {kept.length > 0 ? (
            <View
              style={styles.grid}
              testID="profile-gallery-grid"
              onLayout={(event) => setGridWidth(event.nativeEvent.layout.width)}
            >
              {kept.map((photo) => (
                <GalleryTile key={photo.id} photo={photo} family={family} size={galleryTileSize(gridWidth)} />
              ))}
            </View>
          ) : null}
        </FloatingSurface>
      ) : null}

      {tab === 'ontheway' && owner.showProgress ? (
        <View testID="profile-ontheway">
          <SectionLabel
            compact
            title={t('profile.live_now')}
            aside={
              <View style={styles.chip}>
                <Text style={[styles.chipText, { fontFamily: family }]}>
                  {`\u2066${live.length}/${PRODUCT_CONFIG.maxLivePhotos}\u2069`}
                </Text>
              </View>
            }
          />
          {live.length === 0 ? (
            <FloatingSurface>
              <Text style={[styles.empty, { fontFamily: family }]}>{t('err.own_empty')}</Text>
            </FloatingSurface>
          ) : (
            live.map((photo) => (
              <View key={photo.id} style={styles.liveGap}>
                <LiveRow photo={photo} nowMs={nowMs} family={family} strong={strong} showDowns={owner.showDowns} />
              </View>
            ))
          )}
          <SectionLabel
            compact
            title={t('bin.badge')}
            aside={
              <View style={styles.chip}>
                <Text style={[styles.chipText, { fontFamily: family }]}>{'\u20660\u2069'}</Text>
              </View>
            }
          />
          <FloatingSurface>
            <Text style={[styles.empty, { fontFamily: family }]}>{t('bin.badge')}</Text>
          </FloatingSurface>
          <Text style={[styles.hint, { fontFamily: family }]}>{t('profile.owner_hint')}</Text>
        </View>
      ) : null}

      {tab === 'favorites' ? (
        <FloatingSurface>
          <Text style={[styles.empty, { fontFamily: family }]}>{t('profile.empty_fav')}</Text>
        </FloatingSurface>
      ) : null}
    </ScrollView>
  );
}

function Stat({
  n,
  label,
  family,
  strong,
}: {
  n: number;
  label: string;
  family: string;
  strong: string;
}) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statN, { fontFamily: strong }]}>{`\u2066${n}\u2069`}</Text>
      <Text style={[styles.statLabel, { fontFamily: family }]}>{label}</Text>
    </View>
  );
}

function Achieve({
  n,
  label,
  color,
  strong,
  family,
}: {
  n: number;
  label: string;
  color: string;
  strong: string;
  family: string;
}) {
  return (
    <View style={styles.achieveCell}>
      <Text style={[styles.achieveN, { fontFamily: strong }]}>{`\u2066${n}\u2069`}</Text>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[styles.achieveLabel, { fontFamily: family }]}>{label}</Text>
    </View>
  );
}

function TabButton({
  id,
  label,
  active,
  onPress,
  family,
}: {
  id: ProfileTab;
  label: string;
  active: boolean;
  onPress: () => void;
  family: string;
}) {
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      aria-selected={active}
      testID={`profile-tab-${id}`}
      onPress={onPress}
      style={[styles.tab, active && styles.tabOn]}
    >
      <Text style={[styles.tabText, { fontFamily: family }, active && styles.tabTextOn]}>{label}</Text>
    </Pressable>
  );
}

/** Three cubes per row: (grid - 2 * padding - 2 * gap) / 3 (sep.photo_cube.S). */
function galleryTileSize(gridWidth: number): number | undefined {
  if (gridWidth <= 0) return undefined;
  const { galleryGap, galleryPadding } = PHOTO_CUBE.S;
  return Math.floor((gridWidth - galleryPadding * 2 - galleryGap * 2) / 3);
}

function GalleryTile({ photo, family, size }: { photo: FeedPhoto; family: string; size?: number }) {
  const uri = photo.localImage ? null : photoUrl(photo.storage_path);
  return (
    <View testID="gallery-cube" style={[styles.tile, size ? { width: size } : null]}>
      <View style={styles.tileClip}>
        {photo.localImage ? (
          <Image source={photo.localImage} style={styles.tileImage} contentFit="cover" />
        ) : uri ? (
          <Image source={{ uri }} style={styles.tileImage} contentFit="cover" />
        ) : (
          <View style={styles.tileImage} />
        )}
      </View>
      <Text style={[styles.tileLikes, { fontFamily: family }]}>{`\u2066${photo.likes_count}\u2069`}</Text>
    </View>
  );
}

function LiveRow({
  photo,
  nowMs,
  family,
  strong,
  showDowns,
}: {
  photo: FeedPhoto;
  nowMs: number;
  family: string;
  strong: string;
  showDowns: boolean;
}) {
  const deadline = deletionDeadline(photo);
  const remaining = deadline ? formatRemaining(deadline.at, nowMs) : null;
  const progress = progressToNext(photo.stage, photo.likes_count, photo.thresholds);
  const missing = missingToNextLabel(photo.stage, photo.likes_count, photo.thresholds);
  const uri = photo.localImage ? null : photoUrl(photo.storage_path);
  return (
    <FloatingSurface>
      <View style={styles.live}>
        {photo.localImage ? (
          <Image source={photo.localImage} style={styles.thumb} contentFit="cover" />
        ) : uri ? (
          <Image source={{ uri }} style={styles.thumb} contentFit="cover" />
        ) : (
          <View style={styles.thumb} />
        )}
        <View style={styles.liveCopy}>
          <Text style={[styles.liveTitle, { fontFamily: strong }]} numberOfLines={1}>
            {photo.caption || ''}
          </Text>
          <Text style={[styles.liveMeta, { fontFamily: family }]}>
            {`\u2066${photo.likes_count}\u2069`}
            {showDowns && photo.downs_count !== null ? `  \u2066${photo.downs_count}\u2069` : ''}
            {missing ? `  ${missing}` : ''}
          </Text>
          {remaining ? <Text style={[styles.liveMeta, { fontFamily: family }]}>{remaining}</Text> : null}
          {progress.target !== null ? (
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${Math.round(progress.ratio * 100)}%` }]} />
            </View>
          ) : null}
        </View>
      </View>
    </FloatingSurface>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    paddingTop: 8,
    gap: feedSep.grouped.gap,
  },
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
  },
  avatarRing: {
    width: 88,
    height: 88,
    borderRadius: 44,
    borderWidth: 2,
    borderColor: colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatar: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.elevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: {
    fontSize: 28,
    color: colors.text,
  },
  stats: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  stat: {
    alignItems: 'center',
    gap: 2,
  },
  statN: {
    color: colors.text,
    fontSize: 20,
  },
  statLabel: {
    color: colors.muted,
    fontSize: 12,
  },
  name: {
    color: colors.text,
    fontSize: 18,
    paddingHorizontal: 14,
  },
  crownLine: {
    alignSelf: 'flex-start',
    marginHorizontal: 14,
    marginTop: 6,
    color: colors.link,
    fontSize: 13,
  },
  badge: {
    alignSelf: 'flex-start',
    marginHorizontal: 14,
    marginTop: 6,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.text,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    fontSize: 12,
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
    padding: 14,
  },
  action: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: colors.elevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: {
    color: colors.text,
    fontSize: 14,
  },
  adminLink: {
    paddingHorizontal: 16,
  },
  adminText: {
    color: colors.text,
    fontSize: 15,
  },
  achieve: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
  },
  achieveCell: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  achieveN: {
    color: colors.text,
    fontSize: 18,
  },
  achieveLabel: {
    color: colors.muted,
    fontSize: 12,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  vdiv: {
    width: 1,
    height: 36,
    backgroundColor: feedSep.grouped.divider,
  },
  banner: {
    marginHorizontal: feedSep.grouped.marginX,
    borderRadius: feedSep.grouped.radius,
    borderWidth: 1,
    borderColor: colors.gold,
    padding: 14,
    gap: 4,
    // theme_b banner_gold: a 14% gold wash on the card surface.
    backgroundColor: colors.cardTop,
    ...gradientBg('linear-gradient(rgba(255,201,40,.14), rgba(255,201,40,.14))'),
  },
  bannerTitle: {
    color: colors.text,
    fontSize: 15,
  },
  bannerSub: {
    color: colors.muted,
    fontSize: 13,
  },
  tabs: {
    flexDirection: 'row',
    marginHorizontal: 10,
    gap: 8,
  },
  tab: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabOn: {
    borderBottomColor: colors.gold,
  },
  tabText: {
    color: colors.muted,
    fontSize: 14,
  },
  tabTextOn: {
    color: colors.text,
  },
  empty: {
    padding: 16,
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
  },
  galleryError: {
    marginHorizontal: 16,
    gap: 12,
  },
  error: {
    color: colors.danger,
    fontSize: 15,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: PHOTO_CUBE.S.galleryPadding,
    gap: PHOTO_CUBE.S.galleryGap,
  },
  /** Raised cube S (decision 66): the tile itself stays unclipped so the thickness and shadow show. */
  tile: {
    width: '30%',
    aspectRatio: 1,
    backgroundColor: colors.sunken,
    ...cubeFrame('S'),
  },
  tileClip: {
    flex: 1,
    borderRadius: PHOTO_CUBE.S.radius - PHOTO_CUBE.S.borderWidth,
    overflow: 'hidden',
  },
  tileImage: {
    width: '100%',
    height: '100%',
  },
  tileLikes: {
    ...photoScrimPill,
    position: 'absolute',
    left: 6,
    bottom: 6,
    fontSize: 12,
  },
  chip: {
    minHeight: feedSep.sectionHeaderCompact.chipHeight,
    borderRadius: feedSep.sectionHeaderCompact.chipRadius,
    backgroundColor: feedSep.sectionHeaderCompact.chipBg,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: {
    color: colors.text,
    fontSize: 12,
  },
  liveGap: {
    marginBottom: 8,
  },
  live: {
    flexDirection: 'row',
    gap: 10,
    padding: 12,
    alignItems: 'center',
  },
  thumb: {
    width: 54,
    height: 54,
    borderRadius: 12,
    backgroundColor: colors.elevated,
  },
  liveCopy: {
    flex: 1,
    gap: 4,
  },
  liveTitle: {
    color: colors.text,
    fontSize: 15,
  },
  liveMeta: {
    color: colors.muted,
    fontSize: 12,
  },
  track: {
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.elevated,
    overflow: 'hidden',
  },
  fill: {
    height: 4,
    backgroundColor: colors.gold,
  },
  achieveSub: {
    marginHorizontal: 16,
    marginBottom: 8,
  },
  savedNote: {
    color: colors.successText,
    fontSize: 13,
    paddingHorizontal: 14,
    marginBottom: 8,
  },
  hint: {
    textAlign: 'center',
    color: colors.muted,
    fontSize: 13,
    paddingHorizontal: 20,
    paddingTop: 8,
  },
});
