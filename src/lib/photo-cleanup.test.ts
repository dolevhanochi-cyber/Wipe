// @ts-nocheck
import { t } from '@/i18n';
import { insertStatusOutcome, uploadPhoto } from '@/lib/feed';
import { removeUploadedObject } from '@/lib/photo-cleanup';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { publishStrippedObject } from '@/lib/strip-stored';
import { getSupabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ getSupabase: jest.fn() }));
jest.mock('@/lib/prepare-photo', () => ({
  PhotoPrepareError: class PhotoPrepareError extends Error {},
  preparePhotoJpeg: jest.fn(async () => ({ uri: 'blob:x', bytes: new ArrayBuffer(8) })),
}));
jest.mock('@/lib/strip-stored', () => ({
  publishStrippedObject: jest.fn(),
  stripStoredExif: jest.fn(async () => undefined),
}));

const USER = '11111111-1111-4111-8111-111111111111';
const PUBLISHED = `${USER}/22222222-2222-4222-8222-222222222222.jpg`;

function client({ insertResult, removeResult, lookup = { data: [], error: null } }) {
  const removed = { photos: [], staging: [] };
  const storage = {
    from: (bucket) => ({
      upload: async () => ({ error: null }),
      remove: async (paths) => {
        (bucket === 'photos' ? removed.photos : removed.staging).push(...paths);
        if (removeResult instanceof Error) throw removeResult;
        return removeResult ?? { error: null };
      },
    }),
  };
  const supabase = {
    auth: {
      getSession: async () => ({ data: { session: { user: { email_confirmed_at: '2026-12-01T00:00:00Z' } } } }),
    },
    from: () => ({
      insert: async () => {
        if (insertResult instanceof Error) throw insertResult;
        return insertResult;
      },
      select: () => ({
        eq: () => ({
          limit: async () => {
            if (lookup instanceof Error) throw lookup;
            return lookup;
          },
        }),
      }),
    }),
    storage,
  };
  return { supabase, removed };
}

