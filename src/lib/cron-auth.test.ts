// @ts-nocheck
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  constantTimeEqual,
  CRON_HEADER,
  cronAuthRefusal,
  cronAuthStatus,
  MIN_CRON_SECRET_LENGTH,
} from '../../supabase/functions/_shared/cron-auth';

const SECRET = 'test-secret-not-real-0123456789abcdefghij';
const headers = (value) => ({ get: (name) => (name === CRON_HEADER ? value : null) });

describe('L-26 cron secret', () => {
  test('the header is x-cron-secret and the secret must be long enough', () => {
    expect(CRON_HEADER).toBe('x-cron-secret');
    expect(SECRET.length).toBeGreaterThanOrEqual(MIN_CRON_SECRET_LENGTH);
    expect(cronAuthStatus(headers(SECRET), SECRET)).toBe('ok');
  });

  test('wrong, missing or empty header is unauthorized', () => {
    expect(cronAuthStatus(headers('nope'), SECRET)).toBe('unauthorized');
    expect(cronAuthStatus(headers(`${SECRET}x`), SECRET)).toBe('unauthorized');
    expect(cronAuthStatus(headers(SECRET.slice(0, -1)), SECRET)).toBe('unauthorized');
    expect(cronAuthStatus(headers(null), SECRET)).toBe('unauthorized');
    expect(cronAuthStatus(headers(''), SECRET)).toBe('unauthorized');
    expect(cronAuthStatus({ get: () => null }, SECRET)).toBe('unauthorized');
  });

  test('a missing or short CRON_SECRET allows nothing (not even an empty header)', () => {
    for (const secret of [undefined, null, '', 'short', 'x'.repeat(MIN_CRON_SECRET_LENGTH - 1)]) {
      expect(cronAuthStatus(headers(secret ?? ''), secret)).toBe('unconfigured');
      expect(cronAuthStatus(headers('anything'), secret)).toBe('unconfigured');
    }
  });

  test('the service role key / Authorization header is no longer an accepted credential', () => {
    expect(cronAuthStatus({ get: (name) => (name === 'Authorization' ? `Bearer ${SECRET}` : null) }, SECRET)).toBe('unauthorized');
  });

  test('r24: missing secret and wrong header get the same answer; only the log tells them apart', () => {
    const logs = [];
    const log = (line) => logs.push(line);
    const unconfigured = cronAuthRefusal(cronAuthStatus(headers('anything'), undefined), log);
    const wrong = cronAuthRefusal(cronAuthStatus(headers('nope'), SECRET), log);
    expect(unconfigured).toEqual({ status: 401, body: 'unauthorized' });
    expect(wrong).toEqual(unconfigured);
    expect(cronAuthRefusal(cronAuthStatus(headers(SECRET), SECRET), log)).toBeNull();
    expect(logs).toEqual([JSON.stringify({ event: 'cron_secret_unconfigured' })]);
  });

  test('constant-time comparison basics', () => {
    expect(constantTimeEqual('a', 'a')).toBe(true);
    expect(constantTimeEqual('a', 'b')).toBe(false);
    expect(constantTimeEqual('a', 'ab')).toBe(false);
    expect(constantTimeEqual(null, 'a')).toBe(false);
  });

  test('both scheduled functions check it and neither reads an Authorization header', () => {
    const root = join(__dirname, '../..');
    for (const file of ['quarantine-photos', 'purge-account-files']) {
      const source = readFileSync(join(root, `supabase/functions/${file}/index.ts`), 'utf8');
      expect(source).toContain("cronAuthStatus(request.headers, Deno.env.get('CRON_SECRET'))");
      expect(source).not.toMatch(/get\('Authorization'\)/);
      expect(source).toContain('cronAuthRefusal(cronAuthStatus(request.headers');
      // בודק r24: no 503 that would reveal a missing CRON_SECRET; the secret is checked before anything else.
      expect(source).not.toMatch(/503|'unconfigured'/);
      expect(source.indexOf('cronAuthRefusal(')).toBeLessThan(source.indexOf("Deno.env.get('SUPABASE_URL')"));
    }
  });

  test('the database side behaves in PGlite (Vault read, flags, no Authorization header)', () => {
    const output = execFileSync(process.execPath, ['supabase/tests/cron-secret.mjs'], {
      cwd: join(__dirname, '../..'),
      encoding: 'utf8',
      timeout: 120000,
    });
    expect(output).toContain('CRON SECRET OK');
    expect(output).not.toMatch(/^FAIL /m);
  }, 120000);

  test('the cron migration has a rollback, holds no secret, and does not schedule the account purge', () => {
    const root = join(__dirname, '../..');
    const name = '20261214120000_cron_secret_invocations';
    const strip = (sql) =>
      sql
        .split('\n')
        .filter((line) => !line.trim().startsWith('--'))
        .join('\n');
    const up = strip(readFileSync(join(root, `supabase/migrations/${name}.sql`), 'utf8'));
    const down = strip(readFileSync(join(root, `supabase/rollback/${name}.down.sql`), 'utf8'));
    for (const sql of [up, down]) {
      expect(sql).not.toMatch(/vault\.create_secret|insert\s+into\s+vault\./i);
      expect(sql).not.toMatch(/service_role_key|eyJ[A-Za-z0-9_-]{20,}/i);
      expect(sql).not.toMatch(/Authorization/i);
      expect(sql).not.toMatch(/storage\.objects/i);
    }
    expect(up).toContain("'x-cron-secret'");
    expect(up).toContain("name = 'wipe_cron_secret'");
    expect(up).not.toMatch(/purge_expired_accounts/);
    expect(up).toContain('begin;');
    expect(down).toContain('begin;');
    expect(down).toContain("cron.unschedule('wipe-quarantine-photos')");
    expect(down).toContain("cron.unschedule('wipe-account-file-purge')");
    // בודק r24 (3): applying it schedules nothing and installs nothing.
    expect(up).not.toMatch(/cron\.schedule|create extension/i);
  });

  test('r24 (3): scheduling is the explicit step private.schedule_edge_function_jobs() (PGlite, stubbed pg_cron)', () => {
    const output = execFileSync(process.execPath, ['supabase/tests/cron-schedule.mjs'], {
      cwd: join(__dirname, '../..'),
      encoding: 'utf8',
      timeout: 120000,
    });
    expect(output).toContain('CRON SCHEDULE OK');
    expect(output).not.toMatch(/^FAIL /m);
  }, 120000);

  test('v7.8a item 4: the five database jobs are scheduled only by private.schedule_db_jobs() (PGlite, stubbed pg_cron)', () => {
    const output = execFileSync(process.execPath, ['supabase/tests/db-jobs-schedule.mjs'], {
      cwd: join(__dirname, '../..'),
      encoding: 'utf8',
      timeout: 120000,
    });
    expect(output).toContain('DB JOBS SCHEDULE OK');
    expect(output).not.toMatch(/^FAIL /m);
  }, 150000);
});
