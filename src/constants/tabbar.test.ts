// @ts-nocheck
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  TABBAR,
  tabBadgeLabel,
  tabBarBottom,
  tabBarChrome,
  tabBarFlow,
  tabScrollPadding,
  tabBarBottomStyle,
  tabScrollPaddingStyle,
  tabToastBottom,
  TAB_SCRIM_GRADIENT,
  WEB_TABBAR_BOTTOM,
  TAB_ORDER,
  TAB_SCROLL_INDICATOR_INSETS,
  TAB_LABEL_MAX_EM,
  TAB_LABEL_MIN_SIZE,
  tabItemWidth,
  tabLabelSize,
} from './tabbar';

describe('floating tab bar', () => {
  test('uses the decision 61 capsule, not the old 86 or 67 bar', () => {
    expect(TABBAR.width).toBe(358);
    expect(TABBAR.height).toBe(64);
    expect(TABBAR.radius).toBe(32);
    expect(TABBAR.sideInset).toBe(16);
    expect(TABBAR.width).toBe(390 - TABBAR.sideInset * 2);
    expect(TABBAR.pillWidth).toBe(69.2);
    expect(TABBAR.pillHeight).toBe(52);
    expect(TABBAR.bell).toBe(34);
    expect(TABBAR.icon).toBe(27);
    expect(TABBAR.listPaddingBottom).toBe(100);
    expect(TABBAR.undoToastBottom).toBe(96);
    expect(TABBAR.height).not.toBe(86);
    expect(TABBAR.height).not.toBe(67);
  });

  test('bottom is 20 on a notched iPhone and 12 without a home indicator', () => {
    // README and spec 11.33: the list padding is 100 (64 + 20 + 16). The 20 already holds the safe area.
    expect(tabScrollPadding(34)).toBe(100);
    expect(tabScrollPadding(0)).toBe(100);
    expect(tabScrollPadding(8)).toBe(100);
    // A taller inset still clears the bar by 16.
    expect(tabScrollPadding(60)).toBe(64 + 46 + 16);
    expect(TAB_SCROLL_INDICATOR_INSETS.bottom).toBe(84);
    const tabs = join(__dirname, '../app/(app)/(tabs)');
    for (const name of [
      'upload.tsx',
      'index.tsx',
      'stars.tsx',
      'notifications.tsx',
      'profile.tsx',
      'settings/index.tsx',
    ]) {
      expect(readFileSync(join(tabs, name), 'utf8')).toContain('tabScrollPadding');
    }
    expect(tabBarBottom(34)).toBe(20);
    expect(tabBarBottom(0)).toBe(12);
    expect(tabBarBottom(8)).toBe(12);
  });

  test('keeps home, discover, stars, notifications, profile and does not flip that list for Hebrew', () => {
    expect(TAB_ORDER).toEqual(['home', 'discover', 'stars', 'notifications', 'profile']);
    expect(TAB_ORDER).not.toContain('upload');
    expect(tabBarFlow('he')).toEqual({ flexDirection: 'row-reverse', direction: 'ltr' });
    expect(tabBarFlow('en')).toEqual({ flexDirection: 'row', direction: 'ltr' });
  });

  test('puts the badge on the physical top-left and falls back to an opaque bar', () => {
    expect(TABBAR.badgeLeft).toBe(-5);
    expect(TABBAR.badgeTop).toBe(-3);
    expect(tabBarChrome({ blur: true, reducedTransparency: false })).toEqual({
      backgroundColor: 'rgba(46,64,98,.84)',
      blur: true,
    });
    expect(tabBarChrome({ blur: false, reducedTransparency: false }).backgroundColor).toBe('#2E4062');
    expect(tabBarChrome({ blur: true, reducedTransparency: true })).toEqual({
      backgroundColor: '#2E4062',
      blur: false,
    });
    expect(tabBadgeLabel(0)).toBeNull();
    expect(tabBadgeLabel(3)).toBe('3');
    expect(tabBadgeLabel(12)).toBe('9+');
  });

  test('keeps the pill and press values from tokens.json', () => {
    // 5 tabs of 69.2 fill the 346 inner width, and the border sits inside the 6px inset.
    expect(TABBAR.pillWidth * 5).toBeCloseTo(TABBAR.width - TABBAR.padding * 2, 5);
    expect(TABBAR.pillHeight).toBe(TABBAR.height - TABBAR.padding * 2);
    expect(TABBAR.borderWidth).toBe(1);
    expect(TABBAR.pressedActiveFill).toBe('rgba(255,201,40,0.32)');
    expect(TABBAR.pressMs).toBe(90);
    expect(TABBAR.activeMs).toBe(200);
    expect(TABBAR.innerHighlight).toBe('rgba(255,255,255,0.18)');
    expect(TABBAR.scrimHeight).toBe(120);
    expect(TABBAR.scrimEnd).toBe('rgba(40,56,86,.80)');
    expect(TABBAR.badgeSize).toBe(18);
    expect(TABBAR.badgeTextColor).toBe('#0B1424');
  });

  test('theme B glass (decision 66): only the colors changed', () => {
    expect(TABBAR.fill).toBe('rgba(46,64,98,.84)');
    expect(TABBAR.fallbackOpaque).toBe('#2E4062');
    expect(TABBAR.labelColor).toBe('#E1E7F0');
    expect(TABBAR.labelActiveColor).toBe('#FFE07A');
    expect(TABBAR.iconActiveColor).toBe('#FFC928');
    expect(TABBAR.pillFill).toBe('rgba(255,201,40,.18)');
    expect(TABBAR.pillBorder).toBe('rgba(255,201,40,.55)');
    expect(TABBAR.badgeRing).toBe('#2E4062');
    expect(TABBAR.height).toBe(64);
    expect(TABBAR.width).toBe(358);
  });

  test('the bar source applies those values and the bell uses the bell size', () => {
    const bar = readFileSync(join(__dirname, '../components/shell/WipeTabBar.tsx'), 'utf8');
    const icon = readFileSync(join(__dirname, '../components/shell/TabBarIcon.tsx'), 'utf8');
    expect(bar).toContain('TABBAR.padding - TABBAR.borderWidth');
    expect(bar).toContain('inset 0 1px 0');
    expect(bar).toContain('WebkitBackdropFilter');
    expect(bar).toContain('webBackdropBlurSupported');
    expect(bar).toContain('testID="tab-scrim"');
    expect(bar).toContain('itemActivePressed');
    expect(icon).toContain('size={TABBAR.bell}');
    expect(bar).not.toMatch(/right:\s*5/);
  });

  test('F-1: web uses env() for the bar, the list and the toasts; native keeps the numbers', () => {
    expect(WEB_TABBAR_BOTTOM).toBe('max(calc(env(safe-area-inset-bottom, 0px) - 14px), 12px)');
    expect(tabBarBottomStyle(0, 'web')).toBe(WEB_TABBAR_BOTTOM);
    expect(tabBarBottomStyle(34, 'ios')).toBe(20);
    expect(tabBarBottomStyle(0, 'ios')).toBe(12);
    expect(tabScrollPaddingStyle(0, 'web')).toBe('max(100px, calc(env(safe-area-inset-bottom, 0px) + 66px))');
    expect(tabScrollPaddingStyle(34, 'ios')).toBe(100);
    // 34px inset: bar bottom 20, bar top 84, toast 96. Same as before on native.
    expect(tabToastBottom(34, 'ios')).toBe(96);
    expect(tabToastBottom(0, 'ios')).toBe(96);
    expect(tabToastBottom(34, 'ios', 160)).toBe(256);
    expect(tabToastBottom(0, 'web')).toBe('max(96px, calc(env(safe-area-inset-bottom, 0px) + 62px))');
    expect(tabToastBottom(0, 'web', 160)).toContain('+ 160px');
    const index = readFileSync(join(__dirname, '../../public/index.html'), 'utf8');
    expect(index).toMatch(/name="viewport"[^>]*viewport-fit=cover/);
  });

  test('F-2: five tabs shrink evenly to fit at 320, 375, 390 and 430, capped at 69.2', () => {
    const bar = readFileSync(join(__dirname, '../components/shell/WipeTabBar.tsx'), 'utf8');
    expect(bar).toMatch(/item: \{[^}]*flexShrink: 1,[^}]*minWidth: 0,[^}]*maxWidth: TABBAR.pillWidth/);
    expect(bar).not.toMatch(/item: \{\s*width: TABBAR.pillWidth/);
    expect(bar).toContain("justifyContent: 'center',");
    for (const screen of [320, 375, 390, 430]) {
      const inner = screen - TABBAR.sideInset * 2 - TABBAR.padding * 2;
      const tab = Math.min(TABBAR.pillWidth, inner / 5);
      expect(tab * 5).toBeLessThanOrEqual(inner + 1e-9);
      expect(tab).toBeGreaterThan(44);
    }
  });

  test('F-3: the web scrim is a real CSS gradient', () => {
    const bar = readFileSync(join(__dirname, '../components/shell/WipeTabBar.tsx'), 'utf8');
    expect(TAB_SCRIM_GRADIENT).toBe('linear-gradient(180deg, rgba(40,56,86,0), rgba(40,56,86,.80))');
    expect(bar).toContain('backgroundImage: TAB_SCRIM_GRADIENT');
    expect(bar).toContain("Platform.OS === 'web' ? webScrim : null");
  });

  test('the bell badge still waits for real notifications', () => {
    const bar = readFileSync(join(__dirname, '../components/shell/WipeTabBar.tsx'), 'utf8');
    expect(bar).toContain('const unreadCount = 0;');
  });
});

