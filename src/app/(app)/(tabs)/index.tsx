import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthProvider';
import { preloadOverlayRolls } from '@/components/feed/OverlayRoll';
import { HomeHeader, type HomeTab } from '@/components/home/HomeHeader';
import { PhotoCard } from '@/components/feed/PhotoCard';
import { Button } from '@/components/ui/Button';
import { colors, font, rtlText } from '@/constants/theme';
import { configMessage, getSupabaseConfigStatus } from '@/lib/env';
import { applyDemoVote, withDemoDeck } from '@/lib/demo-deck';
import { emailIsVerified } from '@/lib/account-gate';
import { blockErrorMessage, unblockUser } from '@/lib/blocks';
import { fileReport } from '@/lib/admin';
import { castVote, clearVote, loadFeed, type FeedPhoto } from '@/lib/feed';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { feedCardAcceptsVote } from '@/lib/feed-visibility';
import { subscribePhotoRefresh } from '@/lib/photo-refresh';
import { FEED_TAB_ICON, FEED_TAB_PADDING, photoDetailVisibility } from '@/lib/photo-rules';
import type { VoteValue } from '@/lib/votes';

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
  const [homeTab, setHomeTab] = useState<HomeTab>('public');
  const [blockToast, setBlockToast] = useState<FeedPhoto | null>(null);
  const [reportAfterBlock, setReportAfterBlock] = useState<FeedPhoto | null>(null);
  const insets = useSafeAreaInsets();
  const tabBarHeight = FEED_TAB_PADDING + FEED_TAB_ICON + Math.max(insets.bottom, FEED_TAB_PADDING);
  const configured = getSupabaseConfigStatus() === 'ready';
  const visiblePhotos = userId ? photos : [];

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

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: tabBarHeight }]}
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
        />
      ) : null}
      {homeTab !== 'public' ? <Text style={styles.empty}>{t('home.coming_soon')}</Text> : null}
      {homeTab === 'public' &&
      loaded &&
      configured &&
      userId &&
      visiblePhotos.length === 0 &&
      !error ? (
        <Text style={styles.empty}>{t('home.empty_feed_title')}</Text>
      ) : null}
      {homeTab === 'public'
        ? visiblePhotos.map((photo) => (
            <PhotoCard
              key={photo.id}
              floating
              photo={photo}
              viewerId={userId}
              nowMs={nowMs}
              busy={busyId === photo.id}
              ownerView={photoDetailVisibility(userId, photo.owner_id).showDowns}
              emailVerified={emailIsVerified(session?.user.email_confirmed_at)}
              onBlocked={(blockedPhoto, alsoReport) => {
                setPhotos((current) => current.filter((item) => item.id !== blockedPhoto.id));
                setBlockToast(blockedPhoto);
                setReportAfterBlock(alsoReport ? blockedPhoto : null);
              }}
              onVote={(value) => void onVote(photo, value)}
              onUndo={(previous) => {
                if (!userId || busyId || !feedCardAcceptsVote(userId, photo.owner_id)) return;
                if (photo.demo) {
                  setPhotos((current) =>
                    current.map((item) =>
                      item.id === photo.id ? applyDemoVote(item, previous) : item,
                    ),
                  );
                  return;
                }
                setBusyId(photo.id);
                const request = previous
                  ? castVote(photo, previous, userId)
                  : clearVote(photo, userId);
                request
                  .then((updated) => {
                    setPhotos((current) =>
                      current.map((item) => (item.id === updated.id ? updated : item)),
                    );
                  })
                  .catch((undoError) => {
                    setError(undoError instanceof Error ? undoError.message : t('err.vote_undo'));
                  })
                  .finally(() => setBusyId(null));
              }}
            />
          ))
        : null}
      {blockToast ? (
        <View style={styles.toast} testID="block-toast">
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
                  setPhotos((current) =>
                    current.some((item) => item.id === photo.id) ? current : [photo, ...current],
                  );
                  setBlockToast(null);
                })
                .catch((undoError) => setError(blockErrorMessage(undoError)));
            }}
          />
        </View>
      ) : null}
      {reportAfterBlock && userId ? (
        <View style={styles.toast} testID="block-report-followup">
          <Text style={styles.note}>{t('report.title')}</Text>
          <Button
            label={t('report.r_spam')}
            testID="block-report-send"
            onPress={() => {
              void fileReport({
                reporterId: userId,
                photoId: reportAfterBlock.id,
                reason: t('report.r_spam'),
              }).finally(() => setReportAfterBlock(null));
            }}
          />
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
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
    margin: 16,
    gap: 8,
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
