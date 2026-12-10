import { colors } from './colors';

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
  /** Inset from the outer edge to the tabs. The 1px border is part of it, so the inner box is 346x52. */
  padding: 6,
  borderWidth: 1,
  /** theme_b.tabbar.glass (decision 66). Only the glass colors changed. */
  fill: 'rgba(46,64,98,.84)',
  blur: 22,
  saturate: 165,
  border: 'rgba(255,255,255,.20)',
  shadow: 'rgba(8,14,30,0.40)',
  fallbackOpaque: '#2E4062',
  icon: 27,
  bell: 34,
  iconSlot: 34,
  labelSize: 11,
  labelColor: '#E1E7F0',
  /** Active label #FFE07A (text); the active icon stays #FFC928. */
  labelActiveColor: '#FFE07A',
  iconActiveColor: '#FFC928',
  pillWidth: 69.2,
  pillHeight: 52,
  pillRadius: 26,
  pillFill: 'rgba(255,201,40,.18)',
  pillBorder: 'rgba(255,201,40,.55)',
  pressedFill: 'rgba(247,242,232,0.14)',
  pressedActiveFill: 'rgba(255,201,40,0.32)',
  pressedScale: 0.92,
  pressMs: 90,
  activeMs: 200,
  innerHighlight: 'rgba(255,255,255,0.18)',
  shadowOffsetY: 12,
  shadowBlur: 32,
  badgeSize: 18,
  badgeLeft: -5,
  badgeTop: -3,
  badgeColor: '#FF6B6B',
  badgeTextColor: colors.onBadge,
  badgeRing: '#2E4062',
  scrimHeight: 120,
  scrimEnd: 'rgba(40,56,86,.80)',
  listPaddingBottom: 100,
  indicatorInsetBottom: 84,
  undoToastBottom: 96,
} as const;

/**
 * Scroll clearance for the floating bar: 100 (64 + 20 + 16). The 20 already
 * contains the iPhone safe area, so the inset is not added on top. A device
 * with an unusually tall inset grows it so the bar never covers the last card.
 */
export function tabScrollPadding(safeAreaBottom: number): number {
  const barTop = TABBAR.height + tabBarBottom(Math.max(0, safeAreaBottom));
  return Math.max(TABBAR.listPaddingBottom, barTop + 16);
}

/** iOS scroll indicator inset, so the indicator stops above the bar (84 = 100 - 16). */
export const TAB_SCROLL_INDICATOR_INSETS = { bottom: TABBAR.indicatorInsetBottom } as const;

/** bottom = max(safe-area-inset-bottom - 14, 12). A 34px home indicator lands at 20. */
export function tabBarBottom(safeAreaBottom: number): number {
  return Math.max(safeAreaBottom - 14, 12);
}

/**
 * Web never receives the safe-area inset through React Native (QA F-1, v7.2), so the
 * web build lets the browser apply the same formula with env(). index.html already
 * sets viewport-fit=cover, without which env() is always 0.
 */
const SAFE = 'env(safe-area-inset-bottom, 0px)';

/** bar bottom on web: max(inset - 14, 12), the same rule as tabBarBottom. */
export const WEB_TABBAR_BOTTOM = `max(calc(${SAFE} - 14px), 12px)`;

/** List clearance on web: max(100, barBottom + 64 + 16) = max(100, inset + 66). */
export const WEB_TAB_SCROLL_PADDING = `max(${TABBAR.listPaddingBottom}px, calc(${SAFE} + 66px))`;

type CssLength = number | string;

export function tabBarBottomStyle(safeAreaBottom: number, os: string): CssLength {
  return os === 'web' ? WEB_TABBAR_BOTTOM : tabBarBottom(safeAreaBottom);
}

export function tabScrollPaddingStyle(safeAreaBottom: number, os: string): CssLength {
  return os === 'web' ? WEB_TAB_SCROLL_PADDING : tabScrollPadding(safeAreaBottom);
}

/**
 * A toast 12px above the bar, plus `extra`. 96 with a 34px indicator, as before.
 * On web: max(96, inset + 62) + extra.
 */
export function tabToastBottom(safeAreaBottom: number, os: string, extra = 0): CssLength {
  if (os === 'web') {
    const base = `max(${TABBAR.undoToastBottom}px, calc(${SAFE} + 62px))`;
    return extra ? `calc(${base} + ${extra}px)` : base;
  }
  return Math.max(TABBAR.undoToastBottom, tabBarBottom(Math.max(0, safeAreaBottom)) + TABBAR.height + 12) + extra;
}

/** The scrim. Native reads experimental_backgroundImage; web needs plain CSS backgroundImage (QA F-3). */
export const TAB_SCRIM_GRADIENT = `linear-gradient(180deg, rgba(40,56,86,0), ${TABBAR.scrimEnd})`;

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

/** True when the browser can blur what is behind the bar. Without it the bar is opaque. */
export function webBackdropBlurSupported(): boolean {
  const css = (globalThis as { CSS?: { supports?: (property: string, value: string) => boolean } }).CSS;
  if (!css || typeof css.supports !== 'function') return false;
  return css.supports('backdrop-filter', 'blur(1px)') || css.supports('-webkit-backdrop-filter', 'blur(1px)');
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

/**
 * Widest tab label per locale, in em, measured from the bundled fonts at the active weight
 * (Heebo 700 "כוכבי השבוע" 5.516em, Plus Jakarta Sans 700 "Discover" 4.298em). Rounded up.
 */
export const TAB_LABEL_MAX_EM = { he: 5.52, en: 4.3 } as const;
/** Smallest label size we scale down to on narrow screens (QA v7.3 note: 320px). */
export const TAB_LABEL_MIN_SIZE = 9;

/** Width of one tab at a given screen width: the bar minus its 6px inset, split by five, capped at 69.2. */
export function tabItemWidth(screenWidth: number): number {
  const bar = Math.min(TABBAR.width, screenWidth - TABBAR.sideInset * 2);
  const inner = bar - TABBAR.padding * 2;
  return Math.min(TABBAR.pillWidth, inner / 5);
}

/**
 * Label size that keeps the widest label on one line. 11 from 375 up; steps down by 0.5
 * on narrower screens (9 at 320 in Hebrew). Leaves room for the tab's 1px border and 1px slack each side.
 */
export function tabLabelSize(screenWidth: number, locale: 'he' | 'en'): number {
  const room = tabItemWidth(screenWidth) - 2 - 2;
  const fit = Math.floor((room / TAB_LABEL_MAX_EM[locale]) * 2) / 2;
  return Math.max(TAB_LABEL_MIN_SIZE, Math.min(TABBAR.labelSize, fit));
}
