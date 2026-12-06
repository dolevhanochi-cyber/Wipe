import {
  STAGE_RULES,
  deletionDeadline,
  formatRemaining,
  feedCardHeight,
  likesUntilGoal,
  missingToNextLabel,
  mixFeed,
  progressToNext,
  resizeToMaxEdge,
  photoDetailVisibility,
  PUBLIC_PHOTO_FIELDS,
  stageBadge,
  wipeDownShouldStartGrace,
} from './photo-rules';

describe('photo rules', () => {
  test('shrinks the long edge to 1600 and leaves smaller photos alone', () => {
    expect(resizeToMaxEdge(3200, 1600)).toEqual({ width: 1600, height: 800 });
    expect(resizeToMaxEdge(800, 1200)).toEqual({ width: 800, height: 1200 });
    expect(resizeToMaxEdge(0, 100)).toBeNull();
  });

  test('badges and the count until the next goal', () => {
    expect(stageBadge('new')).toBe('חדשה');
    expect(stageBadge('silver')).toBe('כסף');
    expect(stageBadge('gold')).toBe('זהב');
    expect(stageBadge('star')).toBe('כוכב');
    expect(photoDetailVisibility('owner', 'owner')).toEqual({
      showLikes: true,
      showDowns: true,
      showProgress: true,
      showMissing: true,
      showDanger: true,
    });
    expect(photoDetailVisibility('viewer', 'owner').showLikes).toBe(true);
    expect(photoDetailVisibility('viewer', 'owner').showDowns).toBe(false);
    expect(photoDetailVisibility('viewer', 'owner').showProgress).toBe(false);
    expect(photoDetailVisibility('viewer', 'owner').showDanger).toBe(false);
    expect(photoDetailVisibility(null, 'owner').showMissing).toBe(false);
    expect(PUBLIC_PHOTO_FIELDS).toContain('likes_count');
    expect(PUBLIC_PHOTO_FIELDS).not.toContain('downs_count');
    expect(PUBLIC_PHOTO_FIELDS).not.toContain('grace_until');
    expect(likesUntilGoal('new', 63)).toBe(-37);
    expect(likesUntilGoal('silver', 300)).toBe(0);
    expect(likesUntilGoal('star', 1000)).toBeNull();
    expect(missingToNextLabel('new', 1)).toBe('חסרים \u206699\u2069 לכסף');
    expect(missingToNextLabel('silver', 150)).toBe('חסרים \u2066150\u2069 לזהב');
    expect(missingToNextLabel('gold', 600)).toBe('חסרים \u2066400\u2069 לכוכב');
    expect(missingToNextLabel('new', 100)).toBeNull();
    expect(missingToNextLabel('star', 1000)).toBeNull();
    expect(feedCardHeight(844, 0, 0)).toBe(688);
  });

  test('progress bar targets the next goal and never reports a negative remainder', () => {
    expect(progressToNext('new', 40)).toEqual({ likes: 40, target: 100, ratio: 0.4 });
    expect(progressToNext('silver', 0)).toEqual({ likes: 0, target: 300, ratio: 0 });
    expect(progressToNext('gold', 250)).toEqual({ likes: 250, target: 1000, ratio: 0.25 });
    expect(progressToNext('new', -10)).toEqual({ likes: 0, target: 100, ratio: 0 });
    expect(progressToNext('silver', 900).ratio).toBe(1);
    expect(progressToNext('star', 1000)).toEqual({ likes: 1000, target: null, ratio: 1 });
  });

  test('wipe down opens a grace window only for new and silver', () => {
    expect(wipeDownShouldStartGrace('new', 10, STAGE_RULES.graceMinDowns)).toBe(true);
    expect(wipeDownShouldStartGrace('silver', 40, 19)).toBe(false);
    expect(wipeDownShouldStartGrace('gold', 10, 40)).toBe(false);
    expect(wipeDownShouldStartGrace('star', 10, 40)).toBe(false);
    expect(STAGE_RULES.graceHours).toBe(2);
    expect(STAGE_RULES.newWindowHours).toBe(24);
    expect(STAGE_RULES.silverWindowHours).toBe(24);
    expect(STAGE_RULES.starLikeGoal).toBe(1000);
  });

  test('countdown uses grace when the photo is in danger, and gold has none', () => {
    expect(
      deletionDeadline({ stage: 'new', expires_at: '2026-01-02T00:00:00Z', grace_until: null }),
    ).toEqual({ at: '2026-01-02T00:00:00Z', danger: false });
    expect(
      deletionDeadline({
        stage: 'silver',
        expires_at: '2026-01-02T00:00:00Z',
        grace_until: '2026-01-01T02:00:00Z',
      }),
    ).toEqual({ at: '2026-01-01T02:00:00Z', danger: true });
    expect(
      deletionDeadline({ stage: 'gold', expires_at: null, grace_until: '2026-01-01T02:00:00Z' }),
    ).toBeNull();
    const now = Date.parse('2026-01-01T00:00:00Z');
    expect(formatRemaining('2026-01-01T00:30:00Z', now)).toBe('נשארו 30 דקות');
    expect(formatRemaining('2026-01-01T00:00:00Z', now)).toBe('הזמן נגמר');
  });

  test('keeps the newest half in order and shuffles only the rest', () => {
    const photos = [
      { id: 'old', created_at: '2026-01-01T00:00:00Z' },
      { id: 'mid', created_at: '2026-01-02T00:00:00Z' },
      { id: 'new', created_at: '2026-01-04T00:00:00Z' },
      { id: 'newer', created_at: '2026-01-03T00:00:00Z' },
      { id: 'new', created_at: '2026-01-04T00:00:00Z' },
    ];
    const mixed = mixFeed(photos, 4, () => 0);
    expect(mixed.map((photo) => photo.id).slice(0, 2)).toEqual(['new', 'newer']);
    expect(new Set(mixed.map((photo) => photo.id)).size).toBe(4);
  });
});
