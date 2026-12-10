// @ts-nocheck
/* eslint-disable import/first */
// QA round 21 (a): adjustableThresholdsEnabled on before migration 120 (photo_private.thresholds missing).
const mockCalls = [];
let mockQueues = {};
const setResponses = (queues) => { mockQueues = Object.fromEntries(Object.entries(queues).map(([k, v]) => [k, [...v]])); };
function mockBuilder(table) {
  const call = { table, fields: null };
  mockCalls.push(call);
  const b = {
    select(fields) { call.fields = fields; return b; },
    is() { return b; },
    eq() { return b; },
    in() { return b; },
    order() { return b; },
    limit() { return b; },
    then(resolve, reject) {
      // Each table has its own ordered queue, so query order does not matter.
      const queue = mockQueues[table] ?? [];
      const next = queue.length ? queue.shift() : { data: [], error: null };
      return Promise.resolve(next).then(resolve, reject);
    },
  };
  return b;
}
jest.mock('@/lib/supabase', () => ({ getSupabase: () => ({ from: (table) => mockBuilder(table) }) }));

import { loadFeed, loadOwnPhotos } from '@/lib/feed';
import { privateColumns } from '@/lib/feed-visibility';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { resetSocialSchemaForTests, socialSchemaMissing } from '@/lib/social-schema';
import {
  isThresholdsColumnError,
  resetThresholdsSchemaForTests,
  thresholdsColumnMissing,
} from '@/lib/thresholds-schema';

const privateCalls = () => mockCalls.filter((c) => c.table === 'photo_private');
const thresholdsMissing = { code: '42703', message: 'column photo_private.thresholds does not exist' };
const thresholdsMissingPostgrest = { code: 'PGRST204', message: "Could not find the 'thresholds' column of 'photo_private' in the schema cache" };
const reloading = { code: 'PGRST002', message: 'Could not query the database for the schema cache. Retrying.' };
const denied = { code: '42501', message: 'permission denied for table photo_private' };
const photo = { id: 'p1', owner_id: 'me', storage_path: 'me/a.jpg', caption: null, stage: 'new', likes_count: 2, stage_reached_at: null, expires_at: null, created_at: '2026-12-10T00:00:00Z' };
const priv = { photo_id: 'p1', downs_count: 1, grace_until: null };

const saved = { ...PRODUCT_CONFIG };
beforeEach(() => {
  mockCalls.length = 0;
  resetThresholdsSchemaForTests();
  resetSocialSchemaForTests();
  Object.assign(PRODUCT_CONFIG, { wowEnabled: true, reactionsEnabled: true, recycleBinEnabled: false, adjustableThresholdsEnabled: true });
});
afterAll(() => Object.assign(PRODUCT_CONFIG, saved));


const PH = { data: [photo], error: null };
const ME = { data: [{ id: 'me', username: 'me', avatar_url: null }], error: null };
const EMPTY = { data: [], error: null };

describe('missing photo_private.thresholds (round 21 a)', () => {
  test('only explicit missing-schema codes that name thresholds count', () => {
    expect(isThresholdsColumnError(thresholdsMissing)).toBe(true);
    expect(isThresholdsColumnError(thresholdsMissingPostgrest)).toBe(true);
    expect(isThresholdsColumnError(reloading)).toBe(false);
    expect(isThresholdsColumnError({ ...reloading, message: 'schema cache thresholds' })).toBe(false);
    expect(isThresholdsColumnError({ code: '42703', message: 'column photos.wow_count does not exist' })).toBe(false);
    expect(isThresholdsColumnError(denied)).toBe(false);
    expect(isThresholdsColumnError({ message: 'thresholds does not exist' })).toBe(false);
  });

  test('loadFeed: retry once without thresholds, the owner keeps the private counts, no error state', async () => {
    setResponses({
      photos: [PH],
      profiles: [ME],
      photo_private: [{ data: null, error: thresholdsMissing }, { data: [priv], error: null }],
    });
    const feed = await loadFeed('me');
    expect(privateCalls()).toHaveLength(2);
    expect(privateCalls()[0].fields).toContain('thresholds');
    expect(privateCalls()[1].fields).not.toContain('thresholds');
    expect(feed).toHaveLength(1);
    expect(feed[0].downs_count).toBe(1);
    expect(feed[0].privateUnavailable).toBeFalsy();
    expect(feed[0].thresholds ?? null).toBeNull();
    expect(thresholdsColumnMissing()).toBe(true);
    expect(socialSchemaMissing()).toBe(false);
    // Later loads ask without it from the start.
    mockCalls.length = 0;
    setResponses({ photos: [PH], photo_private: [{ data: [priv], error: null }] });
    await loadFeed('me');
    expect(privateCalls()).toHaveLength(1);
    expect(privateColumns()).not.toContain('thresholds');
  });

  test('loadOwnPhotos: same fallback', async () => {
    setResponses({
      photos: [PH],
      photo_private: [{ data: null, error: thresholdsMissingPostgrest }, { data: [priv], error: null }],
    });
    const own = await loadOwnPhotos('me');
    expect(privateCalls()).toHaveLength(2);
    expect(privateCalls()[1].fields).not.toContain('thresholds');
    expect(own[0].downs_count).toBe(1);
    expect(thresholdsColumnMissing()).toBe(true);
  });

  test('other errors and a PostgREST reload are not retried and still surface as before', async () => {
    for (const error of [denied, reloading]) {
      mockCalls.length = 0;
      resetThresholdsSchemaForTests();
      setResponses({ photos: [PH], photo_private: [{ data: null, error }] });
      const feed = await loadFeed('me');
      expect(privateCalls()).toHaveLength(1);
      expect(feed[0].privateUnavailable).toBe(true);
      expect(thresholdsColumnMissing()).toBe(false);
    }
  });

  test('it retries only once: a second failure is not retried again', async () => {
    setResponses({
      photos: [PH],
      photo_private: [
        { data: null, error: thresholdsMissing },
        { data: null, error: thresholdsMissing },
      ],
    });
    const feed = await loadFeed('me');
    expect(privateCalls()).toHaveLength(2);
    expect(feed[0].privateUnavailable).toBe(true);
  });

  test('with the flag off nothing changes', async () => {
    Object.assign(PRODUCT_CONFIG, { adjustableThresholdsEnabled: false });
    setResponses({ photos: [PH], photo_private: [{ data: null, error: thresholdsMissing }] });
    const feed = await loadFeed('me');
    expect(privateCalls()).toHaveLength(1);
    expect(privateCalls()[0].fields).not.toContain('thresholds');
    expect(feed[0].privateUnavailable).toBe(true);
    expect(thresholdsColumnMissing()).toBe(false);
  });
});
