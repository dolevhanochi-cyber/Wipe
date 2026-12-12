import type { Href } from 'expo-router';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthProvider';
import { BlockDialog } from '@/components/account/BlockDialog';
import { ReportReasons } from '@/components/account/ReportReasons';
import { useLocale } from '@/components/i18n/LocaleProvider';
import { Achieve, GalleryTile, galleryTileSize, Stat } from '@/components/profile/parts';
import { ProfileBio } from '@/components/profile/ProfileBio';
import { FloatingSurface } from '@/components/shell/FloatingSurface';
import { SectionLabel } from '@/components/shell/SectionLabel';
import { Button } from '@/components/ui/Button';
import { UserFace } from '@/components/ui/UserFace';
import { feedSep } from '@/constants/feed-sep';
import { PHOTO_CUBE } from '@/constants/photo-cube';
import { TAB_SCROLL_INDICATOR_INSETS, tabScrollPaddingStyle } from '@/constants/tabbar';
import { colors, font, rtlText } from '@/constants/theme';
import { emailIsVerified } from '@/lib/account-gate';
import { adminBadgeLabel, captureOwnerPhotoId, fileProfileReport } from '@/lib/admin';
import { avatarSource } from '@/lib/avatar-url';
import { bioEnabled } from '@/lib/bio';
import { blockErrorMessage, blockUser, isBlockLimit, loadBlockList, loadBlockPeer, unblockUser } from '@/lib/blocks';
import type { FeedPhoto } from '@/lib/feed';
import { profileReportErrorMessage } from '@/lib/profile-report-errors';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { copyText, profileLink } from '@/lib/profile-link';
import { loadPublicGallery, loadPublicProfile, sameUsername, type PublicPerson } from '@/lib/public-profile';
import { getSupabase } from '@/lib/supabase';
import { loadStarWeeks } from '@/lib/weekly-stars';

type Person = PublicPerson;

/** handoff-other-profile section 6: back in every state; in-app history first, a direct link goes to the feed. */
function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/' as Href);
}

/**
 * Someone else's profile (screen 8, spec 11.7, handoff-other-profile-1211 + handoff-bio-1212).
 * Lives inside (tabs) so the bottom bar shows with "פרופיל" lit. No "בדרך", saved, bell, edit or admin.
 * Follow is not built, so its button and counters stay hidden (followingTabEnabled).
 */
