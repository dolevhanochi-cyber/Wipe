// @ts-nocheck
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

describe('migration rollbacks', () => {
  test('the full reverse chain runs in PGlite', () => {
    const root = join(__dirname, '../..');
    const output = execFileSync(process.execPath, ['supabase/tests/rollback-chain.mjs'], {
      cwd: root,
      encoding: 'utf8',
      timeout: 120000,
    });
    expect(output).toContain('ROLLBACK 20261205110000_open_beta_account.down.sql');
    expect(output).toContain('ROLLBACK 20261205120000_report_autohide.down.sql');
    expect(output).toContain('CHAIN OK');
    expect(output).not.toContain('FAIL');
    const accountDown = readFileSync(
      join(root, 'supabase/rollback/20261205110000_open_beta_account.down.sql'),
      'utf8',
    );
    expect(accountDown).toContain('Trim only. Do not lowercase: the profile shows the typed case.');
  }, 120000);
});
