// @ts-nocheck
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { getSupabase } from '@/lib/supabase';
import { restoreAccountOnSignIn } from '@/lib/account-deletion';

jest.mock('@/lib/supabase', () => ({
  getSupabase: jest.fn(),
}));

describe('pending photos and a failed restore', () => {
  test('anon cannot see a pending photo, and a legacy avatar row can still change', () => {
    const root = join(__dirname, '../..');
    const output = execFileSync(process.execPath, ['supabase/tests/pending-photos.mjs'], {
      cwd: root,
      encoding: 'utf8',
      timeout: 120000,
    });
    expect(output).toContain('PENDING PHOTOS OK');
    expect(output).not.toContain('FAIL');
  }, 120000);

  test('a failed restore throws and the choice screen stays up', async () => {
    getSupabase.mockReturnValue({
      rpc: async () => ({ error: { message: 'P0001', code: 'P0001' } }),
    });
    await expect(restoreAccountOnSignIn()).rejects.toMatchObject({ code: 'P0001' });

    const choice = readFileSync(
      join(__dirname, '../components/account/DeletionChoice.tsx'),
      'utf8',
    );
    const restoreAt = choice.indexOf('await restoreAccountOnSignIn()');
    const clearAt = choice.indexOf('clearPendingDeletion()');
    const catchAt = choice.indexOf('} catch');
    expect(restoreAt).toBeGreaterThan(-1);
    expect(clearAt).toBeGreaterThan(restoreAt);
    expect(catchAt).toBeGreaterThan(clearAt);
    expect(choice.slice(catchAt)).toContain("t('delete.restore_failed')");
    expect(choice.slice(catchAt)).not.toContain('clearPendingDeletion');
  });
});
