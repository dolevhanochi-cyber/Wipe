// @ts-nocheck
/* eslint-disable import/first */
// מגן M-8: a launch build live before the v7.3 migrations must not break the feed.
const mockCalls = [];
let mockScript = [];
function mockBuilder(table) {
  const call = { table, fields: null, filters: [] };
  mockCalls.push(call);
  const b = {
    select(fields) { call.fields = fields; return b; },
    is(c, v) { call.filters.push(`is:${c}`); return b; },
    eq(c, v) { call.filters.push(`eq:${c}`); return b; },
    in(c, v) { call.filters.push(`in:${c}`); return b; },
    order() { return b; },
    limit() { return b; },
    then(resolve, reject) {
      const next = mockScript.length ? mockScript.shift() : { data: [], error: null };
      return Promise.resolve(next).then(resolve, reject);
    },
  };
  return b;
}
jest.mock('@/lib/supabase', () => ({ getSupabase: () => ({ from: (table) => mockBuilder(table) }) }));

import { loadFeed } from '@/lib/feed';
import { feedPhotoFields } from '@/lib/photo-rules';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import {
  isMissingSchemaError,
  markSocialSchemaMissing,
  resetSocialSchemaForTests,
  socialCall,
  socialSchemaMissing,
} from '@/lib/social-schema';

const photoCalls = () => mockCalls.filter((c) => c.table === 'photos').map((c) => c.fields);
const row = { id: 'p1', owner_id: 'o1', storage_path: 'o1/a.jpg', caption: null, stage: 'new', likes_count: 2, stage_reached_at: null, expires_at: null, created_at: '2026-12-10T00:00:00Z' };

beforeEach(() => {
  mockCalls.length = 0;
  mockScript = [];
  resetSocialSchemaForTests();
  Object.assign(PRODUCT_CONFIG, { wowEnabled: true, reactionsEnabled: true, recycleBinEnabled: false });
});

describe('missing wow/reaction schema (M-8)', () => {
  test('recognises the missing column / table errors, not others', () => {
    expect(isMissingSchemaError({ code: '42703', message: 'column photos.wow_count does not exist' })).toBe(true);
    expect(isMissingSchemaError({ code: 'PGRST204', message: "Could not find the 'wow_count' column" })).toBe(true);
    expect(isMissingSchemaError({ code: 'PGRST200' })).toBe(true);
    expect(isMissingSchemaError({ code: '42P01', message: 'relation "public.reactions" does not exist' })).toBe(true);
    expect(isMissingSchemaError({ message: "Could not find the table 'public.reactions' in the schema cache" })).toBe(true);
    expect(isMissingSchemaError({ code: '42501', message: 'permission denied for table photos' })).toBe(false);
    expect(isMissingSchemaError({ message: 'network error' })).toBe(false);
    expect(isMissingSchemaError(null)).toBe(false);
  });

  test('a missing column makes loadFeed retry once without the wow and reaction columns, and the session remembers', async () => {
    mockScript = [
      { data: null, error: { code: '42703', message: 'column photos.wow_count does not exist' } },
      { data: [row], error: null },
    ];
    const feed = await loadFeed('me');
    const fields = photoCalls();
    expect(fields).toHaveLength(2);
    expect(fields[0]).toContain('wow_count');
    expect(fields[0]).toContain('reaction_counts');
    expect(fields[1]).not.toContain('wow_count');
    expect(fields[1]).not.toContain('reaction_counts');
    expect(feed.map((p) => p.id)).toEqual(['p1']);
    expect(socialSchemaMissing()).toBe(true);
    // Later loads ask without them from the start.
    mockCalls.length = 0;
    mockScript = [{ data: [row], error: null }];
    await loadFeed('me');
    expect(photoCalls()).toHaveLength(1);
    expect(photoCalls()[0]).not.toContain('wow_count');
    expect(feedPhotoFields()).not.toContain('reaction_counts');
  });

  test('a normal error is not masked and nothing is retried', async () => {
    mockScript = [{ data: null, error: { code: '42501', message: 'permission denied for table photos' } }];
    await expect(loadFeed('me')).rejects.toMatchObject({ code: '42501' });
    expect(photoCalls()).toHaveLength(1);
    expect(socialSchemaMissing()).toBe(false);
  });

  test('no second retry: a missing-schema error on the retry is thrown', async () => {
    mockScript = [
      { data: null, error: { code: '42703', message: 'column photos.wow_count does not exist' } },
      { data: null, error: { code: '42P01', message: 'relation "public.photos" does not exist' } },
    ];
    await expect(loadFeed('me')).rejects.toMatchObject({ code: '42P01' });
    expect(photoCalls()).toHaveLength(2);
  });

  test('the own reactions read is skipped once the schema is missing', async () => {
    mockScript = [{ data: [row], error: null }];
    markSocialSchemaMissing();
    await loadFeed('me');
    expect(mockCalls.some((c) => c.table === 'reactions')).toBe(false);
  });

  test('wow/reaction calls: skipped after marking, marked on a missing-schema failure, other errors pass on', async () => {
    const ok = jest.fn(async () => 'ok');
    await expect(socialCall(ok, () => 'skip')).resolves.toBe('ok');
    const missing = jest.fn(async () => { throw { code: 'PGRST202', message: 'Could not find the function in the schema cache' }; });
    // PGRST202 is not in the list, but the text names the schema cache.
    await expect(socialCall(missing, () => 'skip')).resolves.toBe('skip');
    expect(socialSchemaMissing()).toBe(true);
    await expect(socialCall(ok, () => 'skip')).resolves.toBe('skip');
    expect(ok).toHaveBeenCalledTimes(1);
    resetSocialSchemaForTests();
    const other = jest.fn(async () => { throw new Error('reaction_own_photo'); });
    await expect(socialCall(other, () => 'skip')).rejects.toThrow('reaction_own_photo');
  });
});
