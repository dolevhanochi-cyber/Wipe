import { feedSep } from './feed-sep';

describe('home feed separation tokens', () => {
  test('matches the approved floating-card values', () => {
    expect(feedSep.card.radius).toBe(22);
    expect(feedSep.card.gap).toBe(16);
    expect(feedSep.card.marginX).toBe(16);
    expect(feedSep.card.paddingBottom).toBe(12);
    expect(feedSep.card.photoInset).toBe(12);
    expect(feedSep.card.photoRadius).toBe(16);
    expect(feedSep.card.rollSize).toBe(52);
    expect(feedSep.card.headerHeight).toBe(58);
    expect(feedSep.card.avatarSize).toBe(38);
    expect(feedSep.sectionHeader.markerWidth).toBe(4);
    expect(feedSep.sectionHeader.markerHeight).toBe(16);
    expect(feedSep.sectionHeader.titleSize).toBe(17);
    expect(feedSep.grouped.radius).toBe(20);
    expect(feedSep.grouped.marginX).toBe(10);
    expect(feedSep.settingsRow.height).toBe(48);
    expect(feedSep.notificationRow.minHeight).toBe(64);
    expect(feedSep.sectionHeaderCompact.paddingTop).toBe(6);
  });
});