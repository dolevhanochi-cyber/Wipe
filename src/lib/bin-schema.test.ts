// @ts-nocheck
/* eslint-disable import/first */
// מגן L-21: the recycle-bin client may go live before the bin migration. Same behavior as M-8.
const mockCalls = [];
let mockScript = [];
function mockBuilder(table) {
  const call = { table, fields: null, filters: [] };
  mockCalls.push(call);
  const b = {
    select(fields) { call.fields = fields; return b; },
    is(c) { call.filters.push(`is:${c}`); return b; },
    not(c) { call.filters.push(`not:${c}`); return b; },
    neq(c) { call.filters.push(`neq:${c}`); return b; },
    eq(c) { call.filters.push(`eq:${c}`); return b; },
    in(c) { call.filters.push(`in:${c}`); return b; },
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

import { binSchemaMissing, binUiEnabled, hideBinOnMissingSchema, resetBinSchemaForTests } from '@/lib/bin-schema';
import { loadBinFeed, loadOwnBin } from '@/lib/bin';
import { loadFeed } from '@/lib/feed';
import { feedPhotoFields } from '@/lib/photo-rules';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { isBinColumnError, resetSocialSchemaForTests, socialSchemaMissing } from '@/lib/social-schema';

const photoCalls = () => mockCalls.filter((c) => c.table === 'photos');
const binMissing = { code: '42703', message: 'column photos.bin_entered_at does not exist' };
const binPrivateMissing = { code: '42703', message: 'column photo_private.likes_at_bin_entry does not exist' };
const wowMissing = { code: '42703', message: 'column photos.wow_count does not exist' };
const reloading = { code: 'PGRST002', message: 'Could not query the database for the schema cache. Retrying.' };
const denied = { code: '42501', message: 'permission denied for table photos' };
const row = {
  id: 'p1', owner_id: 'o1', storage_path: 'o1/a.jpg', caption: null, stage: 'new', likes_count: 2,
  stage_reached_at: null, expires_at: null, created_at: '2026-12-10T00:00:00Z', bin_entered_at: '2026-12-10T01:00:00Z',
  bin_ends_at: '2026-12-12T01:00:00Z',
};

const saved = { ...PRODUCT_CONFIG };
beforeEach(() => {
  mockCalls.length = 0;
  mockScript = [];
  resetBinSchemaForTests();
  resetSocialSchemaForTests();
  Object.assign(PRODUCT_CONFIG, { wowEnabled: true, reactionsEnabled: true, recycleBinEnabled: true });
});
afterAll(() => Object.assign(PRODUCT_CONFIG, saved));

describe('missing recycle-bin schema (L-21)', () => {
  test('recognises a missing bin column, not other missing columns or other errors', () => {
    expect(isBinColumnError(binMissing)).toBe(true);
    expect(isBinColumnError(binPrivateMissing)).toBe(true);
    expect(isBinColumnError({ code: 'PGRST204', message: "Could not find the 'bin_ends_at' column of 'photos' in the schema cache" })).toBe(true);
    expect(isBinColumnError({ code: '42703', message: 'column photo_private.bin_wows does not exist' })).toBe(true);
    expect(isBinColumnError(wowMissing)).toBe(false);
    expect(isBinColumnError(denied)).toBe(false);
    expect(isBinColumnError({ message: 'bin_entered_at network error' })).toBe(false);
    expect(isBinColumnError(null)).toBe(false);
  });

  test('loadBinFeed: a missing bin column hides the bin for the session, with no second query', async () => {
    mockScript = [{ data: null, error: binMissing }];
    expect(await loadBinFeed('me')).toEqual([]);
    expect(photoCalls()).toHaveLength(1);
    expect(binSchemaMissing()).toBe(true);
    expect(binUiEnabled()).toBe(false);
    expect(socialSchemaMissing()).toBe(false); // not blamed on wow/reactions
    mockCalls.length = 0;
    expect(await loadBinFeed('me')).toEqual([]);
    expect(await loadOwnBin('me')).toEqual([]);
    expect(mockCalls).toHaveLength(0); // nothing is asked again
  });

  test('loadBinFeed: a missing wow column is retried once without it and the bin stays on', async () => {
    mockScript = [
      { data: null, error: wowMissing },
      { data: [row], error: null },
    ];
    const deck = await loadBinFeed('me');
    expect(photoCalls()).toHaveLength(2);
    expect(photoCalls()[0].fields).toContain('wow_count');
    expect(photoCalls()[1].fields).not.toContain('wow_count');
    expect(photoCalls()[1].fields).toContain('bin_entered_at');
    expect(deck.map((p) => p.id)).toEqual(['p1']);
    expect(socialSchemaMissing()).toBe(true);
    expect(binSchemaMissing()).toBe(false);
  });

  test('loadBinFeed: wow and bin both missing ends hidden after exactly one retry', async () => {
    mockScript = [
      { data: null, error: wowMissing },
      { data: null, error: binMissing },
    ];
    expect(await loadBinFeed('me')).toEqual([]);
    expect(photoCalls()).toHaveLength(2);
    expect(binSchemaMissing()).toBe(true);
    expect(socialSchemaMissing()).toBe(true);
  });

  test('loadBinFeed: another error is not masked, not retried, and does not hide the bin', async () => {
    mockScript = [{ data: null, error: denied }];
    await expect(loadBinFeed('me')).rejects.toEqual(denied);
    expect(photoCalls()).toHaveLength(1);
    expect(binSchemaMissing()).toBe(false);
    expect(binUiEnabled()).toBe(true);
  });

  test('loadOwnBin: missing public or private bin columns hide the bin; other errors throw', async () => {
    mockScript = [{ data: null, error: binMissing }];
    expect(await loadOwnBin('me')).toEqual([]);
    expect(photoCalls()).toHaveLength(1);
    expect(binSchemaMissing()).toBe(true);

    resetBinSchemaForTests();
    mockCalls.length = 0;
    // owners are read first (profiles), then photo_private: script the private read to fail
    mockScript = [
      { data: [row], error: null },
      { data: [{ id: 'o1', username: 'u', avatar_url: null }], error: null },
      { data: null, error: binPrivateMissing },
    ];
    expect(await loadOwnBin('me')).toEqual([]);
    expect(binSchemaMissing()).toBe(true);

    resetBinSchemaForTests();
    mockCalls.length = 0;
    mockScript = [
      { data: [row], error: null },
      { data: [{ id: 'o1', username: 'u', avatar_url: null }], error: null },
      { data: null, error: denied },
    ];
    await expect(loadOwnBin('me')).rejects.toThrow();
    expect(binSchemaMissing()).toBe(false);

    resetBinSchemaForTests();
    mockCalls.length = 0;
    mockScript = [{ data: null, error: denied }];
    await expect(loadOwnBin('me')).rejects.toEqual(denied);
    expect(photoCalls()).toHaveLength(1);
  });

  test('loadFeed: with the bin on and its columns missing, one retry without the bin columns and filter', async () => {
    mockScript = [
      { data: null, error: binMissing },
      { data: [], error: null },
    ];
    expect(await loadFeed('me')).toEqual([]);
    const calls = photoCalls();
    expect(calls).toHaveLength(2);
    expect(calls[0].fields).toContain('bin_entered_at');
    expect(calls[0].filters).toContain('is:bin_entered_at');
    expect(calls[1].fields).not.toContain('bin_entered_at');
    expect(calls[1].fields).not.toContain('bin_ends_at');
    expect(calls[1].filters).not.toContain('is:bin_entered_at');
    expect(binSchemaMissing()).toBe(true);
    expect(socialSchemaMissing()).toBe(false);
    expect(feedPhotoFields()).not.toContain('bin_entered_at');
  });

  test('loadFeed: it never retries more than once and other errors pass through', async () => {
    mockScript = [
      { data: null, error: binMissing },
      { data: null, error: binMissing },
    ];
    await expect(loadFeed('me')).rejects.toEqual(binMissing);
    expect(photoCalls()).toHaveLength(2);

    resetBinSchemaForTests();
    mockCalls.length = 0;
    mockScript = [{ data: null, error: denied }];
    await expect(loadFeed('me')).rejects.toEqual(denied);
    expect(photoCalls()).toHaveLength(1);
    expect(binSchemaMissing()).toBe(false);
  });

  test('the bin UI and queries all read the session-aware switch, not the raw build flag', () => {
    const { readFileSync } = require('node:fs');
    const { join } = require('node:path');
    const root = join(__dirname, '../..');
    for (const file of [
      'src/components/home/HomeHeader.tsx',
      'src/app/(app)/(tabs)/index.tsx',
      'src/lib/bin.ts',
      'src/lib/feed.ts',
      'src/lib/photo-rules.ts',
    ]) {
      expect(readFileSync(join(root, file), 'utf8')).not.toContain('PRODUCT_CONFIG.recycleBinEnabled');
    }
    expect(readFileSync(join(root, 'src/components/home/HomeHeader.tsx'), 'utf8')).toContain('useBinUiEnabled()');
    expect(readFileSync(join(root, 'src/app/(app)/(tabs)/index.tsx'), 'utf8')).toContain('useBinUiEnabled()');
  });

  test('L-1: a PostgREST reload (PGRST002) never hides the bin or wow/reactions, and is not retried', async () => {
    expect(isBinColumnError({ ...reloading, message: 'schema cache bin_entered_at' })).toBe(false);
    mockScript = [{ data: null, error: reloading }];
    await expect(loadBinFeed('me')).rejects.toEqual(reloading);
    mockScript = [{ data: null, error: reloading }];
    await expect(loadOwnBin('me')).rejects.toEqual(reloading);
    mockScript = [{ data: null, error: reloading }];
    await expect(loadFeed('me')).rejects.toEqual(reloading);
    expect(photoCalls()).toHaveLength(3);
    expect(binSchemaMissing()).toBe(false);
    expect(socialSchemaMissing()).toBe(false);
    expect(hideBinOnMissingSchema(reloading)).toBe(false);
  });

  test('with the bin flag off nothing changes: no bin columns, no bin queries, a bin error is just an error', async () => {
    Object.assign(PRODUCT_CONFIG, { recycleBinEnabled: false });
    expect(feedPhotoFields()).not.toContain('bin_entered_at');
    expect(await loadBinFeed('me')).toEqual([]);
    expect(await loadOwnBin('me')).toEqual([]);
    expect(mockCalls).toHaveLength(0);
    expect(hideBinOnMissingSchema(binMissing)).toBe(true); // a late error still hides it, harmlessly
    expect(hideBinOnMissingSchema(denied)).toBe(false);
  });
});
