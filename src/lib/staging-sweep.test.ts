// @ts-nocheck
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '../..');

describe('M-11 report-only upload-staging sweep', () => {
  test('the database and script side behave', () => {
    const output = execFileSync(process.execPath, ['supabase/tests/staging-sweep.mjs'], { cwd: root, encoding: 'utf8', timeout: 120000 });
    expect(output).toContain('STAGING SWEEP OK');
    expect(output).not.toMatch(/^FAIL /m);
  }, 120000);

  test('the script has no remove/delete and the migration only lists', () => {
    const script = readFileSync(join(root, 'scripts/report-staging-sweep.mjs'), 'utf8');
    expect(script).not.toMatch(/\.remove\(|\.delete\(/);
    const sql = readFileSync(join(root, 'supabase/migrations/20261215110000_staging_sweep_report.sql'), 'utf8')
      .split('\n')
      .filter((l) => !l.trim().startsWith('--'))
      .join('\n');
    expect(sql).not.toMatch(/\b(delete|update|insert|truncate)\b/i);
  });
});