describe('L-14: a failed row insert removes the uploaded photo file', () => {
  let warn;
  beforeEach(() => {
    warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    publishStrippedObject.mockResolvedValue(PUBLISHED);
    PRODUCT_CONFIG.exifServerStripRequired = true;
  });
  afterEach(() => warn.mockRestore());

  test('removes the published file and keeps the original error', async () => {
    const { supabase, removed } = client({
      insertResult: { error: { message: 'upload_daily_limit' }, status: 400 },
    });
    getSupabase.mockReturnValue(supabase);
    await expect(uploadPhoto({ userId: USER, uri: 'x', caption: '' })).rejects.toThrow(
      t('err.upload_daily_limit'),
    );
    expect(removed.photos).toEqual([PUBLISHED]);
  });

  test('a failed removal is logged and does not replace the original error', async () => {
    const { supabase, removed } = client({
      insertResult: { error: { message: 'something else' }, status: 400 },
      removeResult: { error: { message: 'storage down' } },
    });
    getSupabase.mockReturnValue(supabase);
    await expect(uploadPhoto({ userId: USER, uri: 'x', caption: '' })).rejects.toThrow(t('err.photo_save'));
    expect(removed.photos).toEqual([PUBLISHED]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('storage down'));
  });

  test('a removal that throws (offline) is logged and does not mask the error', async () => {
    const { supabase } = client({
      insertResult: { error: { message: 'upload_live_limit' }, status: 400 },
      removeResult: new Error('Failed to fetch'),
    });
    getSupabase.mockReturnValue(supabase);
    await expect(uploadPhoto({ userId: USER, uri: 'x', caption: '' })).rejects.toThrow(
      t('err.upload_live_limit'),
    );
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Failed to fetch'));
  });

  test('an insert that throws and left no row removes the file', async () => {
    const { supabase, removed } = client({ insertResult: new Error('network') });
    getSupabase.mockReturnValue(supabase);
    await expect(uploadPhoto({ userId: USER, uri: 'x', caption: '' })).rejects.toThrow(t('err.photo_save'));
    expect(removed.photos).toEqual([PUBLISHED]);
  });

  test('a saved row removes nothing', async () => {
    const { supabase, removed } = client({ insertResult: { error: null, status: 201 } });
    getSupabase.mockReturnValue(supabase);
    await expect(uploadPhoto({ userId: USER, uri: 'x', caption: '' })).resolves.toBeUndefined();
    expect(removed.photos).toEqual([]);
  });

  test('without a client the helper reports false and does not throw', async () => {
    getSupabase.mockReturnValue(null);
    await expect(removeUploadedObject('photos', PUBLISHED)).resolves.toBe(false);
  });

  test('L-15: a lost answer whose row was saved keeps the file and succeeds', async () => {
    const { supabase, removed } = client({
      insertResult: { error: { message: 'TypeError: Failed to fetch', code: '' }, status: 0 },
      lookup: { data: [{ id: 'row-1' }], error: null },
    });
    getSupabase.mockReturnValue(supabase);
    await expect(uploadPhoto({ userId: USER, uri: 'x', caption: '' })).resolves.toBeUndefined();
    expect(removed.photos).toEqual([]);
  });

  test('L-15: a thrown insert whose row was saved keeps the file', async () => {
    const { supabase, removed } = client({
      insertResult: new Error('socket hang up'),
      lookup: { data: [{ id: 'row-1' }], error: null },
    });
    getSupabase.mockReturnValue(supabase);
    await expect(uploadPhoto({ userId: USER, uri: 'x', caption: '' })).resolves.toBeUndefined();
    expect(removed.photos).toEqual([]);
  });

  test('L-15: a 5xx is unknown, and no row means the file is removed', async () => {
    const { supabase, removed } = client({
      insertResult: { error: { message: 'gateway timeout' }, status: 504 },
      lookup: { data: [], error: null },
    });
    getSupabase.mockReturnValue(supabase);
    await expect(uploadPhoto({ userId: USER, uri: 'x', caption: '' })).rejects.toThrow(t('err.photo_save'));
    expect(removed.photos).toEqual([PUBLISHED]);
  });

  test('L-15: when the check fails too, the file is kept for the sweep', async () => {
    const { supabase, removed } = client({
      insertResult: new Error('offline'),
      lookup: new Error('still offline'),
    });
    getSupabase.mockReturnValue(supabase);
    await expect(uploadPhoto({ userId: USER, uri: 'x', caption: '' })).rejects.toThrow(t('err.photo_save'));
    expect(removed.photos).toEqual([]);
  });

  test('L-15: a check that answers with an error also keeps the file', async () => {
    const { supabase, removed } = client({
      insertResult: { error: { message: 'Failed to fetch' }, status: 0 },
      lookup: { data: null, error: { message: 'JWT expired' } },
    });
    getSupabase.mockReturnValue(supabase);
    await expect(uploadPhoto({ userId: USER, uri: 'x', caption: '' })).rejects.toThrow(t('err.photo_save'));
    expect(removed.photos).toEqual([]);
  });
});

describe('L-19: 408 and 425 are unknown, not a rejection', () => {
  let warn;
  beforeEach(() => {
    warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    publishStrippedObject.mockResolvedValue(PUBLISHED);
    PRODUCT_CONFIG.exifServerStripRequired = true;
  });
  afterEach(() => warn.mockRestore());

  test('status table', () => {
    expect(insertStatusOutcome(400)).toBe('rejected');
    expect(insertStatusOutcome(403)).toBe('rejected');
    expect(insertStatusOutcome(429)).toBe('rejected');
    expect(insertStatusOutcome(408)).toBe('unknown');
    expect(insertStatusOutcome(425)).toBe('unknown');
    expect(insertStatusOutcome(504)).toBe('unknown');
    expect(insertStatusOutcome(0)).toBe('unknown');
  });

  test.each([408, 425])('a %i whose row exists keeps the file and counts as saved', async (status) => {
    const { supabase, removed } = client({
      insertResult: { error: { message: 'timeout' }, status },
      lookup: { data: [{ id: 'row' }], error: null },
    });
    getSupabase.mockReturnValue(supabase);
    await expect(uploadPhoto({ userId: USER, uri: 'x', caption: '' })).resolves.toBeUndefined();
    expect(removed.photos).toEqual([]);
  });

  test.each([408, 425])('a %i with no row removes the file after the check', async (status) => {
    const { supabase, removed } = client({
      insertResult: { error: { message: 'timeout' }, status },
      lookup: { data: [], error: null },
    });
    getSupabase.mockReturnValue(supabase);
    await expect(uploadPhoto({ userId: USER, uri: 'x', caption: '' })).rejects.toThrow(t('err.photo_save'));
    expect(removed.photos).toEqual([PUBLISHED]);
  });
});
