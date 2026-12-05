/**
 * Decision 60 feed vote pills. Sides are physical: unlike on the left, like
 * on the right, in both languages. The row shares the photo frame's width.
 * Icon files can be swapped without changing these numbers.
 */
export const VOTE_PILLS = {
  cardMarginX: 10,
  cardBorder: 1,
  frameInset: 8,
  frameRadius: 20,
  frameBorder: 1.5,
  frameBorderColor: 'rgba(255,201,40,0.55)',
  framePadding: 5,
  frameBg: '#0F1829',
  imageRadius: 14,
  rowGap: 12,
  rowHeight: 52,
  pillRadius: 26,
  photoToRow: 10,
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

/** Outer frame width. At 390 this is 352 (card content minus 8 on each side). */
export function voteFrameWidth(screenWidth: number): number {
  const cardOuter = screenWidth - VOTE_PILLS.cardMarginX * 2;
  const cardContent = cardOuter - VOTE_PILLS.cardBorder * 2;
  return cardContent - VOTE_PILLS.frameInset * 2;
}

export function voteLayout(screenWidth: number) {
  const frame = voteFrameWidth(screenWidth);
  const frameLeft = VOTE_PILLS.cardMarginX + VOTE_PILLS.cardBorder + VOTE_PILLS.frameInset;
  const photoCenter = frameLeft + frame / 2;
  const rowCenter = frameLeft + frame / 2;
  const pill = (frame - VOTE_PILLS.rowGap) / 2;
  const unlikeCenter = frameLeft + pill / 2;
  const likeCenter = frameLeft + pill + VOTE_PILLS.rowGap + pill / 2;
  return { frame, pill, frameLeft, photoCenter, rowCenter, unlikeCenter, likeCenter };
}

/** Physical row. Children are always [unlike, like]. */
export const voteRowStyle = {
  direction: 'ltr' as const,
  flexDirection: 'row' as const,
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
  height: VOTE_PILLS.rowHeight,
  marginTop: VOTE_PILLS.photoToRow,
  marginLeft: VOTE_PILLS.frameInset,
  marginRight: VOTE_PILLS.frameInset,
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
};

/** Inside one pill, reading direction only. The pill itself does not move. */
export function votePillPieces(
  locale: 'he' | 'en',
  hasExtra: boolean,
): ('icon' | 'label' | 'extra')[] {
  if (locale === 'he') return hasExtra ? ['extra', 'label', 'icon'] : ['label', 'icon'];
  return hasExtra ? ['icon', 'label', 'extra'] : ['icon', 'label'];
}
