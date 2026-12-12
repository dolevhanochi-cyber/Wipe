// @ts-nocheck
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

import { KNOWN_OPS_ALERT_KINDS, opsAlertKindKey } from '@/lib/ops-alerts';
import { t } from '@/i18n';

describe('I-15 queue row open for more than 7 days', () => {
  test('the admin screen names the new kind (not the generic label)', () => {
    expect(KNOWN_OPS_ALERT_KINDS).toContain('account_file_purge_queue_old');
    expect(opsAlertKindKey('account_file_purge_queue_old')).toBe('ops.kind.account_file_purge_queue_old');
    expect(t('ops.kind.account_file_purge_queue_old')).not.toBe('ops.kind.account_file_purge_queue_old');
  });

  test('raise, count, resolve, admin read, rollback in PGlite', () => {
    const output = execFileSync(process.execPath, ['supabase/tests/queue-old-alert.mjs'], {
      cwd: join(__dirname, '../..'),
      encoding: 'utf8',
      timeout: 120000,
    });
    expect(output).toContain('QUEUE OLD ALERT OK');
    expect(output).not.toMatch(/^FAIL /m);
  }, 120000);
});
