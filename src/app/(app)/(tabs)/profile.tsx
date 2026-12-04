import type { Href } from 'expo-router';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { PhotoCard } from '@/components/feed/PhotoCard';
import { Button } from '@/components/ui/Button';
import { colors, font, rtlText } from '@/constants/theme';
import { adminBadgeLabel } from '@/lib/admin';
import { castVote, clearVote, loadOwnPhotos, type FeedPhoto } from '@/lib/feed';
import { subscribePhotoRefresh } from '@/lib/photo-refresh';
import type { VoteValue } from '@/lib/votes';

export default function ProfileScreen() {
  const { session, profile, preview, isAdmin, signOut } = useAuth();
  const userId = session?.user.id ?? null;
  const username = profile?.username ?? (preview ? 'תצוגה מקדימה' : 'פרופיל');
  const badge = adminBadgeLabel(Boolean(profile?.is_admin));
  const [ownPhotos, setOwnPhotos] = useState<FeedPhoto[]>([]);
  const [galleryError, setGalleryError] = useState<string | null>(null);
  const [galleryLoaded, setGalleryLoaded] = useState(false);
  const [nowMs] = useState(() => Date.now());
  const [busyId, setBusyId] = useState<string | null>(null);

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
        setGalleryError('לא הצלחנו לטעון את התמונות. נסו שוב.');
      });
    return () => {
      active = false;
    };
  }, [userId]);

  useFocusEffect(reloadGallery);

  useEffect(() => subscribePhotoRefresh(() => void reloadGallery()), [reloadGallery]);

  async function onVote(photo: FeedPhoto, value: VoteValue) {
    if (!userId || busyId) return;
    setBusyId(photo.id);
    try {
      const updated = await castVote(photo, value, userId);
      setOwnPhotos((current) => current.map((item) => (item.id === updated.id ? updated : item)));
    } catch {
      // Own photos cannot be voted. The card snaps back.
    } finally {
      setBusyId(null);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {profile?.avatar_url ? (
        <Image source={{ uri: profile.avatar_url }} style={styles.avatar} />
      ) : (
        <View style={styles.avatarFallback}>
          <Text style={styles.avatarLetter}>{username.slice(0, 1)}</Text>
        </View>
      )}
      <View style={styles.nameRow}>
        <Text style={styles.username}>{username}</Text>
        {badge ? (
          <Text style={styles.badge} testID="admin-badge">
            {badge}
          </Text>
        ) : null}
      </View>
      {isAdmin ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/admin' as Href)}
          style={styles.adminLink}
          testID="admin-entry"
        >
          <Text style={styles.adminLinkText}>ניהול</Text>
        </Pressable>
      ) : null}
      {session?.user.email ? <Text style={styles.email}>{session.user.email}</Text> : null}
      <Text style={styles.body}>
        הפעמון וההגדרות יגיעו בשלב הבא. התראות יופיעו כאן, ונקודה על כפתור הפרופיל כשיש חדשות.
      </Text>
      <Button label="יציאה" variant="secondary" onPress={() => void signOut()} testID="sign-out" />
      <Text style={styles.section}>בדרך</Text>
      {galleryError ? (
        <View style={styles.galleryError}>
          <Text style={styles.error}>{galleryError}</Text>
          <Button
            label="נסו שוב"
            variant="secondary"
            onPress={() => void reloadGallery()}
            testID="own-photos-retry"
          />
        </View>
      ) : null}
      {!galleryError && galleryLoaded && ownPhotos.length === 0 ? (
        <Text style={styles.empty}>אין תמונות בדרך כרגע</Text>
      ) : null}
      {ownPhotos.length === 0
        ? null
        : ownPhotos.map((photo) => (
            <PhotoCard
              key={photo.id}
              photo={{ ...photo, username }}
              viewerId={userId}
              nowMs={nowMs}
              busy={busyId === photo.id}
              ownerView
              onVote={(value) => void onVote(photo, value)}
              onUndo={(previous) => {
                if (!userId || busyId) return;
                setBusyId(photo.id);
                const request = previous
                  ? castVote(photo, previous, userId)
                  : clearVote(photo, userId);
                request
                  .then((updated) => {
                    setOwnPhotos((current) =>
                      current.map((item) => (item.id === updated.id ? updated : item)),
                    );
                  })
                  .catch(() => undefined)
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
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 32,
  },
  section: {
    ...rtlText,
    marginTop: 28,
    fontFamily: font.heading,
    fontSize: 24,
    color: colors.text,
  },
  empty: {
    ...rtlText,
    marginTop: 8,
    fontFamily: font.regular,
    fontSize: 16,
    color: colors.muted,
  },
  galleryError: {
    marginTop: 8,
    gap: 12,
  },
  error: {
    ...rtlText,
    fontFamily: font.bold,
    fontSize: 16,
    lineHeight: 24,
    color: colors.danger,
  },
  avatar: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignSelf: 'flex-start',
    backgroundColor: colors.surfaceMuted,
  },
  avatarFallback: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignSelf: 'flex-start',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceMuted,
  },
  avatarLetter: {
    fontFamily: font.bold,
    fontSize: 32,
    color: colors.text,
  },
  nameRow: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  username: {
    ...rtlText,
    fontFamily: font.bold,
    fontSize: 28,
    color: colors.text,
  },
  badge: {
    ...rtlText,
    fontFamily: font.bold,
    fontSize: 13,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.text,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  adminLink: {
    alignSelf: 'flex-start',
    marginTop: 8,
  },
  adminLinkText: {
    ...rtlText,
    fontFamily: font.medium,
    fontSize: 15,
    color: colors.text,
  },
  email: {
    marginTop: 4,
    textAlign: 'right',
    writingDirection: 'ltr',
    fontFamily: font.regular,
    fontSize: 14,
    color: colors.muted,
  },
  body: {
    ...rtlText,
    marginTop: 16,
    marginBottom: 24,
    fontFamily: font.regular,
    fontSize: 16,
    lineHeight: 24,
    color: colors.muted,
  },
});
