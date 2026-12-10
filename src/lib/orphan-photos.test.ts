// @ts-nocheck
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '../..');

describe('L-14 orphan photo sweep (code only)', () => {
  test('the SQL list and the script behave in PGlite', () => {
    const output = execFileSync(process.execPath, ['supabase/tests/orphan-photos.mjs'], {
      cwd: root,
      encoding: 'utf8',
      timeout: 120000,
    });
    expect(output).toContain('ORPHAN PHOTOS OK');
    expect(output).not.toMatch(/^FAIL /m);
  }, 120000);

  test('the migration has a rollback, only lists, and nothing schedules or runs it', () => {
    const up = readFileSync(join(root, 'supabase/migrations/20261210120000_orphan_photo_objects.sql'), 'utf8');
    expect(existsSync(join(root, 'supabase/rollback/20261210120000_orphan_photo_objects.down.sql'))).toBe(true);
    expect(up).not.toMatch(/\bdelete\s+from\b/i);
    expect(up).not.toMatch(/cron\.schedule/i);
    const script = readFileSync(join(root, 'scripts/cleanup-orphan-photos.mjs'), 'utf8');
    expect(script).toContain('env.SUPABASE_SERVICE_ROLE_KEY');
    expect(script).not.toMatch(/readFileSync|dotenv/);
    const workflow = readFileSync(join(root, '.github/workflows/web.yml'), 'utf8');
    expect(workflow).not.toContain('cleanup-orphan-photos');
    const worker = readFileSync(join(root, 'wrangler.jsonc'), 'utf8');
    expect(worker).not.toContain('cleanup-orphan-photos');
    expect(worker).not.toMatch(/"crons"/);
  });
});
