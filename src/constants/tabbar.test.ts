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
  TAB_ORDER,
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
    expect(tabScrollPadding(34)).toBe(134);
    expect(tabScrollPadding(0)).toBe(100);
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
});