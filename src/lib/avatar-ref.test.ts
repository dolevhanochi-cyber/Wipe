// @ts-nocheck
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

jest.mock('@/lib/prepare-photo', () => ({
  preparePhotoJpeg: jest.fn(async () => ({ uri: 'file://photo', bytes: new Uint8Array([1, 2, 3]).buffer })),
  PhotoPrepareError: class PhotoPrepareError extends Error {},
}));

jest.mock('@/lib/strip-stored', () => ({
  publishStrippedObject: jest.fn(
    async () => '11111111-1111-4111-8111-111111111111/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.jpg',
  ),
  stripStoredExif: jest.fn(async () => undefined),
}));

jest.mock('@/lib/supabase', () => {
  const calls = { remove: [] };
  const state = { failUpdate: true, previous: null, removeThrows: false };
  return {
    calls,
    state,
    getSupabase: () => ({
      storage: {
        from: (bucket) => ({
          upload: async () => ({ error: null }),
          remove: async (paths) => {
            calls.remove.push({ bucket, paths });
            if (state.removeThrows) throw new Error('storage down');
            return { error: null };
          },
        }),
      },
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: { avatar_url: state.previous }, error: null }),
          }),
        }),
        update: () => ({
          eq: async () => ({ error: state.failUpdate ? { message: 'avatar_ref_invalid' } : null }),
        }),
      }),
    }),
  };
});

import { previousAvatarObject } from '@/lib/avatar-url';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { uploadAvatar } from '@/lib/auth-actions';

const uid = '11111111-1111-4111-8111-111111111111';
const published = `${uid}/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.jpg`;
const mocked = jest.requireMock('@/lib/supabase') as {
  calls: { remove: { bucket: string; paths: string[] }[] };
  state: { failUpdate: boolean; previous: string | null; removeThrows: boolean };
};
const storage = mocked.calls;

describe('avatar paths', () => {
  test('the widened check accepts a unique file and rejects the others', () => {
    const output = execFileSync(process.execPath, ['supabase/tests/avatar-ref.mjs'], {
      cwd: join(__dirname, '../..'),
      encoding: 'utf8',
      timeout: 120000,
    });
    expect(output).toContain('AVATAR REF OK');
    expect(output).not.toMatch(/^FAIL /m);
  }, 120000);

  test('a failed profile update deletes the file the function just published', async () => {
    const original = PRODUCT_CONFIG.exifServerStripRequired;
    Object.assign(PRODUCT_CONFIG, { exifServerStripRequired: true });
    mocked.state.failUpdate = true;
    mocked.state.previous = `${uid}/avatar`;
    storage.remove.length = 0;
    const result = await uploadAvatar(uid, 'file://photo', 'image/jpeg');
    Object.assign(PRODUCT_CONFIG, { exifServerStripRequired: original });
    expect(result.ok).toBe(false);
    expect(storage.remove).toContainEqual({ bucket: 'avatars', paths: [published] });
    expect(storage.remove.some((call) => call.paths.includes(`${uid}/avatar`))).toBe(false);
  });

  test('a saved avatar drops the previous file and ignores a delete failure', async () => {
    const userId = uid;
    expect(previousAvatarObject(userId, `${userId}/avatar`, published)).toBe(`${userId}/avatar`);
    expect(previousAvatarObject(userId, published, published)).toBeNull();
    expect(previousAvatarObject(userId, `other/${userId}/avatar`, published)).toBeNull();
    expect(previousAvatarObject(userId, `${userId}/../secret.jpg`, published)).toBeNull();
    expect(
      previousAvatarObject(
        userId,
        `https://zzrmqcyciiucdwgyehfn.supabase.co/storage/v1/object/public/avatars/${userId}/old.jpg?v=1`,
        published,
      ),
    ).toBe(`${userId}/old.jpg`);

    const original = PRODUCT_CONFIG.exifServerStripRequired;
    Object.assign(PRODUCT_CONFIG, { exifServerStripRequired: true });
    mocked.state.failUpdate = false;
    mocked.state.previous = `${userId}/avatar`;
    mocked.state.removeThrows = false;
    storage.remove.length = 0;
    const saved = await uploadAvatar(userId, 'file://photo', 'image/jpeg');
    expect(saved).toEqual({ ok: true, url: published });
    expect(storage.remove.some((call) => call.bucket === 'avatars' && call.paths.includes(`${userId}/avatar`))).toBe(
      true,
    );
    mocked.state.removeThrows = true;
    const stillSaved = await uploadAvatar(userId, 'file://photo', 'image/jpeg');
    Object.assign(PRODUCT_CONFIG, { exifServerStripRequired: original });
    mocked.state.removeThrows = false;
    mocked.state.failUpdate = true;
    expect(stillSaved).toEqual({ ok: true, url: published });
  });
});
