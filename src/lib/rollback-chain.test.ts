// @ts-nocheck
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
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
    expect(output).toContain('ROLLBACK ORDER OK (v7.8a) queue_open_too_long_alert → profile_bio → own_photo_delete → db_jobs_schedule_explicit → profile_reports → terms_consent → avatar_face → cron_schedule_explicit → purge_claim_user_gone → ops_alerts_admin → queue_retention_default → guard_counters_definer → private_schema_usage → queue_row_retention → ops_alerts → file_purge_claim_flag → staging_sweep_report → cron_secret_invocations → account_file_purge → bin_job_together → photo_quarantine → weekly_stars → stage_expiry → stage_job → adjustable_thresholds');
    expect(order.indexOf('20261214120000_cron_secret_invocations.down.sql')).toBeLessThan(order.indexOf('20261214110000_account_file_purge.down.sql'));
    expect(order.indexOf('20261214110000_account_file_purge.down.sql')).toBeLessThan(order.indexOf('20261213120000_bin_job_together.down.sql'));
    expect(order.indexOf('20261213120000_bin_job_together.down.sql')).toBeLessThan(order.indexOf('20261213110000_photo_quarantine.down.sql'));
    expect(order.indexOf('20261213110000_photo_quarantine.down.sql')).toBeLessThan(order.indexOf('20261212110000_v73_security_fixes.down.sql'));
    expect(output).not.toContain('FAIL');
    const accountDown = readFileSync(
      join(root, 'supabase/rollback/20261205110000_open_beta_account.down.sql'),
      'utf8',
    );
    expect(accountDown).toContain('Trim only. Do not lowercase: the profile shows the typed case.');
  }, 120000);

  // מגן L-24: the force is transaction-local. No file or test sets it at session level.
  test('wipe.rollback_force is only ever set local, and every rollback that reads it clears it', () => {
    const root = join(__dirname, '../..');
    const files = [
      ...readdirSync(join(root, 'supabase/rollback')).map((name) => join(root, 'supabase/rollback', name)),
      ...readdirSync(join(root, 'supabase/tests')).map((name) => join(root, 'supabase/tests', name)),
      join(root, 'supabase/README.md'),
    ];
    for (const file of files) {
      if (file.endsWith('.test.ts')) continue;
      const text = readFileSync(file, 'utf8');
      const code = file.endsWith('.sql') ? text.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n') : text;
      // Any "set wipe.rollback_force" (without local) is a session-level set.
      expect(code).not.toMatch(/\bset\s+(session\s+)?wipe\.rollback_force/i);
      if (file.endsWith('.down.sql') && text.includes("current_setting('wipe.rollback_force'")) {
        expect(text).toContain('set local wipe.rollback_force');
        expect(text).toContain("select set_config('wipe.rollback_force', 'off', false);");
        expect(text.trimEnd().endsWith('commit;')).toBe(true);
      }
    }
  });

  // מגן L-28: wherever the thresholds backup table is created it also gets FORCE row level security.
  test('every file that creates locked_thresholds_backup enables and forces row level security', () => {
    const root = join(__dirname, '../..');
    let found = 0;
    for (const dir of ['supabase/migrations', 'supabase/rollback']) {
      for (const name of readdirSync(join(root, dir))) {
        const text = readFileSync(join(root, dir, name), 'utf8')
          .split('\n')
          .filter((line) => !line.trim().startsWith('--'))
          .join('\n');
        if (!/create\s+table\s+(if\s+not\s+exists\s+)?public\.locked_thresholds_backup/i.test(text)) continue;
        found += 1;
        expect(text).toMatch(/alter\s+table\s+public\.locked_thresholds_backup\s+enable\s+row\s+level\s+security/i);
        expect(text).toMatch(/alter\s+table\s+public\.locked_thresholds_backup\s+force\s+row\s+level\s+security/i);
        expect(text).toMatch(/revoke\s+all\s+on\s+table\s+public\.locked_thresholds_backup\s+from\s+public,\s*anon,\s*authenticated/i);
        expect(text).not.toMatch(/create\s+policy[^;]*locked_thresholds_backup/i);
      }
    }
    expect(found).toBe(1);
  });
});
