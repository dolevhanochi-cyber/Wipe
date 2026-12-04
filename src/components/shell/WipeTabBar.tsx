import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, ltrRow } from '@/constants/theme';

const ORDER = ['index', 'search', 'leaderboard', 'profile'] as const;

const ICONS: Record<(typeof ORDER)[number], { emoji: string; label: string; featured?: boolean }> =
  {
    index: { emoji: '🏠', label: 'בית' },
    search: { emoji: '🔍', label: 'חיפוש' },
    leaderboard: { emoji: '🧻', label: 'לוחות מובילים', featured: true },
    profile: { emoji: '👤', label: 'פרופיל' },
  };

export function WipeTabBar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const activeKey = state.routes[state.index]?.key;
  const routes = ORDER.map((name) => state.routes.find((route) => route.name === name)).filter(
    (route) => route !== undefined,
  );

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      {routes.map((route) => {
        const meta = ICONS[route.name as (typeof ORDER)[number]];
        const focused = route.key === activeKey;
        const onPress = () => {
          const event = emitter.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (!focused && !event.defaultPrevented) navigateToTab(route.key);
        };

        return (
          <Pressable
            key={route.key}
            accessibilityRole="button"
            accessibilityLabel={meta.label}
            accessibilityState={{ selected: focused }}
            testID={`tab-${route.name}`}
            onPress={onPress}
            style={styles.item}
          >
            <View style={[styles.iconWrap, focused && styles.iconWrapActive]}>
              <Text style={[styles.emoji, meta.featured && styles.featured]}>{meta.emoji}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    ...ltrRow,
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: 8,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
  },
  iconWrap: {
    minWidth: 48,
    minHeight: 40,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapActive: {
    backgroundColor: colors.surfaceMuted,
  },
  emoji: {
    fontSize: 24,
  },
  featured: {
    fontSize: 30,
  },
});
