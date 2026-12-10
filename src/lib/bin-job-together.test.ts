// @ts-nocheck
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PRODUCT_CONFIG } from './product-config';

const root = join(__dirname, '../..');

describe('L-22 the stage job and the client recycle bin turn on together', () => {
  test('the database refuses one without the other, and the flag order is enforced', () => {
    const output = execFileSync(process.execPath, ['supabase/tests/bin-job-together.mjs'], {
      cwd: root,
      encoding: 'utf8',
      timeout: 120000,
    });
    expect(output).toContain('BIN + JOB TOGETHER OK');
    expect(output).not.toMatch(/^FAIL /m);
  }, 120000);

  test('the migration has a rollback and the order is documented', () => {
    expect(existsSync(join(root, 'supabase/rollback/20261213120000_bin_job_together.down.sql'))).toBe(true);
    const up = readFileSync(join(root, 'supabase/migrations/20261213120000_bin_job_together.sql'), 'utf8');
    expect(up).toContain('check (recycle_bin_client_live = stage_job_enabled)');
    const readme = readFileSync(join(root, 'supabase/README.md'), 'utf8');
    expect(readme).toContain('### Flag order (v7.5.1)');
    expect(readme).toContain('recycle_bin_client_live = true');
    const config = readFileSync(join(root, 'src/lib/product-config.ts'), 'utf8');
    expect(config).toContain('recycle_bin_client_live');
  });

  test('the client bin flag is still off at launch (the stage job is off too)', () => {
    expect(PRODUCT_CONFIG.recycleBinEnabled).toBe(false);
  });
});
