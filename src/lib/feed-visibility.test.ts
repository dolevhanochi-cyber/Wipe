import {
  feedCardAcceptsVote,
  feedPrivateIds,
  requirePrivateCounts,
  withFeedVisibility,
} from './feed-visibility';

describe('feed visibility with the owner’s own photos included', () => {
  const rows = [
    { id: 'mine', owner_id: 'me', likes_count: 4 },
    { id: 'theirs', owner_id: 'other', likes_count: 9 },
  ];

  test('asks photo_private only for the viewer’s own rows', () => {
    expect(feedPrivateIds(rows, 'me')).toEqual(['mine']);
    expect(feedPrivateIds(rows, 'someone-else')).toEqual([]);
  });

  test('keeps downs and grace on the owner card and hides them from everyone else', () => {
    const hidden = { downs_count: 3, grace_until: '2026-12-05T00:00:00Z' };
    expect(withFeedVisibility('me', rows[0], hidden)).toEqual({
      likes_count: 4,
      downs_count: 3,
      grace_until: '2026-12-05T00:00:00Z',
      thresholds: null,
    });
    expect(withFeedVisibility('me', rows[1], hidden)).toEqual({
      likes_count: 9,
      downs_count: null,
      grace_until: null,
      thresholds: null,
    });
    expect(withFeedVisibility('me', rows[0], undefined)).toEqual({
      likes_count: 4,
      downs_count: 0,
      grace_until: null,
      thresholds: null,
    });
  });

  test('the owner cannot swipe or vote his own card', () => {
    expect(feedCardAcceptsVote('me', 'me')).toBe(false);
    expect(feedCardAcceptsVote(null, 'me')).toBe(false);
    expect(feedCardAcceptsVote('me', 'other')).toBe(true);
  });

  test('a photo_private error is raised instead of turning into zero downs', () => {
    expect(() => requirePrivateCounts({ message: 'permission denied' }, [])).toThrow(
      'לא הצלחנו לטעון את פרטי התמונה. נסו שוב.',
    );
    const counts = requirePrivateCounts(null, [
      { photo_id: 'mine', downs_count: 2, grace_until: null },
    ]);
    expect(counts.get('mine')).toEqual({ downs_count: 2, grace_until: null, thresholds: null });
  });
});
