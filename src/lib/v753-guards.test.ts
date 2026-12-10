// @ts-nocheck
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '../..');

describe('v7.5.3 database guards (L-30, L-32, L-33, L-34, I-8, I-9)', () => {
  test('L-30, L-32, L-33, L-34 and I-8 behave in PGlite', () => {
    const output = execFileSync(process.execPath, ['supabase/tests/v753-guards.mjs'], { cwd: root, encoding: 'utf8', timeout: 120000 });
    expect(output).toContain('V753 GUARDS OK');
    expect(output).not.toMatch(/^FAIL /m);
  }, 120000);

  test('I-9 private schema usage behaves in PGlite', () => {
    const output = execFileSync(process.execPath, ['supabase/tests/private-schema.mjs'], { cwd: root, encoding: 'utf8', timeout: 120000 });
    expect(output).toContain('PRIVATE SCHEMA OK');
    expect(output).not.toMatch(/^FAIL /m);
  }, 120000);

  test('no new migration installs pg_net or turns a flag on', () => {
    for (const name of ['20261215110000_staging_sweep_report', '20261215120000_file_purge_claim_flag', '20261215130000_ops_alerts', '20261215140000_queue_row_retention', '20261215150000_private_schema_usage']) {
      const sql = readFileSync(join(root, `supabase/migrations/${name}.sql`), 'utf8')
        .split('\n')
        .filter((l) => !l.trim().startsWith('--'))
        .join('\n');
      expect(sql).not.toMatch(/create\s+extension/i);
      expect(sql).not.toMatch(/set\s+\w*enabled\s*=\s*true/i);
      expect(sql).not.toMatch(/delete\s+from\s+storage\./i);
    }
  });
});
