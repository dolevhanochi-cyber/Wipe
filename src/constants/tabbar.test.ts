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
      backgroundColor: 'rgba(14,24,42,0.82)',
      blur: true,
    });
    expect(tabBarChrome({ blur: false, reducedTransparency: false }).backgroundColor).toBe('#121C30');
    expect(tabBarChrome({ blur: true, reducedTransparency: true })).toEqual({
      backgroundColor: '#121C30',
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
    expect(TABBAR.innerHighlight).toBe('rgba(255,255,255,0.14)');
    expect(TABBAR.scrimHeight).toBe(120);
    expect(TABBAR.scrimEnd).toBe('rgba(11,20,36,0.78)');
    expect(TABBAR.badgeSize).toBe(18);
    expect(TABBAR.badgeTextColor).toBe('#0B1424');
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
    expect(TAB_SCRIM_GRADIENT).toBe('linear-gradient(180deg, rgba(11,20,36,0), rgba(11,20,36,0.78))');
    expect(bar).toContain('backgroundImage: TAB_SCRIM_GRADIENT');
    expect(bar).toContain("Platform.OS === 'web' ? webScrim : null");
  });

  test('the bell badge still waits for real notifications', () => {
    const bar = readFileSync(join(__dirname, '../components/shell/WipeTabBar.tsx'), 'utf8');
    expect(bar).toContain('const unreadCount = 0;');
  });
});