export default function OtherProfileScreen() {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ username: string }>();
  const username = Array.isArray(params.username) ? params.username[0] : params.username;
  const { session, profile } = useAuth();
  const userId = session?.user.id ?? null;
  const family = locale === 'en' ? font.english : font.regular;
  const strong = locale === 'en' ? font.englishBold : font.bold;
  const [person, setPerson] = useState<Person | null | undefined>(undefined);
  const [blocked, setBlocked] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [photos, setPhotos] = useState<FeedPhoto[]>([]);
  const [galleryLoaded, setGalleryLoaded] = useState(false);
  const [galleryError, setGalleryError] = useState<string | null>(null);
  const [galleryReload, setGalleryReload] = useState(0);
  const [gridWidth, setGridWidth] = useState(0);
  const [starWeeks, setStarWeeks] = useState(0);
  const [menu, setMenu] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [limitSub, setLimitSub] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportSent, setReportSent] = useState(false);
  const [reportPhotoId, setReportPhotoId] = useState<string | null>(null);
  const [blockBusy, setBlockBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const mine = Boolean(userId && person && person.id === userId) || sameUsername(username, profile?.username);

  useEffect(() => {
    if (!username || !getSupabase() || sameUsername(username, profile?.username)) return undefined;
    let active = true;
    void loadPublicProfile(username).then(async (result) => {
      if (!active) return;
      if (result.status === 'error') {
        setProfileError(result.message);
        return;
      }
      setProfileError(null);
      if (result.status === 'found') {
        setPerson(result.person);
        setBlocked(false);
        return;
      }
      if (PRODUCT_CONFIG.blockingEnabled && userId) {
        try {
          const peers = await loadBlockList();
          const match = peers.find((row) => sameUsername(row.username, username));
          if (!active) return;
          if (match?.username) {
            setPerson({ id: match.blocked_id, username: match.username, display_name: match.display_name });
            setBlocked(true);
            return;
          }
        } catch {
          if (!active) return;
          setProfileError(t('err.generic'));
          return;
        }
      }
      if (!active) return;
      setPerson(null);
    });
    return () => {
      active = false;
    };
  }, [username, userId, t, reload, profile?.username]);

  const personId = person && !blocked ? person.id : null;
  useEffect(() => {
    if (!personId) return undefined;
    let active = true;
    loadPublicGallery(personId)
      .then((next) => {
        if (!active) return;
        setGalleryError(null);
        setPhotos(next);
        setGalleryLoaded(true);
      })
      .catch(() => {
        if (active) setGalleryError(t('err.gallery'));
      });
    void loadStarWeeks(personId).then((n) => {
      if (active) setStarWeeks(n);
    });
    return () => {
      active = false;
    };
  }, [personId, galleryReload, t]);

  const retryProfile = useCallback(() => {
    setProfileError(null);
    setPerson(undefined);
    setReload((n) => n + 1);
  }, []);

  // handoff section 6: my own name in any case opens my profile.
  if (mine) return <Redirect href={'/profile' as Href} />;

  const name = person?.display_name?.trim() || person?.username || username || '';
  const handle = person?.username ?? username ?? '';
  const showHandle = Boolean(person?.display_name?.trim()) && person?.display_name?.trim() !== person?.username;
  const unavailable = !profileError && (!username || !getSupabase() || person === null);
  const loading = !profileError && !unavailable && person === undefined;
  const badge = adminBadgeLabel(Boolean(person?.is_admin));
  const silver = photos.filter((photo) => photo.stage === 'silver').length;
  const gold = photos.filter((photo) => photo.stage === 'gold').length;
  const star = photos.filter((photo) => photo.stage === 'star').length;
  const showMenu = Boolean(person) && !blocked && !unavailable && !loading && !profileError;

  return (
    <ScrollView
      style={styles.screen}
      scrollIndicatorInsets={TAB_SCROLL_INDICATOR_INSETS}
      contentContainerStyle={[styles.content, { paddingBottom: tabScrollPaddingStyle(insets.bottom, Platform.OS) as number }]}
      testID="other-profile-screen"
    >
      {/* Header row (mockup 04b): back at the start, the username in the middle, "···" at the end. */}
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          onPress={goBack}
          style={styles.hit}
          testID="other-back"
        >
          <Text style={[styles.back, { fontFamily: strong }]}>{t('common.back')}</Text>
        </Pressable>
        <Text style={[styles.headerName, { fontFamily: strong }]} numberOfLines={1} testID="other-header-name">
          {person && !unavailable ? `\u2066${handle}\u2069` : ''}
        </Text>
        {PRODUCT_CONFIG.blockingEnabled && showMenu ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common.more')}
            testID="other-menu"
            onPress={() => setMenu((open) => !open)}
            style={styles.hit}
          >
            <Text style={styles.more}>···</Text>
          </Pressable>
        ) : (
          <View style={styles.hit} />
        )}
      </View>

      {loading ? <Skeleton label={t('common.loading')} /> : null}

      {profileError ? (
        <FloatingSurface testID="profile-error">
          <View style={styles.pad}>
            <Text style={[styles.title, { fontFamily: strong }]}>{t('err.generic_title')}</Text>
            <Text style={[styles.body, { fontFamily: family }]}>{t('err.generic_sub')}</Text>
            <Button label={t('common.retry')} variant="secondary" onPress={retryProfile} testID="profile-retry" />
          </View>
        </FloatingSurface>
      ) : null}

      {unavailable ? (
        <FloatingSurface testID="profile-unavailable">
          {/* Spec 11.31: blocked and missing profiles look the same, so the wording stays. */}
          <View style={styles.pad}>
            <Text style={[styles.title, { fontFamily: strong }]}>{t('blocked.profile_unavailable_title')}</Text>
            <Button
              label={t('upload.back_feed')}
              variant="secondary"
              testID="profile-unavailable-feed"
              onPress={() => router.replace('/' as Href)}
            />
          </View>
        </FloatingSurface>
      ) : null}

      {person && blocked ? (
        <FloatingSurface testID="profile-blocked">
          <View style={styles.pad}>
            <Text style={[styles.title, { fontFamily: strong }]}>{t('other.blocked_title', { u: name })}</Text>
            <Text style={[styles.body, { fontFamily: family }]}>{t('other.blocked_sub')}</Text>
            {/* B28-1: block + "also report" lands here, so the report outcome is shown here too. */}
            {reportSent ? (
              <View testID="profile-blocked-report-sent" accessibilityLiveRegion="polite">
                <Text style={[styles.body, { fontFamily: family }]}>{t('report.sent_title')}</Text>
                <Text style={[styles.body, { fontFamily: family }]}>{t('report.sent_sub')}</Text>
              </View>
            ) : null}
            {reportError ? (
              <Text style={[styles.body, { fontFamily: family }]} accessibilityLiveRegion="polite" testID="profile-blocked-report-error">
                {reportError}
              </Text>
            ) : null}
            {error ? (
              <Text style={styles.body} testID="profile-unblock-error">
                {error}
              </Text>
            ) : null}
            <Button
              label={t('other.unblock')}
              testID="profile-unblock"
              onPress={() => {
                if (!userId || !person) return;
                setError(null);
                void unblockUser(userId, person.id)
                  .then(() => {
                    setBlocked(false);
                    // B29-1 and the v7.7 note: the report outcome and panel belong to the block that is gone.
                    setReportOpen(false);
                    setReportSent(false);
                    setReportError(null);
                  })
                  .catch((caught) => setError(blockErrorMessage(caught)));
              }}
            />
          </View>
        </FloatingSurface>
      ) : null}

      {person && !blocked && !unavailable ? (
        <View style={styles.found} testID="other-profile">
          {PRODUCT_CONFIG.blockingEnabled && menu && !mine ? (
            <View testID="other-menu-box">
              <Pressable
                accessibilityRole="button"
                testID="other-report"
                onPress={() => {
                  if (!userId || !person) return;
                  if (!emailIsVerified(session?.user.email_confirmed_at)) {
                    setError(t('err.email_unverified'));
                    return;
                  }
                  setMenu(false);
                  setReportSent(false);
                  setReportError(null);
                  setReportOpen(true);
                  // Bug 5: only a fallback now; the person is reported even with no photo.
                  void captureOwnerPhotoId(person.id)
                    .then((photoId) => setReportPhotoId(photoId))
                    .catch(() => setReportPhotoId(null));
                }}
                style={styles.hit}
              >
                <Text style={styles.body}>{t('other.menu_report')}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('card.aria_block')}
                testID="other-block"
                onPress={() => {
                  if (!emailIsVerified(session?.user.email_confirmed_at)) {
                    setError(t('err.email_unverified'));
                    return;
                  }
                  setConfirm(true);
                }}
                style={styles.hit}
              >
                <Text style={styles.body}>{t('other.menu_block')}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                testID="other-copy"
                onPress={() => {
                  if (!person) return;
                  void copyText(profileLink(person.username)).then((ok) => {
                    setMenu(false);
                    setNote(ok ? t('toast.link_copied') : t('err.generic'));
                  });
                }}
                style={styles.hit}
              >
                <Text style={styles.body}>{t('other.menu_copy')}</Text>
              </Pressable>
            </View>
          ) : null}
          {note ? (
            <Text style={styles.body} accessibilityLiveRegion="polite" testID="other-note">
              {note}
            </Text>
          ) : null}
          {PRODUCT_CONFIG.blockingEnabled && menu && !mine && error && !confirm ? (
            <Text style={styles.body} testID="other-menu-error">
              {error}
            </Text>
          ) : null}
          {PRODUCT_CONFIG.blockingEnabled && confirm && person && userId ? (
            <BlockDialog
              username={name}
              busy={blockBusy}
              error={error}
              limitSub={limitSub}
              onCancel={() => setConfirm(false)}
              onConfirm={(alsoReport, reason) => {
                const ownerId = person.id;
                setBlockBusy(true);
                setError(null);
                // B29-1: every block starts with a clean report state (a block without a report shows none).
                setReportOpen(false);
                setReportSent(false);
                setReportError(null);
                void (async () => {
                  // Read before the block: afterwards RLS hides their photos (fallback only).
                  const photoId = alsoReport ? await captureOwnerPhotoId(ownerId).catch(() => null) : null;
                  await blockUser(userId, ownerId);
                  setBlocked(true);
                  setConfirm(false);
                  if (alsoReport && reason) {
                    // Bug 5: one press sends both. The report goes out right after the block.
                    setReportPhotoId(photoId);
                    setReportOpen(true);
                    setReportSent(false);
                    setReportError(null);
                    setReportBusy(true);
                    await fileProfileReport({ reporterId: userId, ownerId, reason, fallbackPhotoId: photoId })
                      .then(() => setReportSent(true))
                      .catch((caught) => setReportError(profileReportErrorMessage(caught)))
                      .finally(() => setReportBusy(false));
                  }
                  await loadBlockPeer(ownerId);
                })().catch((caught) => {
                  setError(blockErrorMessage(caught));
                  setLimitSub(
                    isBlockLimit(caught)
                      ? t('blocked.limit_sub', { n: PRODUCT_CONFIG.blockDailyLimit })
                      : null,
                  );
                }).finally(() => setBlockBusy(false));
              }}
            />
          ) : null}
          {reportOpen && userId && person ? (
            <ReportReasons
              title={t('report.title_user')}
              busy={reportBusy}
              error={reportError}
              success={reportSent}
              onPick={(reason) => {
                setReportBusy(true);
                setReportError(null);
                void fileProfileReport({ reporterId: userId, ownerId: person.id, reason, fallbackPhotoId: reportPhotoId })
                  .then(() => setReportSent(true))
                  .catch((caught) => setReportError(profileReportErrorMessage(caught)))
                  .finally(() => setReportBusy(false));
              }}
            />
          ) : null}
          <FloatingSurface testID="other-identity">
            <View style={styles.identity}>
              <View style={styles.avatarRing}>
                <UserFace
                  face={person.avatar_face}
                  uri={avatarSource(person.avatar_url ?? null)}
                  letter={name.slice(0, 1)}
                  style={styles.avatar}
                  letterStyle={[styles.avatarLetter, { fontFamily: strong }]}
                  testID="other-avatar"
                />
              </View>
              <View style={styles.stats}>
                <Stat n={photos.length} label={t('common.photos')} family={family} strong={strong} />
                {PRODUCT_CONFIG.followingTabEnabled ? (
                  <>
                    <Stat n={0} label={t('common.followers')} family={family} strong={strong} />
                    <Stat n={0} label={t('common.following_count')} family={family} strong={strong} />
                  </>
                ) : null}
              </View>
            </View>
            <Text style={[styles.name, { fontFamily: strong }]} testID="other-name">
              {`\u2068${name}\u2069`}
            </Text>
            {showHandle ? (
              <Text style={[styles.handle, { fontFamily: family }]} testID="other-handle">
                {`\u2066@${handle}\u2069`}
              </Text>
            ) : null}
            {badge ? (
              <Text style={[styles.badge, { fontFamily: family }]} testID="other-admin-badge">
                {badge}
              </Text>
            ) : null}
            {PRODUCT_CONFIG.weeklyStarsEnabled && starWeeks > 0 ? (
              <Text style={[styles.crownLine, { fontFamily: strong }]} testID="other-star-weeks">
                {t('stars.crown_x', { n: `\u2066${starWeeks}\u2069` })}
              </Text>
            ) : null}
            {bioEnabled() ? <ProfileBio bio={person.bio} own={false} family={family} /> : <View style={styles.nameGap} />}
          </FloatingSurface>

          <FloatingSurface testID="other-achievements">
            <View style={styles.achieve}>
              <Achieve n={silver} label={t('stage.silver')} color={colors.stage.silver} strong={strong} family={family} />
              <View style={styles.vdiv} />
              <Achieve n={gold} label={t('stage.gold')} color={colors.stage.gold} strong={strong} family={family} />
              <View style={styles.vdiv} />
              <Achieve n={star} label={t('stage.star')} color={colors.stage.star} strong={strong} family={family} />
            </View>
          </FloatingSurface>

          {/* Follow is not built: the button is hidden entirely, not disabled (handoff section 4). */}

          <SectionLabel title={t('profile.tab_gallery')} />
          <FloatingSurface testID="other-gallery">
            {galleryError ? (
              <View style={styles.pad}>
                <Text style={[styles.error, { fontFamily: family }]}>{galleryError}</Text>
                <Button
                  label={t('common.retry')}
                  variant="secondary"
                  onPress={() => {
                    setGalleryError(null);
                    setGalleryLoaded(false);
                    setGalleryReload((n) => n + 1);
                  }}
                  testID="other-gallery-retry"
                />
              </View>
            ) : !galleryLoaded ? (
              <SkeletonTiles />
            ) : photos.length === 0 ? (
              <Text style={[styles.empty, { fontFamily: family }]} testID="other-gallery-empty">
                {t('other.empty_gallery')}
              </Text>
            ) : (
              <View style={styles.grid} testID="other-gallery-grid" onLayout={(event) => setGridWidth(event.nativeEvent.layout.width)}>
                {photos.map((photo) => (
                  <GalleryTile key={photo.id} photo={photo} family={family} size={galleryTileSize(gridWidth)} withStage />
                ))}
              </View>
            )}
          </FloatingSurface>
        </View>
      ) : null}
    </ScrollView>
  );
}

