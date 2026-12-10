import { Platform } from 'react-native';

/**
 * Theme B, light navy (decision 66, spec 11.34). One theme for the whole app:
 * there is no light/dark switch and the device color scheme is ignored.
 * Source of truth: design-v5/final/tokens.json `theme_b`.
 *
 * The first block keeps the names the screens already use, pointed at theme B.
 * The second block is the theme B palette under its token names.
 */
const themeB = {
  bg: '#3B5176',
  bgBottom: '#45608A',
  cardTop: '#4A6290',
  cardBottom: '#435A86',
  sunken: '#324766',
  raised: '#5A74A3',
  sheet: '#435A86',
  textSecondary: '#E1E7F0',
  textPlaceholder: '#D3DBE8',
  textDisabled: '#B9C5DA',
  goldLight: '#FFE07A',
  goldDark: '#F2B705',
  /** Gold text on any surface. #FFC928 as text on a card is only 3.96:1. */
  link: '#FFE07A',
  upText: '#A6F5D6',
  downText: '#FFDFDA',
  upFill: '#0F7A55',
  downFill: '#B3261E',
  dangerFill: '#B3261E',
  onDanger: '#FFFFFF',
  dangerText: '#FFDFDA',
  likePill: '#3D4C66',
  unlikePill: '#3A5079',
  /** #FF6B6B is a badge fill only, never text on a card. */
  badgeBg: '#FF6B6B',
  /** Dark digits on the red badge (theme_b on_badge). */
  onBadge: '#0B1424',
  inputBorder: '#B3C1DA',
  hairline: 'rgba(255,255,255,.16)',
  glass: 'rgba(46,64,98,.84)',
  glassFallback: '#2E4062',
  glassLine: 'rgba(255,255,255,.20)',
  tabInactive: '#E1E7F0',
  tabActiveLabel: '#FFE07A',
  tabPillFill: 'rgba(255,201,40,.18)',
  tabPillLine: 'rgba(255,201,40,.55)',
  successText: '#A6F5D6',
  toast: '#2A3C5C',
  onToast: '#FAF6EE',
  toastAction: '#FFE07A',
  scrim: 'rgba(10,18,36,.55)',
  photoScrimBottom: 'rgba(40,56,86,.80)',
  disabledFill: '#3A5079',
  dangerTile: 'rgba(255,107,107,.18)',
  chevron: '#C9D3E3',
  sheetHandle: '#8FA2C4',
  /** Navy shadow base (rgb 8,14,30) instead of black. */
  shadowRgb: '8,14,30',
} as const;

export const colors = {
  background: themeB.bg,
  canvas: themeB.bg,
  card: themeB.cardTop,
  /** Chips, tracks, avatar wells: sunken. unlike_pill is #3A5079, which vanishes on the #3B5176 page (1.01:1). */
  elevated: themeB.sunken,
  text: '#FAF6EE',
  muted: themeB.textSecondary,
  faint: themeB.textSecondary,
  border: themeB.hairline,
  surfaceMuted: themeB.sunken,
  gold: '#FFC928',
  ink: '#1E1A12',
  onGold: '#1E1A12',
  focus: '#FFC928',
  /** Text on cards and pages. Fills use likeFill / unlikeFill / badgeBg. */
  like: themeB.upText,
  likeFill: '#0F7A55',
  unlike: themeB.downText,
  unlikeFill: '#B3261E',
  stage: {
    fresh: '#F7F2E8',
    silver: '#AEB9C7',
    gold: '#E08A1E',
    star: '#7C5CFF',
    starSpark: '#FF5FA8',
    outline: '#F7F2E8',
    goldOutline: '#FFE9B0',
    newLabel: '#1E1A12',
  },
  /** Danger text. Danger buttons use dangerFill with onDanger. */
  danger: themeB.dangerText,
  ...themeB,
} as const;

/** Page background: gradient.page. */
export const PAGE_GRADIENT = `linear-gradient(180deg, ${themeB.bg} 0%, ${themeB.bg} 55%, ${themeB.bgBottom} 100%)`;
/** Card surface: gradient.card. */
export const CARD_GRADIENT = `linear-gradient(180deg, ${themeB.cardTop}, ${themeB.cardBottom})`;
/** Primary gold button: gradient.gold_button. */
export const GOLD_BUTTON_GRADIENT = 'linear-gradient(180deg,#FFD54F,#FFC928 55%,#F2B705)';
export const GOLD_BUTTON_SHADOW = '0 8px 22px rgba(255,201,40,.28), inset 0 1px 0 rgba(255,255,255,.5)';
/** Progress fill: gradient.gold_progress. */
export const GOLD_PROGRESS_GRADIENT = 'linear-gradient(90deg,#FFC928,#FFE07A)';
export const SHEET_SHADOW = '0 -20px 50px rgba(8,14,30,.45)';
export const TOAST_SHADOW = '0 12px 28px rgba(8,14,30,.5)';

/**
 * A CSS gradient as a background. Native reads experimental_backgroundImage;
 * react-native-web drops it, so web also gets plain backgroundImage (as QA F-3 did for the scrim).
 */
export function gradientBg(css: string): Record<string, string> {
  return Platform.OS === 'web' ? { experimental_backgroundImage: css, backgroundImage: css } : { experimental_backgroundImage: css };
}
