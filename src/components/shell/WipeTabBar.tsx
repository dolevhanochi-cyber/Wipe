import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useLocale } from '@/components/i18n/LocaleProvider';
import { TabBarIcon } from '@/components/shell/TabBarIcon';
import { colors, font, size } from '@/constants/theme';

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

export function WipeTabBar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const activeKey = state.routes[state.index]?.key;
  const routes = ORDER.map((name) => state.routes.find((route) => route.name === name)).filter(
    (route) => route !== undefined,
  );
  const family = locale === 'en' ? font.english : font.medium;
  const unreadCount = 0;

  return (
    <View
      style={[
        styles.bar,
        { paddingBottom: Math.max(insets.bottom, 8), direction: locale === 'he' ? 'rtl' : 'ltr' },
      ]}
    >
      {routes.map((route) => {
        const meta = ICONS[route.name as (typeof ORDER)[number]];
        const focused = route.key === activeKey;
        const label = t(meta.labelKey);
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
            accessibilityLabel={label}
            accessibilityState={{ selected: focused }}
            testID={`tab-${route.name}`}
            onPress={onPress}
            style={styles.item}
          >
            <View style={styles.iconSlot}>
              <TabBarIcon name={meta.icon} active={focused} />
              {route.name === 'notifications' ? (
                <View
                  pointerEvents="none"
                  testID="tab-notif-badge"
                  style={[
                    styles.notifBadge,
                    { top: size.tabNotifBadgeTop, right: size.tabNotifBadgeRight },
                    unreadCount > 0 && styles.notifBadgeOn,
                  ]}
                />
              ) : null}
            </View>
            <Text style={[styles.label, { fontFamily: family }, focused && styles.labelActive]}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: 6,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
    gap: 2,
  },
  iconSlot: {
    position: 'relative',
  },
  notifBadge: {
    position: 'absolute',
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
  },
  notifBadgeOn: {
    backgroundColor: colors.unlike,
  },
  label: {
    fontSize: 11,
    color: colors.muted,
  },
  labelActive: {
    color: colors.gold,
    fontFamily: font.bold,
  },
});
