import type { Href } from 'expo-router';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { NavIcon } from '@/components/shell/NavIcon';

import { Wordmark } from '@/components/logo/Wordmark';
import { colors, ltrRow } from '@/constants/theme';

export function TopBar() {
  return (
    <View style={styles.bar}>
      <Wordmark width={92} />
      <View style={styles.actions}>
        <IconButton
          icon="plus"
          label="העלאת תמונה"
          testID="topbar-upload"
          href={'/upload' as Href}
        />
        <IconButton
          icon="star"
          label="מועדפים"
          testID="topbar-favorites"
          href={'/favorites' as Href}
        />
      </View>
    </View>
  );
}

function IconButton({
  icon,
  label,
  href,
  testID,
}: {
  icon: 'plus' | 'star';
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
      <NavIcon name={icon} />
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
