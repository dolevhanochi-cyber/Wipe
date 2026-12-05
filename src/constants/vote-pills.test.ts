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
  test('a 390-wide screen frames the photo at 352 and the pills at 170', () => {
    const layout = voteLayout(390);
    expect(layout.frame).toBe(352);
    expect(layout.pill).toBe(170);
    expect(layout.frameLeft).toBe(19);
    expect(layout.photoCenter).toBe(195);
    expect(layout.rowCenter).toBe(195);
    expect(layout.likeCenter).toBeGreaterThan(layout.unlikeCenter);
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
