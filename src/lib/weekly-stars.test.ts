// @ts-nocheck
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PRODUCT_CONFIG } from '@/lib/product-config';
import {
  compactLikes,
  daysUntilReset,
  fullLikes,
  loadStarWeeks,
  loadWeeklyStars,
  starSections,
  toMyRank,
  toStarCreators,
  toStarPhotos,
} from '@/lib/weekly-stars';

const root = join(__dirname, '../..');
const read = (p) => readFileSync(join(root, p), 'utf8');

describe('weekly stars (feature 5)', () => {
  test('the database checks pass in PGlite', () => {
    const output = execFileSync(process.execPath, ['supabase/tests/weekly-stars.mjs'], {
      cwd: root,
      encoding: 'utf8',
      timeout: 120000,
    });
    expect(output).toContain('WEEKLY STARS OK');
    expect(output).not.toMatch(/^FAIL /m);
  }, 120000);

  test('the migration ranks likes only and has a rollback', () => {
    const sql = read('supabase/migrations/20261212150000_weekly_stars.sql').replace(/--.*$/gm, '');
    expect(sql).toMatch(/vote\.value = 'like'/);
    expect(sql).not.toMatch(/downs_count|value = 'down'|photo_private/);
    expect(sql).not.toMatch(/\bdelete\s+from\b/i);
    expect(sql).toContain("'Asia/Jerusalem'");
    // v7.8a: applying it schedules nothing; private.schedule_db_jobs() (20261218110000) does.
    expect(sql).not.toMatch(/cron\.schedule|create extension/i);
    expect(read('supabase/migrations/20261218110000_db_jobs_schedule_explicit.sql')).toContain("cron.schedule('wipe-weekly-stars', '7 * * * *'");
    expect(existsSync(join(root, 'supabase/rollback/20261212150000_weekly_stars.down.sql'))).toBe(true);
  });

  test('off by default: the empty week, no crown, no server call', async () => {
    expect(PRODUCT_CONFIG.weeklyStarsEnabled).toBe(false);
    await expect(loadWeeklyStars()).resolves.toEqual({ photos: [], creators: [], me: null });
    await expect(loadStarWeeks('u1')).resolves.toBe(0);
  });

  test('rows are read defensively and kept in rank order', () => {
    const photos = toStarPhotos([
      { photo_id: 'p2', rank: 2, likes_week: 5, owner_id: 'b', username: 'b', storage_path: 'b/2.jpg' },
      { photo_id: 'p1', rank: 1, likes_week: '9', owner_id: 'a', username: 'a', display_name: 'A', storage_path: 'a/1.jpg', downs_count: 3 },
      { photo_id: null, rank: 3 },
    ]);
    expect(photos.map((p) => p.photoId)).toEqual(['p1', 'p2']);
    expect(photos[0].likes).toBe(9);
    expect(Object.keys(photos[0])).not.toContain('downs_count');
    expect(toStarPhotos(null)).toEqual([]);
    const creators = toStarCreators([{ owner_id: 'a', rank: 1, likes_week: 12, username: 'a' }, { rank: 2 }]);
    expect(creators).toHaveLength(1);
    const sections = starSections({ photos, creators, me: null }, 3);
    expect(sections.hero?.photoId).toBe('p1');
    expect(sections.topPhotos.map((p) => p.photoId)).toEqual(['p2']);
    expect(sections.topCreators).toHaveLength(1);
    expect(starSections({ photos: [], creators: [], me: null }).hero).toBeNull();
  });

  test('my rank: no rank stays null, counts never negative', () => {
    const me = toMyRank([{ resets_at: '2026-12-14T22:00:00Z', top_n: 30, photo_rank: null, photo_likes: 0, photo_to_top: -2, creator_rank: 4, creator_likes: 7 }]);
    expect(me.photoRank).toBeNull();
    expect(me.photoToTop).toBe(0);
    expect(me.creatorRank).toBe(4);
    expect(toMyRank([])).toBeNull();
  });

  test('days until the reset: the server time wins, Tuesday otherwise', () => {
    const thu = new Date('2026-12-10T15:00:00+02:00');
    expect(daysUntilReset(thu, '2026-12-14T22:00:00Z')).toBe(5);
    expect(daysUntilReset(new Date('2026-12-14T21:30:00Z'), '2026-12-14T22:00:00Z')).toBe(1);
    expect(daysUntilReset(thu, null, 2)).toBe((2 - thu.getDay() + 7) % 7 || 7);
    expect(daysUntilReset(thu, 'not a date', 2)).toBe((2 - thu.getDay() + 7) % 7 || 7);
  });

  test('like counts: compact on cards, full on the hero', () => {
    expect(compactLikes(263)).toBe('263');
    expect(compactLikes(4800)).toBe('4.8K');
    expect(compactLikes(3049)).toBe('3K');
    expect(compactLikes(12500)).toBe('13K');
    expect(fullLikes(2418)).toBe('2,418');
    expect(fullLikes(1234567)).toBe('1,234,567');
  });
});
