// @ts-nocheck
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '../..');

describe('M-9 photo quarantine (code only)', () => {
  test('the database side behaves in PGlite', () => {
    const output = execFileSync(process.execPath, ['supabase/tests/quarantine.mjs'], {
      cwd: root,
      encoding: 'utf8',
      timeout: 120000,
    });
    expect(output).toContain('QUARANTINE OK');
    expect(output).not.toMatch(/^FAIL /m);
  }, 120000);

  test('the migration has a rollback and deletes nothing', () => {
    const up = readFileSync(join(root, 'supabase/migrations/20261213110000_photo_quarantine.sql'), 'utf8');
    const down = readFileSync(join(root, 'supabase/rollback/20261213110000_photo_quarantine.down.sql'), 'utf8');
    for (const sql of [up, down]) {
      const code = sql
        .split('\n')
        .filter((line) => !line.trim().startsWith('--'))
        .join('\n');
      expect(code).not.toMatch(/\bdelete\s+from\b/i);
      expect(code).not.toMatch(/\btruncate\b/i);
      expect(code).not.toMatch(/cron\.schedule/i);
      expect(code).not.toMatch(/drop\s+(schema|table)\b/i);
    }
    expect(up).toContain("values ('quarantine', 'quarantine', false");
    expect(up).not.toMatch(/create policy/i);
    expect(down).not.toMatch(/storage\.buckets/);
    expect(down).toContain("set_config('wipe.rollback_force', 'off', false)");
    expect(existsSync(join(root, 'supabase/functions/quarantine-photos/index.ts'))).toBe(true);
  });

  test('the mover is not deployed, scheduled or enabled by the repo', () => {
    const workflow = readFileSync(join(root, '.github/workflows/web.yml'), 'utf8');
    expect(workflow).not.toContain('quarantine');
    const worker = readFileSync(join(root, 'wrangler.jsonc'), 'utf8');
    expect(worker).not.toContain('quarantine');
    const config = readFileSync(join(root, 'src/lib/product-config.ts'), 'utf8');
    expect(config).not.toMatch(/quarantine/i);
  });
});
