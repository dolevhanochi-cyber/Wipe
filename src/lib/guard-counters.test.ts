// @ts-nocheck
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '../..');

describe('I-11 photos_guard_counters is SECURITY DEFINER', () => {
  test('the guard still refuses client writes (owner and anon) and lets service / migrations through', () => {
    const output = execFileSync(process.execPath, ['supabase/tests/guard-counters.mjs'], { cwd: root, encoding: 'utf8', timeout: 120000 });
    expect(output).toContain('GUARD COUNTERS OK');
    expect(output).not.toMatch(/^FAIL /m);
  }, 120000);

  test('the migration has a rollback, sets search_path, and only revokes / redefines', () => {
    const strip = (sql) => sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
    const up = strip(readFileSync(join(root, 'supabase/migrations/20261216110000_guard_counters_definer.sql'), 'utf8'));
    const down = strip(readFileSync(join(root, 'supabase/rollback/20261216110000_guard_counters_definer.down.sql'), 'utf8'));
    expect(up).toMatch(/security definer\s+set search_path = ''/);
    expect(up).toContain('revoke all on function public.photos_guard_counters() from public, anon, authenticated;');
    expect(up).toContain("current_setting('role', true)");
    expect(down).toMatch(/security invoker\s+set search_path = ''/);
    for (const sql of [up, down]) expect(sql).not.toMatch(/\b(delete|truncate|drop table)\b/i);
  });
});
