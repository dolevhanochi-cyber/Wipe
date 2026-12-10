// @ts-nocheck
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

describe('QA round 21 (b) and (c): re-apply after a forced rollback', () => {
  test('re-applying 130 and 120 keeps the kept notices and the locked thresholds', () => {
    const output = execFileSync(process.execPath, ['supabase/tests/reapply.mjs'], {
      cwd: join(__dirname, '../..'),
      encoding: 'utf8',
      timeout: 120000,
    });
    expect(output).toContain('REAPPLY OK');
    expect(output).not.toMatch(/^FAIL /m);
  }, 120000);
});
