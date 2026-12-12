import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { useLocale } from '@/components/i18n/LocaleProvider';
import { TabBarIcon } from '@/components/shell/TabBarIcon';
import {
  TAB_SCRIM_GRADIENT,
  TABBAR,
  tabBadgeLabel,
  tabBarBottomStyle,
  tabBarChrome,
  tabBarFlow,
  tabLabelSize,
  webBackdropBlurSupported,
} from '@/constants/tabbar';
import { font } from '@/constants/theme';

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

/** Hidden tab routes that light another tab. */
export const LIT_AS_PROFILE: readonly string[] = ['u/[username]'];

export function WipeTabBar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const { width: screenWidth } = useWindowDimensions();
  // QA v7.3 note: at 320 "כוכבי השבוע" did not fit at 11px. Scale down a little, stay on one line.
  const labelSize = tabLabelSize(screenWidth, locale === 'en' ? 'en' : 'he');
  const reducedTransparency = reducedTransparencyNow();
  const [reducedMotion, setReducedMotion] = useState(false);
  // v7.8a item 2: on someone else's profile (/u/<name>) the "פרופיל" tab is the lit one.
  const activeRoute = state.routes[state.index];
  const activeKey = activeRoute?.name && LIT_AS_PROFILE.includes(activeRoute.name)
    ? state.routes.find((route) => route.name === 'profile')?.key
    : activeRoute?.key;
  const routes = ORDER.map((name) => state.routes.find((route) => route.name === name)).filter(
    (route) => route !== undefined,
  );
  const family = locale === 'en' ? font.english : font.medium;
  const activeFamily = locale === 'en' ? font.englishBold : font.bold;
  const flow = tabBarFlow(locale === 'he' ? 'he' : 'en');
  const chrome = tabBarChrome({
    blur: Platform.OS === 'web' && webBackdropBlurSupported(),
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
        pointerEvents="none"
        testID="tab-scrim"
        style={[styles.scrim, Platform.OS === 'web' ? webScrim : null]}
      />
      <View
        accessibilityRole="tablist"
        testID="tab-bar"
        style={[
          styles.bar,
          flow,
          {
            // Web: CSS env() (QA F-1). The cast is because RN types only allow numbers here.
            bottom: tabBarBottomStyle(insets.bottom, Platform.OS) as number,
            backgroundColor: chrome.backgroundColor,
          },
          chrome.blur ? webBlur : null,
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
            // Lit is not the same as current: from /u/<name>, the profile tab still opens my profile.
            if (route.key !== activeRoute?.key && !event.defaultPrevented) navigateToTab(route.key);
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
                pressed && focused && styles.itemActivePressed,
                pressed && !reducedMotion && styles.itemScale,
                Platform.OS === 'web' && !reducedMotion ? webTransition : null,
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
              <Text
                testID={`tab-label-${route.name}`}
                numberOfLines={1}
                style={[
                  styles.label,
                  { fontFamily: family, fontSize: labelSize },
                  focused && [styles.labelActive, { fontFamily: activeFamily }],
                ]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Web only. Color moves in 200ms ease-out, the press scale in 90ms. Not applied with reduced motion. */
const webTransition = {
  transition: `background-color ${TABBAR.activeMs}ms ease-out, border-color ${TABBAR.activeMs}ms ease-out, transform ${TABBAR.pressMs}ms ease-out`,
} as object;

/** Web only (QA F-3). react-native-web drops experimental_backgroundImage. */
const webScrim = { backgroundImage: TAB_SCRIM_GRADIENT } as object;

const webBlur = {
  backdropFilter: `blur(${TABBAR.blur}px) saturate(${TABBAR.saturate}%)`,
  // Older Safari only knows the prefixed name.
  WebkitBackdropFilter: `blur(${TABBAR.blur}px) saturate(${TABBAR.saturate}%)`,
} as object;

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  scrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: TABBAR.scrimHeight,
    experimental_backgroundImage: TAB_SCRIM_GRADIENT,
  },
  bar: {
    position: 'absolute',
    left: TABBAR.sideInset,
    right: TABBAR.sideInset,
    height: TABBAR.height,
    borderRadius: TABBAR.radius,
    // The 1px border is inside the 6px inset, so the tabs get the full 346x52.
    padding: TABBAR.padding - TABBAR.borderWidth,
    alignItems: 'center',
    // QA F-2: five tabs share the inner width and stay centred when they hit the 69.2 cap.
    justifyContent: 'center',
    borderWidth: TABBAR.borderWidth,
    borderColor: TABBAR.border,
    boxShadow: `0 ${TABBAR.shadowOffsetY}px ${TABBAR.shadowBlur}px ${TABBAR.shadow}, inset 0 1px 0 ${TABBAR.innerHighlight}`,
    elevation: 12,
  },
  item: {
    // QA F-2: up to 69.2 each, shrinking evenly when the inner width is smaller (331 at 375, 276 at 320).
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
    maxWidth: TABBAR.pillWidth,
    height: TABBAR.pillHeight,
    borderRadius: TABBAR.pillRadius,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  itemActive: {
    backgroundColor: TABBAR.pillFill,
    borderColor: TABBAR.pillBorder,
  },
  itemActivePressed: {
    backgroundColor: TABBAR.pressedActiveFill,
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
    borderColor: TABBAR.badgeRing,
  },
  badgeText: {
    color: TABBAR.badgeTextColor,
    fontSize: 11,
    fontFamily: font.bold,
  },
  label: {
    maxWidth: '100%',
    fontSize: TABBAR.labelSize,
    color: TABBAR.labelColor,
  },
  labelActive: {
    color: TABBAR.labelActiveColor,
  },
});
