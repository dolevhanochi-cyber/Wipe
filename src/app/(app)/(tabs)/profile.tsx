import type { Href } from 'expo-router';
import { router } from 'expo-router';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { Button } from '@/components/ui/Button';
import { colors, font, rtlText } from '@/constants/theme';
import { adminBadgeLabel } from '@/lib/admin';

export default function ProfileScreen() {
  const { session, profile, preview, isAdmin, signOut } = useAuth();
  const username = profile?.username ?? (preview ? 'תצוגה מקדימה' : 'פרופיל');
  const badge = adminBadgeLabel(Boolean(profile?.is_admin));

  return (
    <View style={styles.screen}>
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
        הגלריה, התמונות בדרך, הפעמון וההגדרות יגיעו בשלב הבא. התראות יופיעו כאן, ונקודה על כפתור
        הפרופיל כשיש חדשות.
      </Text>
      <Button label="יציאה" variant="secondary" onPress={() => void signOut()} testID="sign-out" />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: 24,
    paddingTop: 28,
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
