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

import { loadFeed, loadOwnPhotos } from '@/lib/feed';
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
    expect(isMissingSchemaError({ code: '42P01', message: 'relation "public.reactions" does not exist' })).toBe(true);
    expect(isMissingSchemaError({ code: 'PGRST205', message: "Could not find the table 'public.reactions' in the schema cache" })).toBe(true);
    expect(isMissingSchemaError({ code: 'PGRST202', message: 'Could not find the function public.give_wow in the schema cache' })).toBe(true);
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
    await expect(socialCall(missing, () => 'skip')).resolves.toBe('skip');
    expect(socialSchemaMissing()).toBe(true);
    await expect(socialCall(ok, () => 'skip')).resolves.toBe('skip');
    expect(ok).toHaveBeenCalledTimes(1);
    resetSocialSchemaForTests();
    const other = jest.fn(async () => { throw new Error('reaction_own_photo'); });
    await expect(socialCall(other, () => 'skip')).rejects.toThrow('reaction_own_photo');
  });
});

// QA L-1: PostgREST answers 503 PGRST002 ("...schema cache. Retrying.") for a few seconds while it
// reloads after a migration. That is not a missing schema and must not hide wow and reactions.
const reloading = {
  code: 'PGRST002',
  message: 'Could not query the database for the schema cache. Retrying.',
  details: null,
  hint: null,
};
const denied = { code: '42501', message: 'permission denied for table photos' };
const wowMissing = { code: '42703', message: 'column photos.wow_count does not exist' };

describe('a PostgREST reload is not a missing schema (L-1)', () => {
  test('PGRST002, a 503 and message text alone are not "missing"', () => {
    expect(isMissingSchemaError(reloading)).toBe(false);
    expect(isMissingSchemaError({ ...reloading, status: 503 })).toBe(false);
    expect(isMissingSchemaError({ status: 503, message: 'Service Unavailable' })).toBe(false);
    // No text matching at all: the wording of a real missing-column error without its code is not enough.
    expect(isMissingSchemaError({ message: 'column photos.wow_count does not exist' })).toBe(false);
    expect(isMissingSchemaError({ message: "Could not find the table 'public.reactions' in the schema cache" })).toBe(false);
    // Even a missing-column code is not trusted when the server says it is busy.
    expect(isMissingSchemaError({ code: '42703', status: 503 })).toBe(false);
  });

  test('loadFeed: PGRST002 is thrown as it is, not retried, and wow/reactions stay on', async () => {
    mockScript = [{ data: null, error: reloading }];
    await expect(loadFeed('me')).rejects.toEqual(reloading);
    expect(photoCalls()).toHaveLength(1);
    expect(photoCalls()[0]).toContain('wow_count');
    expect(socialSchemaMissing()).toBe(false);
    mockCalls.length = 0;
    mockScript = [{ data: [row], error: null }];
    await loadFeed('me');
    expect(photoCalls()[0]).toContain('wow_count');
    expect(photoCalls()[0]).toContain('reaction_counts');
  });

  test('socialCall: PGRST002 is passed on and does not mark the session', async () => {
    const reload = jest.fn(async () => { throw reloading; });
    await expect(socialCall(reload, () => 'skip')).rejects.toBe(reloading);
    expect(socialSchemaMissing()).toBe(false);
  });
});

describe('loadOwnPhotos fallback (M-8 path used by the profile)', () => {
  test('a missing wow column: one retry without wow and reactions, rows returned, the session remembers', async () => {
    mockScript = [
      { data: null, error: wowMissing },
      { data: [row], error: null },
      { data: [{ photo_id: 'p1', downs_count: 1, grace_until: null }], error: null },
    ];
    const own = await loadOwnPhotos('o1');
    const calls = mockCalls.filter((c) => c.table === 'photos');
    expect(calls).toHaveLength(2);
    expect(calls[0].fields).toContain('wow_count');
    expect(calls[0].fields).toContain('reaction_counts');
    expect(calls[1].fields).not.toContain('wow_count');
    expect(calls[1].fields).not.toContain('reaction_counts');
    expect(calls[1].filters).toEqual(['eq:owner_id', 'is:deleted_at']);
    expect(own.map((p) => p.id)).toEqual(['p1']);
    expect(own[0].downs_count).toBe(1);
    expect(socialSchemaMissing()).toBe(true);
    // The next load asks without them from the start.
    mockCalls.length = 0;
    mockScript = [{ data: [], error: null }];
    await loadOwnPhotos('o1');
    expect(photoCalls()).toHaveLength(1);
    expect(photoCalls()[0]).not.toContain('wow_count');
  });

  test('it retries only once: a second failure is thrown', async () => {
    mockScript = [
      { data: null, error: wowMissing },
      { data: null, error: { code: '42P01', message: 'relation "public.photos" does not exist' } },
    ];
    await expect(loadOwnPhotos('o1')).rejects.toMatchObject({ code: '42P01' });
    expect(photoCalls()).toHaveLength(2);
  });

  test('other errors and a PostgREST reload are thrown, not retried, and do not hide wow/reactions', async () => {
    for (const error of [denied, reloading]) {
      mockCalls.length = 0;
      resetSocialSchemaForTests();
      mockScript = [{ data: null, error }];
      await expect(loadOwnPhotos('o1')).rejects.toEqual(error);
      expect(photoCalls()).toHaveLength(1);
      expect(socialSchemaMissing()).toBe(false);
    }
  });

  test('with the social flags off there is nothing to fall back from', async () => {
    Object.assign(PRODUCT_CONFIG, { wowEnabled: false, reactionsEnabled: false });
    mockScript = [{ data: null, error: wowMissing }];
    await expect(loadOwnPhotos('o1')).rejects.toEqual(wowMissing);
    expect(photoCalls()).toHaveLength(1);
    expect(photoCalls()[0]).not.toContain('wow_count');
  });
});
