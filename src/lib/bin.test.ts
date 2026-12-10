// @ts-nocheck
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

jest.mock('@/lib/supabase', () => {
  const state = { photos: [], votes: [], hidden: [], calls: [] };
  const chain = (table) => {
    const q = { table, filters: [] };
    const api = {
      select: () => api,
      is: (col, val) => (q.filters.push(['is', col, val]), api),
      not: (col, op, val) => (q.filters.push(['not', col, op, val]), api),
      neq: (col, val) => (q.filters.push(['neq', col, val]), api),
      eq: (col, val) => (q.filters.push(['eq', col, val]), api),
      order: () => api,
      limit: () => api,
      in: () => api,
      then: (resolve) => {
        state.calls.push(q);
        const rows =
          table === 'photos' ? state.photos : table === 'votes' ? state.votes : table === 'photo_private' ? state.hidden : [{ id: 'o1', username: 'dana', avatar_url: null }];
        resolve({ data: rows, error: null });
      },
    };
    return api;
  };
  return { state, getSupabase: () => ({ from: chain }) };
});

import { PRODUCT_CONFIG } from '@/lib/product-config';
import { feedPhotoFields, PUBLIC_PHOTO_FIELDS } from '@/lib/photo-rules';
import { binDeck, binProgress, hoursInBin, loadBinFeed, loadOwnBin } from '@/lib/bin';

const mocked = jest.requireMock('@/lib/supabase');
const root = join(__dirname, '../..');

const base = {
  storage_path: 'o1/x.jpg',
  caption: null,
  stage: 'new',
  likes_count: 5,
  downs_count: null,
  stage_reached_at: '2026-12-10T00:00:00Z',
  expires_at: null,
  grace_until: null,
  created_at: '2026-12-10T00:00:00Z',
  username: 'dana',
  avatar_url: null,
  my_vote: null,
  owner_id: 'o1',
};
const inBin = (id, endsIso, extra = {}) => ({
  ...base,
  id,
  bin_entered_at: '2026-12-10T08:00:00Z',
  bin_ends_at: endsIso,
  ...extra,
});

