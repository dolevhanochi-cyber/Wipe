// @ts-nocheck
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

describe('report hourly limit', () => {
  test('five reports an hour are allowed, and the sixth is rejected', () => {
    const output = execFileSync(process.execPath, ['supabase/tests/report-hourly.mjs'], {
      cwd: join(__dirname, '../..'),
      encoding: 'utf8',
      timeout: 120000,
    });
    expect(output).toContain('REPORT HOURLY OK');
    expect(output).not.toMatch(/^FAIL /m);
  }, 120000);
});
