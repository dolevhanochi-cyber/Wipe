import {
  photoFrameStyle,
  voteFrameWidth,
  voteLayout,
  votePillPieces,
  voteRowStyle,
  VOTE_PILLS,
} from './vote-pills';

const WIDTHS = [360, 375, 390, 414, 430];

describe('feed vote pill geometry', () => {
  test('375: card 343, cube 317 at 29 from each edge, row 316, pills 152x52 (decision 66, 18:16)', () => {
    const layout = voteLayout(375);
    expect(layout.card).toBe(343);
    expect(layout.frame).toBe(317);
    expect(layout.frameLeft).toBe(29);
    expect(375 - layout.frameLeft - layout.frame).toBe(29);
    expect(layout.row).toBe(316);
    expect(layout.pill).toBe(152);
    expect(VOTE_PILLS.rowHeight).toBe(52);
    expect(VOTE_PILLS.rowGap).toBe(12);
    expect(layout.photoCenter).toBe(187.5);
    expect(Math.abs(layout.rowCenter - layout.photoCenter)).toBeLessThanOrEqual(0.5);
    expect(layout.likeCenter).toBeGreaterThan(layout.unlikeCenter);
  });

  test('390: card 358, cube 332, row 331, pills 159.5x52', () => {
    const layout = voteLayout(390);
    expect(layout.card).toBe(358);
    expect(layout.frame).toBe(332);
    expect(layout.frameLeft).toBe(29);
    expect(390 - layout.frameLeft - layout.frame).toBe(29);
    expect(layout.row).toBe(331);
    expect(layout.pill).toBe(159.5);
    expect(layout.photoCenter).toBe(195);
    expect(Math.abs(layout.rowCenter - layout.photoCenter)).toBeLessThanOrEqual(0.5);
  });

  test('formulas: card = screen - 32, cube = screen - 58, row = screen - 59', () => {
    for (const width of WIDTHS) {
      const layout = voteLayout(width);
      expect(layout.card).toBe(width - 32);
      expect(layout.frame).toBe(width - 58);
      expect(layout.row).toBe(width - 59);
      expect(layout.pill).toBe((width - 59 - 12) / 2);
    }
  });

  test('the row style reproduces the row width and keeps the cube 1:1', () => {
    const cardContent = 375 - 32 - 2;
    const rowWidth = cardContent - voteRowStyle.marginLeft - voteRowStyle.marginRight;
    expect(rowWidth).toBe(316);
    expect(cardContent - photoFrameStyle.marginLeft - photoFrameStyle.marginRight).toBe(317);
    expect(photoFrameStyle.aspectRatio).toBe(1);
    expect(photoFrameStyle.overflow).toBe('visible');
    expect(photoFrameStyle.borderWidth).toBe(1.5);
    expect(photoFrameStyle.boxShadow).toContain('0 7px 0 #2A3C5C');
  });

  test('the row center matches the photo center within 0.5 at every checked width', () => {
    for (const width of WIDTHS) {
      const layout = voteLayout(width);
      expect(Math.abs(layout.rowCenter - layout.photoCenter)).toBeLessThanOrEqual(0.5);
      expect(layout.likeCenter).toBeGreaterThan(layout.unlikeCenter);
      expect(layout.pill).toBeGreaterThanOrEqual(VOTE_PILLS.touchMin);
      expect(layout.frame).toBe(voteFrameWidth(width));
      expect(VOTE_PILLS.rowHeight).toBeGreaterThanOrEqual(VOTE_PILLS.touchMin);
    }
  });

  test('the row is physical left-to-right with a fixed gap', () => {
    expect(voteRowStyle.direction).toBe('ltr');
    expect(voteRowStyle.flexDirection).toBe('row');
    expect(voteRowStyle.gap).toBe(12);
    expect(voteRowStyle.marginLeft).toBe(voteRowStyle.marginRight);
    expect(photoFrameStyle.touchAction).toBe('pan-y');
    expect(VOTE_PILLS.icon).toBe(38);
    expect(VOTE_PILLS.iconCircle).toBe(44);
    expect(VOTE_PILLS.iconGap).toBe(8);
  });

  test('icon sits left of the label in English and right of it in Hebrew', () => {
    expect(votePillPieces('en', true)).toEqual(['icon', 'label', 'extra']);
    expect(votePillPieces('he', true)).toEqual(['extra', 'label', 'icon']);
  });
});
