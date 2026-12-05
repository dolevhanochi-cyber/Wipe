/**
 * Decision 61 floating tab bar. These numbers replace the old full-width
 * bar (86) and the old web measurement of that bar (67).
 */

export const TAB_ORDER = ['home', 'discover', 'stars', 'notifications', 'profile'] as const;

export const TABBAR = {
  width: 358,
  sideInset: 16,
  height: 64,
  radius: 32,
  padding: 6,
  fill: 'rgba(14,24,42,0.82)',
  blur: 22,
  saturate: 165,
  border: 'rgba(247,242,232,0.16)',
  shadow: 'rgba(0,0,0,0.45)',
  fallbackOpaque: '#121C30',
  icon: 27,
  bell: 34,
  iconSlot: 34,
  labelSize: 11,
  labelColor: '#A8B4C8',
  labelActiveColor: '#FFC928',
  pillWidth: 69.2,
  pillHeight: 52,
  pillRadius: 26,
  pillFill: 'rgba(255,201,40,0.16)',
  pillBorder: 'rgba(255,201,40,0.45)',
  pressedFill: 'rgba(247,242,232,0.14)',
  pressedScale: 0.92,
  badgeSize: 18,
  badgeLeft: -5,
  badgeTop: -3,
  badgeColor: '#FF6B6B',
  listPaddingBottom: 100,
  undoToastBottom: 96,
} as const;

/** Scroll clearance for the floating bar: about 100px, plus the safe-area inset. */
export function tabScrollPadding(safeAreaBottom: number): number {
  return TABBAR.listPaddingBottom + Math.max(0, safeAreaBottom);
}

/** bottom = max(safe-area-inset-bottom - 14, 12). A 34px home indicator lands at 20. */
export function tabBarBottom(safeAreaBottom: number): number {
  return Math.max(safeAreaBottom - 14, 12);
}

/** Physical order. Hebrew reverses the row; it does not use direction:rtl, so left/top stay physical. */
export function tabBarFlow(locale: 'he' | 'en'): {
  flexDirection: 'row' | 'row-reverse';
  direction: 'ltr';
} {
  return {
    flexDirection: locale === 'he' ? 'row-reverse' : 'row',
    direction: 'ltr',
  };
}

export function tabBarChrome(options: { blur: boolean; reducedTransparency: boolean }): {
  backgroundColor: string;
  blur: boolean;
} {
  if (!options.blur || options.reducedTransparency) {
    return { backgroundColor: TABBAR.fallbackOpaque, blur: false };
  }
  return { backgroundColor: TABBAR.fill, blur: true };
}

export function tabBadgeLabel(count: number): string | null {
  if (count <= 0) return null;
  if (count > 9) return '9+';
  return String(count);
}
