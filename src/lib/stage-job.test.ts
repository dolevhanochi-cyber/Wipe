// @ts-nocheck
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '../..');
const read = (p) => readFileSync(join(root, p), 'utf8');

describe('stage job (feature 4)', () => {
  test('the database checks pass in PGlite', () => {
    const output = execFileSync(process.execPath, ['supabase/tests/stage-job.mjs'], {
      cwd: root,
      encoding: 'utf8',
      timeout: 120000,
    });
    expect(output).toContain('STAGE JOB OK');
    expect(output).not.toMatch(/^FAIL /m);
  }, 120000);

  test('the job file never deletes; the deleting half is separate and off', () => {
    const job = read('supabase/migrations/20261212130000_stage_job.sql');
    const code = job.replace(/--.*$/gm, '');
    expect(code).not.toMatch(/\bdelete\s+from\b/i);
    expect(code).not.toMatch(/deleted_at\s*=/i);
    expect(code).not.toMatch(/storage\.objects/i);
    expect(job).toContain('stage_job_enabled boolean not null default false');
    // מגן I-3: every job entry point refuses a user, admin or anon JWT.
    expect(job.match(/perform private\.require_job_context\(\);/g)).toHaveLength(2);
    expect(read('supabase/migrations/20261212140000_stage_expiry.sql')).toContain('perform private.require_job_context();');
    expect(read('supabase/migrations/20261212150000_weekly_stars.sql')).toContain('perform private.require_job_context();');
    const expiry = read('supabase/migrations/20261212140000_stage_expiry.sql');
    expect(expiry).toContain('stage_expiry_enabled boolean not null default false');
    expect(expiry.replace(/--.*$/gm, '')).not.toMatch(/\bdelete\s+from\b/i);
    expect(existsSync(join(root, 'supabase/rollback/20261212130000_stage_job.down.sql'))).toBe(true);
    expect(existsSync(join(root, 'supabase/rollback/20261212140000_stage_expiry.down.sql'))).toBe(true);
  });

  test('v7.8a: applying the migrations schedules nothing; private.schedule_db_jobs() does it explicitly', () => {
    for (const file of ['20261212130000_stage_job.sql', '20261212140000_stage_expiry.sql']) {
      expect(read(`supabase/migrations/${file}`).replace(/--.*$/gm, '')).not.toMatch(/cron\.schedule|create extension/i);
    }
    const explicit = read('supabase/migrations/20261218110000_db_jobs_schedule_explicit.sql');
    expect(explicit).toContain("cron.schedule('wipe-stage-job', '*/5 * * * *'");
    expect(explicit).toContain("cron.schedule('wipe-stage-expiry', '*/5 * * * *'");
  });
});
