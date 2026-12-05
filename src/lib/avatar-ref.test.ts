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
  return {
    calls,
    getSupabase: () => ({
      storage: {
        from: (bucket) => ({
          upload: async () => ({ error: null }),
          remove: async (paths) => {
            calls.remove.push({ bucket, paths });
            return { error: null };
          },
        }),
      },
      from: () => ({
        update: () => ({
          eq: async () => ({ error: { message: 'avatar_ref_invalid' } }),
        }),
      }),
    }),
  };
});

import { PRODUCT_CONFIG } from '@/lib/product-config';
import { uploadAvatar } from '@/lib/auth-actions';

const published = '11111111-1111-4111-8111-111111111111/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.jpg';
const storage = (jest.requireMock('@/lib/supabase') as { calls: { remove: { bucket: string; paths: string[] }[] } })
  .calls;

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
    storage.remove.length = 0;
    const result = await uploadAvatar('11111111-1111-4111-8111-111111111111', 'file://photo', 'image/jpeg');
    Object.assign(PRODUCT_CONFIG, { exifServerStripRequired: original });
    expect(result.ok).toBe(false);
    expect(storage.remove).toContainEqual({ bucket: 'avatars', paths: [published] });
  });
});
