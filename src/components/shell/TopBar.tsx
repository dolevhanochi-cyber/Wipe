import type { Href } from 'expo-router';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Wordmark } from '@/components/logo/Wordmark';
import { colors, ltrRow } from '@/constants/theme';

export function TopBar() {
  return (
    <View style={styles.bar}>
      <Wordmark width={92} />
      <View style={styles.actions}>
        <IconButton
          emoji="➕"
          label="העלאת תמונה"
          testID="topbar-upload"
          href={'/upload' as Href}
        />
        <IconButton
          emoji="⭐"
          label="מועדפים"
          testID="topbar-favorites"
          href={'/favorites' as Href}
        />
      </View>
    </View>
  );
}

function IconButton({
  emoji,
  label,
  href,
  testID,
}: {
  emoji: string;
  label: string;
  href: Href;
  testID: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      testID={testID}
      onPress={() => router.push(href)}
      style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
    >
      <Text style={styles.emoji}>{emoji}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    ...ltrRow,
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 56,
    paddingHorizontal: 16,
    backgroundColor: colors.background,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  actions: {
    ...ltrRow,
    alignItems: 'center',
    gap: 4,
  },
  iconButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.55,
  },
  emoji: {
    fontSize: 24,
  },
});
