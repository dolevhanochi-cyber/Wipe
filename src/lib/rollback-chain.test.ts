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
    // מגן I-2: v73_security_fixes.down runs first of the v7.3/v7.4 rollbacks (4, 3, 2, 1).
    expect(output).toContain('ROLLBACK ORDER OK v73_security_fixes → recycle_bin → reactions → wow');
    const order = output.split('\n').filter((line) => line.startsWith('ROLLBACK 2026')).map((line) => line.slice(9));
    expect(order.indexOf('20261212110000_v73_security_fixes.down.sql')).toBeLessThan(order.indexOf('20261211140000_recycle_bin.down.sql'));
    expect(order.indexOf('20261211140000_recycle_bin.down.sql')).toBeLessThan(order.indexOf('20261211130000_reactions.down.sql'));
    expect(order.indexOf('20261211130000_reactions.down.sql')).toBeLessThan(order.indexOf('20261211120000_wow.down.sql'));
    expect(output).not.toContain('FAIL');
    const accountDown = readFileSync(
      join(root, 'supabase/rollback/20261205110000_open_beta_account.down.sql'),
      'utf8',
    );
    expect(accountDown).toContain('Trim only. Do not lowercase: the profile shows the typed case.');
  }, 120000);
});