describe('tab labels fit on narrow screens (QA v7.3 note, 320px)', () => {
  const he = JSON.parse(readFileSync(join(__dirname, '../i18n/he.json'), 'utf8')).nav;
  const en = JSON.parse(readFileSync(join(__dirname, '../i18n/en.json'), 'utf8')).nav;
  const keys = ['home', 'discover', 'stars', 'notifications', 'profile'];

  test('the measured widest labels are still the ones in the strings files', () => {
    // If these change, re-measure TAB_LABEL_MAX_EM from the bundled fonts.
    const longest = (nav) => keys.map((k) => nav[k]).sort((a, b) => b.length - a.length)[0];
    expect(longest(he)).toBe('כוכבי השבוע');
    expect(longest(en)).toBe('Discover');
    expect(TAB_LABEL_MAX_EM.he).toBeGreaterThanOrEqual(5.516);
    expect(TAB_LABEL_MAX_EM.en).toBeGreaterThanOrEqual(4.298);
  });

  test('tab width is 69.2 at 390 and shares the inner width below it', () => {
    expect(tabItemWidth(390)).toBeCloseTo(69.2);
    expect(tabItemWidth(430)).toBeCloseTo(69.2);
    expect(tabItemWidth(375)).toBeCloseTo(66.2);
    expect(tabItemWidth(320)).toBeCloseTo(55.2);
  });

  test('11px from 375 up, scaled down at 320 in Hebrew, never below the floor', () => {
    expect(tabLabelSize(390, 'he')).toBe(11);
    expect(tabLabelSize(375, 'he')).toBe(11);
    expect(tabLabelSize(430, 'he')).toBe(11);
    expect(tabLabelSize(320, 'he')).toBe(9);
    expect(tabLabelSize(320, 'en')).toBe(11);
    expect(tabLabelSize(200, 'he')).toBe(TAB_LABEL_MIN_SIZE);
  });

  test.each([320, 340, 360, 375, 390, 414, 430])('every label fits on one line at %ipx', (w) => {
    for (const locale of ['he', 'en']) {
      const size = tabLabelSize(w, locale);
      // Content box = tab width minus its 1px border each side.
      expect(size * TAB_LABEL_MAX_EM[locale]).toBeLessThanOrEqual(tabItemWidth(w) - 2);
    }
  });

  test('the tab bar uses the computed size and keeps one line', () => {
    const src = readFileSync(join(__dirname, '../components/shell/WipeTabBar.tsx'), 'utf8');
    expect(src).toContain('useWindowDimensions');
    expect(src).toContain('tabLabelSize(screenWidth');
    expect(src).toContain('fontSize: labelSize');
    expect(src).toContain('numberOfLines={1}');
  });
});
