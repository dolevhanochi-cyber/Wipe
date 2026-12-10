// @ts-nocheck
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

describe('I-10 admin_ops_alerts in PGlite', () => {
  test('server-side admin check, read-only, rollback', () => {
    const output = execFileSync(process.execPath, ['supabase/tests/ops-alerts-admin.mjs'], {
      cwd: join(__dirname, '../..'),
      encoding: 'utf8',
      timeout: 120000,
    });
    expect(output).toContain('OPS ALERTS ADMIN OK');
    expect(output).not.toMatch(/^FAIL /m);
  }, 120000);
});
