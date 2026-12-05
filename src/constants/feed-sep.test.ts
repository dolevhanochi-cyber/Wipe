import { feedSep } from './feed-sep';

describe('home feed separation tokens', () => {
  test('matches the approved floating-card values', () => {
    expect(feedSep.card.radius).toBe(22);
    expect(feedSep.card.gap).toBe(16);
    expect(feedSep.card.marginX).toBe(10);
    expect(feedSep.card.paddingBottom).toBe(12);
    expect(feedSep.card.photoInset).toBe(8);
    expect(feedSep.card.photoRadius).toBe(16);
    expect(feedSep.card.rollSize).toBe(52);
    expect(feedSep.card.headerHeight).toBe(58);
    expect(feedSep.card.avatarSize).toBe(38);
    expect(feedSep.sectionHeader.markerWidth).toBe(4);
    expect(feedSep.sectionHeader.markerHeight).toBe(16);
    expect(feedSep.sectionHeader.titleSize).toBe(17);
  });
});