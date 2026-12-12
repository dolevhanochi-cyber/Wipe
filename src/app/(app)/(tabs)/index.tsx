import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/auth/AuthProvider';
import { preloadOverlayRolls } from '@/components/feed/OverlayRoll';
import { HomeHeader, type HomeTab } from '@/components/home/HomeHeader';
import { ReportReasons } from '@/components/account/ReportReasons';
import { PhotoCard } from '@/components/feed/PhotoCard';
import { BinTab, useSkipped } from '@/components/bin/BinTab';
import { Button } from '@/components/ui/Button';
import { colors, font, rtlText } from '@/constants/theme';
import { configMessage, getSupabaseConfigStatus } from '@/lib/env';
import { applyDemoVote, withDemoDeck } from '@/lib/demo-deck';
import { emailIsVerified } from '@/lib/account-gate';
import { blockErrorMessage, feedWithoutOwner, unblockUser } from '@/lib/blocks';
import { fileReport } from '@/lib/admin';
import { reportErrorMessage } from '@/lib/report-errors';
import { useBinUiEnabled } from '@/lib/bin-schema';
import { binDeck, loadBinFeed, loadOwnBin, type BinPhoto, type OwnBinPhoto } from '@/lib/bin';
import { castVote, clearVote, loadFeed, type FeedPhoto } from '@/lib/feed';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { feedCardAcceptsVote, feedShowsCard } from '@/lib/feed-visibility';
import { subscribePhotoRefresh } from '@/lib/photo-refresh';
import { TAB_SCROLL_INDICATOR_INSETS, tabScrollPaddingStyle, tabToastBottom } from '@/constants/tabbar';
import { photoDetailVisibility } from '@/lib/photo-rules';
import type { VoteValue } from '@/lib/votes';
import type { CurlSide } from '@/lib/page-curl';
import { openUndo } from '@/lib/undo-window';
import { FEED_HINT_KEY, feedHintKeys, hintText, markSeen, seen } from '@/lib/onboarding';

/** Event-time clock for the swipe hand-off (kept out of render). */
function wallClock(): number {
  return Date.now();
}

