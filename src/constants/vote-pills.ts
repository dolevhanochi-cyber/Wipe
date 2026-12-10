import { colors } from './colors';
import { PHOTO_CUBE } from './photo-cube';

/**
 * Decision 60 feed vote pills. Sides are physical: unlike on the left, like
 * on the right, in both languages. Icon files can be swapped without changing these numbers.
 *
 * Decision 66 (update 18:16, sep.photo_cube.layout): card = screen - 32 (margin 16),
 * cube = screen - 58 (12 inside the card + its 1px border, 29 from each screen edge),
 * button row = screen - 59, centered under the cube (0.5 narrower each side),
 * pill = (row - 12) / 2. 375: 343 / 317 / 316 / 152x52. 390: 358 / 332 / 331 / 159.5x52.
 */
export const VOTE_PILLS = {
  cardMarginX: 16,
  cardBorder: 1,
  frameInset: 12,
  /** The row is 1px narrower than the cube: 0.5 in from each cube edge. */
  rowInsetFromCube: 0.5,
  /** The frame is the raised cube L (decision 66). */
  frameRadius: PHOTO_CUBE.L.radius,
  frameBorder: PHOTO_CUBE.L.borderWidth,
  frameBorderColor: PHOTO_CUBE.L.borderColor,
  framePadding: 0,
  frameBg: colors.sunken,
  imageRadius: PHOTO_CUBE.L.radius - PHOTO_CUBE.L.borderWidth,
  rowGap: 12,
  rowHeight: 52,
  pillRadius: 26,
  /** 14px under the cube for its 7px thickness (sep.photo_cube.L.space_below). */
  photoToRow: PHOTO_CUBE.L.spaceBelow,
  rowToCaption: 6,
  captionPadX: 8,
  captionSize: 14.5,
  captionLine: 21,
  icon: 38,
  iconCircle: 44,
  iconGap: 8,
  labelSize: 16.5,
  countHeight: 24,
  countRadius: 12,
  countPadX: 7,
  countMinWidth: 24,
  lock: 16,
  touchMin: 44,
} as const;

/** Card width: screen - 32. */
export function voteCardWidth(screenWidth: number): number {
  return screenWidth - VOTE_PILLS.cardMarginX * 2;
}

/** Cube (outer frame) width: screen - 58. 317 at 375, 332 at 390. */
export function voteFrameWidth(screenWidth: number): number {
  const cardOuter = screenWidth - VOTE_PILLS.cardMarginX * 2;
  const cardContent = cardOuter - VOTE_PILLS.cardBorder * 2;
  return cardContent - VOTE_PILLS.frameInset * 2;
}

export function voteLayout(screenWidth: number) {
  const frame = voteFrameWidth(screenWidth);
  const frameLeft = VOTE_PILLS.cardMarginX + VOTE_PILLS.cardBorder + VOTE_PILLS.frameInset;
  const card = voteCardWidth(screenWidth);
  const row = frame - VOTE_PILLS.rowInsetFromCube * 2;
  const rowLeft = frameLeft + VOTE_PILLS.rowInsetFromCube;
  const photoCenter = frameLeft + frame / 2;
  const rowCenter = rowLeft + row / 2;
  const pill = (row - VOTE_PILLS.rowGap) / 2;
  const unlikeCenter = rowLeft + pill / 2;
  const likeCenter = rowLeft + pill + VOTE_PILLS.rowGap + pill / 2;
  return { card, frame, row, pill, frameLeft, rowLeft, photoCenter, rowCenter, unlikeCenter, likeCenter };
}

/** Physical row. Children are always [unlike, like]. */
export const voteRowStyle = {
  direction: 'ltr' as const,
  flexDirection: 'row' as const,
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
  height: VOTE_PILLS.rowHeight,
  marginTop: VOTE_PILLS.photoToRow,
  marginLeft: VOTE_PILLS.frameInset + VOTE_PILLS.rowInsetFromCube,
  marginRight: VOTE_PILLS.frameInset + VOTE_PILLS.rowInsetFromCube,
  gap: VOTE_PILLS.rowGap,
};

export const photoFrameStyle = {
  touchAction: 'pan-y' as const,
  marginLeft: VOTE_PILLS.frameInset,
  marginRight: VOTE_PILLS.frameInset,
  aspectRatio: 1 as const,
  borderRadius: VOTE_PILLS.frameRadius,
  borderWidth: VOTE_PILLS.frameBorder,
  borderColor: VOTE_PILLS.frameBorderColor,
  padding: VOTE_PILLS.framePadding,
  backgroundColor: VOTE_PILLS.frameBg,
  boxShadow: PHOTO_CUBE.L.boxShadow,
  /** The 2px lift. A margin, not a transform, so the measured photo rect stays exact for the page curl. */
  marginTop: PHOTO_CUBE.L.lift,
  overflow: 'visible' as const,
};

/** Inside one pill, reading direction only. The pill itself does not move. */
export function votePillPieces(
  locale: 'he' | 'en',
  hasExtra: boolean,
): ('icon' | 'label' | 'extra')[] {
  if (locale === 'he') return hasExtra ? ['extra', 'label', 'icon'] : ['label', 'icon'];
  return hasExtra ? ['icon', 'label', 'extra'] : ['icon', 'label'];
}
