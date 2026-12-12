// @ts-nocheck
import { readFileSync } from 'fs';
import { join } from 'path';

import { t } from '@/i18n';
import { agedLabel, feedShowsCard } from '@/lib/feed-visibility';

const NOW = Date.parse('2026-12-11T12:00:00Z');
const base = { owner_id: 'other', stage: 'new' as const, grace_until: null };

describe('F10: expired photos and ages', () => {
  test('others do not see a card whose time ran out; owner, gold/star and demo still show', () => {
    expect(feedShowsCard({ ...base, expires_at: '2026-12-11T13:00:00Z' }, 'me', NOW, true)).toBe(true);
    expect(feedShowsCard({ ...base, expires_at: '2026-12-11T11:00:00Z' }, 'me', NOW, true)).toBe(false);
    expect(feedShowsCard({ ...base, stage: 'silver', expires_at: '2026-12-11T11:00:00Z' }, 'me', NOW, true)).toBe(false);
    expect(feedShowsCard({ ...base, owner_id: 'me', expires_at: '2026-12-11T11:00:00Z' }, 'me', NOW, true)).toBe(true);
    expect(feedShowsCard({ ...base, stage: 'gold', expires_at: '2026-12-11T11:00:00Z' }, 'me', NOW, true)).toBe(true);
    expect(feedShowsCard({ ...base, stage: 'star', expires_at: null }, 'me', NOW, true)).toBe(true);
    expect(feedShowsCard({ ...base, demo: true, expires_at: '2026-12-11T11:00:00Z' }, 'me', NOW, true)).toBe(true);
    // Grace is owner-only data; others go by expires_at.
    expect(feedShowsCard({ ...base, expires_at: '2026-12-11T11:00:00Z', grace_until: '2026-12-12T00:00:00Z' }, 'me', NOW, true)).toBe(false);
  });

  test('days from 48 hours on', () => {
    expect(agedLabel(5)).toBe(t('home.when_hours', { n: 5 }));
    expect(agedLabel(47)).toBe(t('home.when_hours', { n: 47 }));
    expect(agedLabel(167)).toBe(t('notif.when_days', { n: 6 }));
    expect(agedLabel(168)).toBe(t('notif.when_days', { n: 7 }));
  });

  test('the clock is on its own line under the name; the menu has a cancel row (F09)', () => {
    const card = readFileSync(join(__dirname, '..', 'components/feed/PhotoCard.tsx'), 'utf8');
    expect(card).toContain('card-timer-${photo.id}');
    expect(card).toContain('card-menu-cancel-${photo.id}');
    expect(card).toContain("t('common.cancel')");
    const feed = readFileSync(join(__dirname, '..', 'app/(app)/(tabs)/index.tsx'), 'utf8');
    expect(feed).toContain('feedShowsCard(photo, userId, nowMs)');
  });
});