export default function HomeScreen() {
  const { t } = useTranslation();
  const { session, preview } = useAuth();
  const userId = session?.user.id ?? (preview ? 'preview' : null);
  const [photos, setPhotos] = useState<FeedPhoto[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [pickedTab, setHomeTab] = useState<HomeTab>('public');
  // F06/F11: one-time hint over the first card (swipe, reaction, wow).
  const [showHint, setShowHint] = useState(() => !seen(FEED_HINT_KEY));
  const binOn = useBinUiEnabled(); // L-21: false once this session learned the bin schema is missing
  // If the bin got hidden while its tab was open, show the public feed.
  const homeTab: HomeTab = !binOn && pickedTab === 'bin' ? 'public' : pickedTab;
  const [blockToast, setBlockToast] = useState<FeedPhoto | null>(null);
  const blockedPhotos = useRef<FeedPhoto[]>([]);
  // Decision 54: after a swipe, the feed moves to the card that was under the page.
  const scrollRef = useRef<ScrollViewInstance | null>(null);
  const scrollY = useRef(0);
  const cardY = useRef<Record<string, number>>({});
  const [arrival, setArrival] = useState<{ id: string; side: CurlSide; key: number } | null>(null);
  const [swipeUndo, setSwipeUndo] = useState<{ photo: FeedPhoto; previous: VoteValue | null; value?: VoteValue; deadlineMs: number } | null>(null);
  const [reportAfterBlock, setReportAfterBlock] = useState<FeedPhoto | null>(null);
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportSent, setReportSent] = useState(false);
  const [binPhotos, setBinPhotos] = useState<BinPhoto[]>([]);
  const [ownBin, setOwnBin] = useState<OwnBinPhoto[]>([]);
  const [binToast, setBinToast] = useState<string | null>(null);
  // v7.8a item 1: "התמונה נמחקה" after the owner deletes a photo from the feed.
  const [deletedToast, setDeletedToast] = useState(false);
  const { skipped, skip } = useSkipped();
  const insets = useSafeAreaInsets();
  const configured = getSupabaseConfigStatus() === 'ready';
  const visiblePhotos = userId ? photos.filter((photo) => feedShowsCard(photo, userId, nowMs)) : [];

  const refresh = useCallback(async () => {
    if (!userId) return;
    const next = await loadFeed(userId);
    setPhotos(withDemoDeck(next, userId));
    setError(null);
    setLoaded(true);
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      if (!userId) return undefined;
      let active = true;
      loadFeed(userId)
        .then((next) => {
          if (!active) return;
          setPhotos(withDemoDeck(next, userId));
          setError(null);
          setLoaded(true);
        })
        .catch(() => {
          if (!active) return;
          setError(t('home.feed_error'));
          setLoaded(true);
        });
      return () => {
        active = false;
      };
    }, [userId]),
  );

  useEffect(() => {
    if (!userId || userId === 'preview' || !binOn) return undefined;
    let active = true;
    Promise.all([loadBinFeed(userId), loadOwnBin(userId)])
      .then(([deck, own]) => {
        if (!active) return;
        setBinPhotos(deck);
        setOwnBin(own);
      })
      .catch(() => {
        if (active) setError(t('home.feed_error'));
      });
    return () => {
      active = false;
    };
  }, [userId, homeTab, t, binOn]);

  useEffect(() => {
    if (!deletedToast) return undefined;
    const timer = setTimeout(() => setDeletedToast(false), 2500);
    return () => clearTimeout(timer);
  }, [deletedToast]);

  useEffect(() => {
    if (!binToast) return undefined;
    const timer = setTimeout(() => setBinToast(null), 2500);
    return () => clearTimeout(timer);
  }, [binToast]);

  async function onRescue(photo: BinPhoto) {
    if (!userId || !feedCardAcceptsVote(userId, photo.owner_id)) return;
    setBusyId(photo.id);
    setError(null);
    try {
      await castVote(photo, 'like', userId);
      setBinPhotos((current) => current.filter((item) => item.id !== photo.id));
      setBinToast(t('bin.rescued_toast'));
    } catch (voteError) {
      setError(voteError instanceof Error ? voteError.message : t('err.vote_save'));
    } finally {
      setBusyId(null);
    }
  }

  useEffect(() => {
    if (!blockToast) return undefined;
    const timer = setTimeout(() => setBlockToast(null), PRODUCT_CONFIG.blockUndoSeconds * 1000);
    return () => clearTimeout(timer);
  }, [blockToast]);

  useEffect(
    () =>
      subscribePhotoRefresh(() => {
        void refresh().catch(() => setError(t('home.feed_error')));
      }),
    [refresh],
  );

  useEffect(() => {
    preloadOverlayRolls();
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refresh();
    } catch {
      setError(t('home.feed_error'));
    } finally {
      setRefreshing(false);
    }
  }, [refresh]);

  async function onVote(photo: FeedPhoto, value: VoteValue) {
    if (!userId || !feedCardAcceptsVote(userId, photo.owner_id)) return;
    if (photo.demo) {
      setPhotos((current) =>
        current.map((item) => (item.id === photo.id ? applyDemoVote(item, value) : item)),
      );
      return;
    }
    setBusyId(photo.id);
    setError(null);
    try {
      const updated = await castVote(photo, value, userId);
      setPhotos((current) => current.map((item) => (item.id === updated.id ? updated : item)));
    } catch (voteError) {
      setError(voteError instanceof Error ? voteError.message : t('err.vote_save'));
    } finally {
      setBusyId(null);
    }
  }

  function undoVote(photo: FeedPhoto, previous: VoteValue | null) {
    if (!userId || busyId || !feedCardAcceptsVote(userId, photo.owner_id)) return;
    if (photo.demo) {
      setPhotos((current) =>
        current.map((item) => (item.id === photo.id ? applyDemoVote(item, previous) : item)),
      );
      return;
    }
    setBusyId(photo.id);
    const request = previous ? castVote(photo, previous, userId) : clearVote(photo, userId);
    request
      .then((updated) => {
        setPhotos((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      })
      .catch((undoError) => {
        setError(undoError instanceof Error ? undoError.message : t('err.vote_undo'));
      })
      .finally(() => setBusyId(null));
  }

  function handOff(photo: FeedPhoto, next: FeedPhoto | null, side: CurlSide, previous: VoteValue | null, value?: VoteValue): boolean {
    if (!next) return false;
    const from = cardY.current[photo.id];
    const to = cardY.current[next.id];
    if (from === undefined || to === undefined || !scrollRef.current) return false;
    scrollRef.current.scrollTo({ y: Math.max(0, scrollY.current + (to - from)), animated: false });
    const at = wallClock();
    setArrival({ id: next.id, side, key: at });
    setSwipeUndo({ photo, previous, value, deadlineMs: openUndo(at).deadlineMs });
    return true;
  }

  useEffect(() => {
    if (!swipeUndo) return undefined;
    const timer = setTimeout(() => setSwipeUndo(null), Math.max(0, swipeUndo.deadlineMs - wallClock()));
    return () => clearTimeout(timer);
  }, [swipeUndo]);

  return (
    <View style={styles.screen}>
    <ScrollView
      ref={scrollRef}
      onScroll={(event) => {
        scrollY.current = event.nativeEvent.contentOffset.y;
      }}
      scrollEventThrottle={16}
      style={styles.feed}
      scrollIndicatorInsets={TAB_SCROLL_INDICATOR_INSETS}
      contentContainerStyle={[styles.content, { paddingBottom: tabScrollPaddingStyle(insets.bottom, Platform.OS) as number }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />}
    >
      {!configured ? (
        <Text style={styles.note}>{configMessage(getSupabaseConfigStatus())}</Text>
      ) : null}
      {preview && !userId ? <Text style={styles.note}>{t('home.sign_in_feed')}</Text> : null}
      {error ? (
        <View style={styles.feedError}>
          <Text style={[styles.note, styles.noteFlush]}>{error}</Text>
          <Button
            label={t('common.retry')}
            variant="secondary"
            onPress={() => void onRefresh()}
            testID="feed-retry"
          />
        </View>
      ) : null}
      {!loaded && userId ? <ActivityIndicator color={colors.text} style={styles.spinner} /> : null}
      {userId ? (
        <HomeHeader
          photos={photos}
          viewerId={userId}
          tab={homeTab}
          onTab={setHomeTab}
          nowMs={nowMs}
          onRetry={() => void onRefresh()}
          binCount={binDeck(binPhotos, userId, skipped).length}
        />
      ) : null}
      {homeTab === 'bin' && binOn && userId ? (
        <BinTab
          deck={binDeck(binPhotos, userId, skipped)}
          own={ownBin}
          nowMs={nowMs}
          busyId={busyId}
          onRescue={(photo) => void onRescue(photo)}
          onSkip={(photo) => skip(photo.id)}
          onRemoved={(removed) => {
            setOwnBin((current) => current.filter((item) => item.photo.id !== removed.photo.id));
            setBinToast(t('toast.photo_deleted'));
          }}
          toast={binToast}
        />
      ) : null}
      {homeTab !== 'public' && homeTab !== 'bin' ? <Text style={styles.empty}>{t('home.coming_soon')}</Text> : null}
      {homeTab === 'public' &&
      loaded &&
      configured &&
      userId &&
      visiblePhotos.length === 0 &&
      !error ? (
        <Text style={styles.empty}>{t('home.empty_feed_title')}</Text>
      ) : null}
      {homeTab === 'public' && showHint && userId && visiblePhotos.length > 0 ? (
        <View style={styles.hint} testID="feed-hint">
          {feedHintKeys({ reactions: PRODUCT_CONFIG.reactionsEnabled, wow: PRODUCT_CONFIG.wowEnabled }).map((key) => (
            <Text key={key} style={styles.hintText}>
              {hintText(String(t(key)))}
            </Text>
          ))}
          <Button
            label={t('common.close')}
            variant="secondary"
            onPress={() => {
              markSeen(FEED_HINT_KEY);
              setShowHint(false);
            }}
            testID="feed-hint-close"
          />
        </View>
      ) : null}
      {homeTab === 'public'
        ? visiblePhotos.map((photo, index) => {
            const next = visiblePhotos[index + 1] ?? null;
            return (
            <View
              key={photo.id}
              onLayout={(event) => {
                cardY.current[photo.id] = event.nativeEvent.layout.y;
              }}
            >
            <PhotoCard
              floating
              photo={photo}
              viewerId={userId}
              nowMs={nowMs}
              busy={busyId === photo.id}
              ownerView={photoDetailVisibility(userId, photo.owner_id).showDowns}
              emailVerified={emailIsVerified(session?.user.email_confirmed_at)}
              onBlocked={(blockedPhoto, alsoReport, reason) => {
                setPhotos((current) => {
                  const split = feedWithoutOwner(current, blockedPhoto.owner_id);
                  blockedPhotos.current = split.hidden;
                  return split.visible;
                });
                setBlockToast(blockedPhoto);
                setReportAfterBlock(alsoReport ? blockedPhoto : null);
                setReportError(null);
                setReportSent(false);
                setReportBusy(false);
                // Bug 5: the reason came with the block, so the report is sent now, not after a
                // second pick the person could miss. On failure the list stays for a retry.
                if (alsoReport && reason && userId) {
                  setReportBusy(true);
                  void fileReport({ reporterId: userId, photoId: blockedPhoto.id, reason })
                    .then(() => setReportSent(true))
                    .catch((reportFailure) => setReportError(reportErrorMessage(reportFailure)))
                    .finally(() => setReportBusy(false));
                }
              }}
              onDeleted={(deleted) => {
                setPhotos((current) => current.filter((item) => item.id !== deleted.id));
                setDeletedToast(true);
              }}
              onVote={(value) => void onVote(photo, value)}
              nextPhoto={next}
              arrival={arrival?.id === photo.id ? { side: arrival.side, key: arrival.key } : null}
              onSwipeHandOff={(side, previous, value) => handOff(photo, next, side, previous, value)}
              onUndo={(previous) => undoVote(photo, previous)}
            />
            </View>
            );
          })
        : null}
    </ScrollView>
      {swipeUndo ? (
        <View style={[styles.toast, styles.undoToast, { bottom: tabToastBottom(insets.bottom, Platform.OS) as number }]}>
          {/* B28-4 (F18): say which way the swipe went. */}
          {swipeUndo.value ? (
            <Text style={styles.voteFeedback} accessibilityLiveRegion="polite" testID="swipe-vote-feedback">
              {t(swipeUndo.value === 'like' ? 'home.voted_up' : 'home.voted_down')}
            </Text>
          ) : null}
          <Button
            label={t('home.undo')}
            variant="secondary"
            testID="swipe-undo"
            disabled={Boolean(busyId)}
            onPress={() => {
              const pending = swipeUndo;
              setSwipeUndo(null);
              undoVote(pending.photo, pending.previous);
            }}
          />
        </View>
      ) : null}
      {deletedToast ? (
        <View
          style={[styles.toast, { bottom: tabToastBottom(insets.bottom, Platform.OS) as number }]}
          accessibilityLiveRegion="polite"
          testID="photo-deleted-toast"
        >
          <Text style={styles.note}>{t('toast.photo_deleted')}</Text>
        </View>
      ) : null}
      {blockToast ? (
        <View style={[styles.toast, { bottom: tabToastBottom(insets.bottom, Platform.OS) as number }]} testID="block-toast">
          <Text style={styles.note}>{t('toast.blocked', { u: blockToast.username })}</Text>
          <Button
            label={t('toast.undo')}
            variant="secondary"
            testID="block-undo"
            onPress={() => {
              const photo = blockToast;
              if (!userId) return;
              void unblockUser(userId, photo.owner_id)
                .then(() => {
                  setPhotos((current) => {
                    const ids = new Set(current.map((item) => item.id));
                    const back = blockedPhotos.current.filter((item) => !ids.has(item.id));
                    blockedPhotos.current = [];
                    return [...back, ...current];
                  });
                  setBlockToast(null);
                })
                .catch((undoError) => setError(blockErrorMessage(undoError)));
            }}
          />
        </View>
      ) : null}
      {reportAfterBlock && userId ? (
        <View style={[styles.toast, { bottom: tabToastBottom(insets.bottom, Platform.OS, 160) as number }]} testID="block-report-followup">
          <ReportReasons
            title={t('report.title')}
            busy={reportBusy}
            error={reportError}
            success={reportSent}
            onPick={(reason) => {
              const photo = reportAfterBlock;
              setReportBusy(true);
              setReportError(null);
              void fileReport({
                reporterId: userId,
                photoId: photo.id,
                reason,
              })
                .then(() => setReportSent(true))
                .catch((error) => setReportError(reportErrorMessage(error)))
                .finally(() => setReportBusy(false));
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hint: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: 16,
    padding: 16,
    gap: 8,
    marginBottom: 12,
  },
  hintText: {
    ...rtlText,
    fontFamily: font.medium,
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
    textAlign: 'center',
  },
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  feed: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingBottom: 24,
  },
  feedError: {
    marginHorizontal: 16,
    marginTop: 16,
    gap: 12,
  },
  noteFlush: {
    margin: 0,
  },
  note: {
    ...rtlText,
    margin: 16,
    fontFamily: font.regular,
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
  },
  toast: {
    position: 'absolute',
    left: 16,
    right: 16,
    gap: 8,
  },
  undoToast: {
    alignItems: 'center',
  },
  voteFeedback: {
    ...rtlText,
    textAlign: 'center',
    fontFamily: font.bold,
    fontSize: 14,
    color: colors.text,
  },
  empty: {
    ...rtlText,
    marginTop: 80,
    textAlign: 'center',
    fontFamily: font.regular,
    fontSize: 16,
    color: colors.faint,
  },
  spinner: {
    marginTop: 40,
  },
});
