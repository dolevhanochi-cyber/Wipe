/* eslint-disable import/first */
jest.mock('@/lib/supabase', () => {
  const invoke = jest.fn();
  return {
    getSupabase: () => ({ functions: { invoke } }),
    invoke,
  };
});

import { PRODUCT_CONFIG } from '@/lib/product-config';
import { StripStoredError, stripInvokeFailed, stripStoredExif } from '@/lib/strip-stored';

const call = (jest.requireMock('@/lib/supabase') as { invoke: jest.Mock }).invoke;

describe('server exif strip', () => {
  const original = PRODUCT_CONFIG.exifServerStripRequired;

  afterEach(() => {
    call.mockReset();
    Object.assign(PRODUCT_CONFIG, { exifServerStripRequired: original });
  });

  test('a missing function does not fail the upload while the flag is off', async () => {
    Object.assign(PRODUCT_CONFIG, { exifServerStripRequired: false });
    call.mockResolvedValue({ error: new Error('function not found') });
    await expect(stripStoredExif('photos', 'user/a.jpg')).resolves.toBeUndefined();
  });

  test('a 415 unsupported response fails the upload while the flag is on', async () => {
    expect(stripInvokeFailed({ data: 'unsupported', error: { status: 415 } })).toBe(true);
    Object.assign(PRODUCT_CONFIG, { exifServerStripRequired: true });
    call.mockResolvedValue({ data: 'unsupported', error: { status: 415 } });
    await expect(stripStoredExif('photos', 'user/a.heic')).rejects.toBeInstanceOf(StripStoredError);
  });

  test('a missing function fails visibly while the flag is on', async () => {
    Object.assign(PRODUCT_CONFIG, { exifServerStripRequired: true });
    call.mockResolvedValue({ error: new Error('function not found') });
    await expect(stripStoredExif('avatars', 'user/avatar-pending')).rejects.toBeInstanceOf(
      StripStoredError,
    );
  });
});
