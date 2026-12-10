// @ts-nocheck
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '../..');

describe('מגן v7.3 findings (L-17, L-18, I-1)', () => {
  test('the database checks pass in PGlite', () => {
    const output = execFileSync(process.execPath, ['supabase/tests/security-v73.mjs'], {
      cwd: root,
      encoding: 'utf8',
      timeout: 120000,
    });
    expect(output).toContain('SECURITY V73 OK');
    expect(output).not.toMatch(/^FAIL /m);
  }, 120000);

  test('a new migration with a rollback; the reviewed v7.3 migrations are untouched', () => {
    expect(existsSync(join(root, 'supabase/migrations/20261212110000_v73_security_fixes.sql'))).toBe(true);
    expect(existsSync(join(root, 'supabase/rollback/20261212110000_v73_security_fixes.down.sql'))).toBe(true);
    const wowDown = readFileSync(join(root, 'supabase/rollback/20261211120000_wow.down.sql'), 'utf8');
    const reactionsDown = readFileSync(join(root, 'supabase/rollback/20261211130000_reactions.down.sql'), 'utf8');
    expect(wowDown).toContain('exists (select 1 from public.wows)');
    expect(reactionsDown).toContain('exists (select 1 from public.reactions)');
  });
});
