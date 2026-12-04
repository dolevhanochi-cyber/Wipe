import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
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
import { PhotoCard } from '@/components/feed/PhotoCard';
import { Button } from '@/components/ui/Button';
import { colors, font, rtlText } from '@/constants/theme';
import { configMessage, getSupabaseConfigStatus } from '@/lib/env';
import { castVote, clearVote, loadFeed, type FeedPhoto } from '@/lib/feed';
import { feedCardAcceptsVote } from '@/lib/feed-visibility';
import { subscribePhotoRefresh } from '@/lib/photo-refresh';
import { FEED_TAB_ICON, FEED_TAB_PADDING, photoDetailVisibility } from '@/lib/photo-rules';
import type { VoteValue } from '@/lib/votes';

export default function HomeScreen() {
  const { session, preview } = useAuth();
  const userId = session?.user.id ?? null;
  const [photos, setPhotos] = useState<FeedPhoto[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const insets = useSafeAreaInsets();
  const tabBarHeight = FEED_TAB_PADDING + FEED_TAB_ICON + Math.max(insets.bottom, FEED_TAB_PADDING);
  const configured = getSupabaseConfigStatus() === 'ready';
  const visiblePhotos = userId ? photos : [];

  const refresh = useCallback(async () => {
    if (!userId) return;
    const next = await loadFeed(userId);
    setPhotos(next);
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
          setPhotos(next);
          setError(null);
          setLoaded(true);
        })
        .catch(() => {
          if (!active) return;
          setError('לא הצלחנו לטעון את הפיד. נסו שוב.');
          setLoaded(true);
        });
      return () => {
        active = false;
      };
    }, [userId]),
  );

  useEffect(
    () =>
      subscribePhotoRefresh(() => {
        void refresh().catch(() => setError('לא הצלחנו לטעון את הפיד. נסו שוב.'));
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
      setError('לא הצלחנו לטעון את הפיד. נסו שוב.');
    } finally {
      setRefreshing(false);
    }
  }, [refresh]);

  async function onVote(photo: FeedPhoto, value: VoteValue) {
    if (!userId || !feedCardAcceptsVote(userId, photo.owner_id)) return;
    setBusyId(photo.id);
    setError(null);
    try {
      const updated = await castVote(photo, value, userId);
      setPhotos((current) => current.map((item) => (item.id === updated.id ? updated : item)));
    } catch (voteError) {
      setError(voteError instanceof Error ? voteError.message : 'לא הצלחנו לשמור את ההצבעה.');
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
      {preview && !userId ? (
        <Text style={styles.note}>הפיד יופיע אחרי שמתחברים עם חשבון אמיתי.</Text>
      ) : null}
      {error ? (
        <View style={styles.feedError}>
          <Text style={[styles.note, styles.noteFlush]}>{error}</Text>
          <Button
            label="נסו שוב"
            variant="secondary"
            onPress={() => void onRefresh()}
            testID="feed-retry"
          />
        </View>
      ) : null}
      {!loaded && userId ? <ActivityIndicator color={colors.text} style={styles.spinner} /> : null}
      {loaded && configured && userId && visiblePhotos.length === 0 && !error ? (
        <Text style={styles.empty}>עדיין אין תמונות בפיד.</Text>
      ) : null}
      {visiblePhotos.map((photo) => (
        <PhotoCard
          key={photo.id}
          photo={photo}
          viewerId={userId}
          nowMs={nowMs}
          busy={busyId === photo.id}
          ownerView={photoDetailVisibility(userId, photo.owner_id).showDowns}
          onVote={(value) => void onVote(photo, value)}
          onUndo={(previous) => {
            if (!userId || busyId || !feedCardAcceptsVote(userId, photo.owner_id)) return;
            setBusyId(photo.id);
            const request = previous ? castVote(photo, previous, userId) : clearVote(photo, userId);
            request
              .then((updated) => {
                setPhotos((current) =>
                  current.map((item) => (item.id === updated.id ? updated : item)),
                );
              })
              .catch((undoError) => {
                setError(
                  undoError instanceof Error
                    ? undoError.message
                    : 'לא הצלחנו לבטל את ההצבעה. נסו שוב.',
                );
              })
              .finally(() => setBusyId(null));
          }}
        />
      ))}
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
