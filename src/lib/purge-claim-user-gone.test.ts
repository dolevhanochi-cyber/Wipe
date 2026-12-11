// @ts-nocheck
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

describe('r24 (1) account file purge claim skips accounts that still exist', () => {
  test('PGlite', () => {
    const output = execFileSync(process.execPath, ['supabase/tests/purge-claim-user-gone.mjs'], {
      cwd: join(__dirname, '../..'),
      encoding: 'utf8',
      timeout: 120000,
    });
    expect(output).toContain('PURGE CLAIM USER GONE OK');
    expect(output).not.toMatch(/^FAIL /m);
  }, 120000);
});
