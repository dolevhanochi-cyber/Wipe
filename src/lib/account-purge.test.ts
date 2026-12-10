// @ts-nocheck
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '../..');
const read = (file) => readFileSync(join(root, file), 'utf8');
const code = (sql) =>
  sql
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');

describe('M-10 account file purge (database side)', () => {
  test('the database side behaves in PGlite', () => {
    const output = execFileSync(process.execPath, ['supabase/tests/account-purge.mjs'], {
      cwd: root,
      encoding: 'utf8',
      timeout: 120000,
    });
    expect(output).toContain('ACCOUNT PURGE OK');
    expect(output).not.toMatch(/^FAIL /m);
  }, 120000);

  test('the migration has a rollback, deletes no file and holds no secret', () => {
    const name = '20261214110000_account_file_purge';
    const up = code(read(`supabase/migrations/${name}.sql`));
    const down = code(read(`supabase/rollback/${name}.down.sql`));
    for (const sql of [up, down]) {
      expect(sql).not.toMatch(/storage\.objects/i);
      expect(sql).not.toMatch(/vault\./i);
      expect(sql).not.toMatch(/service_role_key|eyJ[A-Za-z0-9_-]{20,}/i);
      expect(sql).not.toMatch(/\bdrop\s+(schema|bucket)\b/i);
      expect(sql).toContain('begin;');
    }
    // The only DELETE in the migration is the account delete that already existed (flag-guarded).
    expect((up.match(/\bdelete\s+from\b/gi) ?? []).length).toBe(1);
    expect(up).toContain('account_purge_enabled is not true or rules.account_file_purge_enabled is not true');
    // The rollback refuses while files are still waiting, unless forced (L-24 transaction-local force).
    expect(down).toContain('file_purge_pending');
    // purge_expired_accounts is not scheduled by any migration.
    expect(code(read('supabase/migrations/20261214110000_account_file_purge.sql'))).not.toMatch(/cron\.schedule/);
  });
});