describe('recycle bin (decision 23)', () => {
  afterEach(() => Object.assign(PRODUCT_CONFIG, { recycleBinEnabled: false, wowEnabled: true, reactionsEnabled: true }));

  test('the database keeps the bin rules: no new down, frozen downs, owner-only numbers', () => {
    const output = execFileSync(process.execPath, ['supabase/tests/recycle-bin.mjs'], {
      cwd: root,
      encoding: 'utf8',
      timeout: 120000,
    });
    expect(output).toContain('RECYCLE BIN OK');
    expect(output).not.toMatch(/^FAIL /m);
  }, 120000);

  test('the migration has a rollback and the client flag waits for it', () => {
    const down = readFileSync(join(root, 'supabase/rollback/20261211140000_recycle_bin.down.sql'), 'utf8');
    expect(down).toContain('bin_photos_remain');
    expect(PRODUCT_CONFIG.recycleBinEnabled).toBe(false);
    expect(PRODUCT_CONFIG.binHours).toBe(48);
    expect(PRODUCT_CONFIG.binOn24hMiss).toBe(false);
    // v7.4 launch flags turn wow and reactions on; the bin flag itself stays off.
    Object.assign(PRODUCT_CONFIG, { wowEnabled: false, reactionsEnabled: false });
    expect(feedPhotoFields()).toEqual([...PUBLIC_PHOTO_FIELDS]);
    Object.assign(PRODUCT_CONFIG, { recycleBinEnabled: true });
    expect(feedPhotoFields()).toEqual(expect.arrayContaining(['bin_entered_at', 'bin_ends_at']));
    expect(feedPhotoFields()).not.toContain('likes_at_bin_entry');
    expect(feedPhotoFields()).not.toContain('bin_return_goal');
  });

  test('the deck is least time left first, without own, liked or skipped photos', () => {
    const photos = [
      inBin('late', '2026-12-12T00:00:00Z'),
      inBin('soon', '2026-12-11T00:00:00Z'),
      inBin('mine', '2026-12-10T20:00:00Z', { owner_id: 'me' }),
      inBin('liked', '2026-12-10T21:00:00Z', { my_vote: 'like' }),
      inBin('downed', '2026-12-11T12:00:00Z', { my_vote: 'down' }),
      inBin('skipped', '2026-12-10T22:00:00Z'),
      { ...base, id: 'home', bin_entered_at: null, bin_ends_at: null },
    ];
    expect(binDeck(photos, 'me', new Set(['skipped'])).map((p) => p.id)).toEqual(['soon', 'downed', 'late']);
  });

  test('owner progress: new likes in the bin plus capped wows, against R', () => {
    // 6/8 in the screen: R 8, 6 new likes.
    expect(binProgress({ likes: 18, likesAtEntry: 12, binWows: 0, goal: 8 })).toMatchObject({ likesInBin: 6, goal: 8, missing: 2, ratio: 0.75 });
    // likes before the bin do not count
    expect(binProgress({ likes: 12, likesAtEntry: 12, binWows: 0, goal: 8 }).likesInBin).toBe(0);
    // each bin wow is one like, capped at floor(0.5 * R)
    expect(binProgress({ likes: 12, likesAtEntry: 12, binWows: 2, goal: 8 }).likesInBin).toBe(2);
    expect(binProgress({ likes: 12, likesAtEntry: 12, binWows: 9, goal: 8 }).likesInBin).toBe(4);
    expect(binProgress({ likes: 12, likesAtEntry: 12, binWows: 9, goal: 3 }).likesInBin).toBe(1);
    // never past R
    expect(binProgress({ likes: 40, likesAtEntry: 12, binWows: 0, goal: 8 })).toMatchObject({ likesInBin: 8, missing: 0 });
  });

  test('hours in the bin', () => {
    expect(hoursInBin('2026-12-10T08:00:00Z', Date.parse('2026-12-10T22:30:00Z'))).toBe(14);
    expect(hoursInBin('2026-12-10T08:00:00Z', Date.parse('2026-12-10T08:10:00Z'))).toBe(1);
  });

  test('with the flag off nothing is read', async () => {
    mocked.state.calls.length = 0;
    expect(await loadBinFeed('me')).toEqual([]);
    expect(await loadOwnBin('me')).toEqual([]);
    expect(mocked.state.calls).toHaveLength(0);
  });

  test('the bin feed asks only for public columns and hides no-one else\'s numbers', async () => {
    Object.assign(PRODUCT_CONFIG, { recycleBinEnabled: true });
    mocked.state.calls.length = 0;
    mocked.state.photos = [inBin('b1', '2026-12-11T00:00:00Z')];
    mocked.state.votes = [];
    const deck = await loadBinFeed('me');
    expect(deck).toHaveLength(1);
    expect(deck[0].downs_count).toBeNull();
    expect(mocked.state.calls.some((c) => c.table === 'photo_private')).toBe(false);
    const photosCall = mocked.state.calls.find((c) => c.table === 'photos');
    expect(photosCall.filters).toEqual(expect.arrayContaining([['neq', 'owner_id', 'me']]));
  });

  test('the owner view reads photo_private and builds the screen numbers', async () => {
    Object.assign(PRODUCT_CONFIG, { recycleBinEnabled: true });
    mocked.state.photos = [inBin('b1', '2026-12-11T00:00:00Z', { owner_id: 'me', likes_count: 18 })];
    mocked.state.hidden = [{ photo_id: 'b1', downs_count: 11, likes_at_bin_entry: 12, bin_return_goal: 8, bin_wows: 0 }];
    const own = await loadOwnBin('me');
    expect(own[0].frozenDowns).toBe(11);
    expect(own[0].progress).toMatchObject({ likesInBin: 6, goal: 8, missing: 2 });
  });
});
