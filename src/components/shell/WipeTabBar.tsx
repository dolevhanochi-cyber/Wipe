import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { useLocale } from '@/components/i18n/LocaleProvider';
import { TabBarIcon } from '@/components/shell/TabBarIcon';
import { TABBAR, tabBadgeLabel, tabBarBottom, tabBarChrome, tabBarFlow } from '@/constants/tabbar';
import { colors, font } from '@/constants/theme';

const ORDER = ['index', 'discover', 'stars', 'notifications', 'profile'] as const;

const ICONS: Record<
  (typeof ORDER)[number],
  { icon: 'home' | 'discover' | 'stars' | 'notifications' | 'profile'; labelKey: string }
> = {
  index: { icon: 'home', labelKey: 'nav.home' },
  discover: { icon: 'discover', labelKey: 'nav.discover' },
  stars: { icon: 'stars', labelKey: 'nav.stars' },
  notifications: { icon: 'notifications', labelKey: 'nav.notifications' },
  profile: { icon: 'profile', labelKey: 'nav.profile' },
};

function reducedTransparencyNow(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-transparency: reduce)').matches;
}

export function WipeTabBar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const reducedTransparency = reducedTransparencyNow();
  const [reducedMotion, setReducedMotion] = useState(false);
  const activeKey = state.routes[state.index]?.key;
  const routes = ORDER.map((name) => state.routes.find((route) => route.name === name)).filter(
    (route) => route !== undefined,
  );
  const family = locale === 'en' ? font.english : font.medium;
  const flow = tabBarFlow(locale === 'he' ? 'he' : 'en');
  const chrome = tabBarChrome({
    blur: Platform.OS === 'web',
    reducedTransparency,
  });
  const unreadCount = 0;
  const badge = tabBadgeLabel(unreadCount);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) setReducedMotion(enabled);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  return (
    <View pointerEvents="box-none" style={styles.overlay}>
      <View
        accessibilityRole="tablist"
        testID="tab-bar"
        style={[
          styles.bar,
          flow,
          {
            bottom: tabBarBottom(insets.bottom),
            backgroundColor: chrome.backgroundColor,
          },
          chrome.blur ? styles.blur : null,
        ]}
      >
        {routes.map((route) => {
          const meta = ICONS[route.name as (typeof ORDER)[number]];
          const focused = route.key === activeKey;
          const label = t(meta.labelKey);
          const accessible =
            route.name === 'notifications' && badge
              ? t('nav.aria_notifications_unread', { n: badge })
              : label;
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
              accessibilityRole="tab"
              accessibilityLabel={accessible}
              accessibilityState={{ selected: focused }}
              aria-selected={focused}
              testID={`tab-${route.name}`}
              onPress={onPress}
              style={({ pressed }) => [
                styles.item,
                focused && styles.itemActive,
                pressed && !focused && styles.itemPressed,
                pressed && !reducedMotion && styles.itemScale,
              ]}
            >
              <View style={styles.iconSlot}>
                <TabBarIcon name={meta.icon} active={focused} />
                {route.name === 'notifications' && badge ? (
                  <View pointerEvents="none" testID="tab-notif-badge" style={styles.notifBadge}>
                    <Text style={styles.badgeText}>{badge}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.label, { fontFamily: family }, focused && styles.labelActive]}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  bar: {
    position: 'absolute',
    left: TABBAR.sideInset,
    right: TABBAR.sideInset,
    height: TABBAR.height,
    borderRadius: TABBAR.radius,
    padding: TABBAR.padding,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: TABBAR.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.45,
    shadowRadius: 32,
    elevation: 12,
  },
  blur: {
    backdropFilter: `blur(${TABBAR.blur}px) saturate(${TABBAR.saturate}%)`,
  },
  item: {
    width: TABBAR.pillWidth,
    height: TABBAR.pillHeight,
    borderRadius: TABBAR.pillRadius,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemActive: {
    backgroundColor: TABBAR.pillFill,
    borderWidth: 1,
    borderColor: TABBAR.pillBorder,
  },
  itemPressed: {
    backgroundColor: TABBAR.pressedFill,
  },
  itemScale: {
    transform: [{ scale: TABBAR.pressedScale }],
  },
  iconSlot: {
    width: TABBAR.iconSlot,
    height: TABBAR.iconSlot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifBadge: {
    position: 'absolute',
    left: TABBAR.badgeLeft,
    top: TABBAR.badgeTop,
    minWidth: TABBAR.badgeSize,
    height: TABBAR.badgeSize,
    borderRadius: TABBAR.badgeSize / 2,
    paddingHorizontal: 4,
    backgroundColor: TABBAR.badgeColor,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(14,24,42,0.9)',
  },
  badgeText: {
    color: colors.background,
    fontSize: 11,
    fontFamily: font.bold,
  },
  label: {
    fontSize: TABBAR.labelSize,
    color: TABBAR.labelColor,
  },
  labelActive: {
    color: TABBAR.labelActiveColor,
    fontFamily: font.bold,
  },
});