/** Loading (handoff section 7): circle, counter bars, six tiles, sunken. */
function Skeleton({ label }: { label: string }) {
  return (
    <View accessible accessibilityLabel={label} accessibilityRole="progressbar" testID="other-skeleton" style={styles.found}>
      <FloatingSurface>
        <View style={styles.identity}>
          <View style={[styles.avatarRing, styles.skeletonRing]}>
            <View style={[styles.avatar, styles.skeleton]} />
          </View>
          <View style={styles.stats}>
            <View style={[styles.skeletonBar, styles.skeleton]} />
            <View style={[styles.skeletonBar, styles.skeleton]} />
          </View>
        </View>
      </FloatingSurface>
      <FloatingSurface>
        <SkeletonTiles />
      </FloatingSurface>
    </View>
  );
}

function SkeletonTiles() {
  return (
    <View style={styles.grid} testID="other-skeleton-tiles">
      {[0, 1, 2, 3, 4, 5].map((n) => (
        <View key={n} style={[styles.skeletonTile, styles.skeleton]} />
      ))}
    </View>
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
  found: {
    gap: feedSep.grouped.gap,
  },
  header: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
  },
  headerName: {
    flex: 1,
    textAlign: 'center',
    color: colors.text,
    fontSize: 16,
  },
  back: {
    ...rtlText,
    color: colors.text,
    fontSize: 16,
  },
  hit: {
    minHeight: 48,
    minWidth: 48,
    justifyContent: 'center',
  },
  more: {
    color: colors.muted,
    fontSize: 22,
    textAlign: 'center',
  },
  pad: {
    padding: 14,
    gap: 8,
  },
  title: {
    ...rtlText,
    fontSize: 20,
    color: colors.text,
  },
  body: {
    ...rtlText,
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
    paddingHorizontal: 14,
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
  name: {
    ...rtlText,
    color: colors.text,
    fontSize: 18,
    paddingHorizontal: 14,
  },
  handle: {
    ...rtlText,
    color: colors.muted,
    fontSize: 14,
    paddingHorizontal: 14,
    marginTop: 2,
  },
  nameGap: {
    height: 10,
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
  achieve: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
  },
  vdiv: {
    width: 1,
    height: 36,
    backgroundColor: feedSep.grouped.divider,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: PHOTO_CUBE.S.galleryPadding,
    gap: PHOTO_CUBE.S.galleryGap,
  },
  empty: {
    ...rtlText,
    padding: 16,
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
  },
  error: {
    ...rtlText,
    color: colors.danger,
    fontSize: 15,
  },
  skeleton: {
    backgroundColor: colors.sunken,
  },
  skeletonRing: {
    borderColor: colors.sunken,
  },
  skeletonBar: {
    width: 56,
    height: 28,
    borderRadius: 8,
  },
  skeletonTile: {
    width: '30%',
    aspectRatio: 1,
    borderRadius: PHOTO_CUBE.S.radius,
  },
});
