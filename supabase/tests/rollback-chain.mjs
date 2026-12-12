import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const db = new PGlite();

await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text,
    raw_user_meta_data jsonb,
    email_confirmed_at timestamptz
  );
  create function auth.uid() returns uuid
  language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant usage on schema auth to anon, authenticated, service_role;
  create schema storage;
  create table storage.buckets (
    id text primary key,
    name text,
    public boolean,
    file_size_limit bigint,
    allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name text,
    owner uuid,
    unique (bucket_id, name)
  );
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[]
  language plpgsql as $$
  declare
    parts text[];
  begin
    parts := string_to_array(name, '/');
    return parts[1:array_length(parts, 1) - 1];
  end
  $$;
  grant usage on schema storage to anon, authenticated, service_role;
  grant all on storage.objects to anon, authenticated, service_role;
  grant usage on schema public to anon, authenticated, service_role;
  create function storage.protect_delete()
  returns trigger
  language plpgsql
  as $$
  begin
    raise exception 'protect_buckets_delete';
  end
  $$;
  create trigger protect_buckets_delete
    before delete on storage.buckets
    for each statement
    execute function storage.protect_delete();
`);

function files(dir) {
  return fs
    .readdirSync(path.join(root, dir))
    .filter((name) => name.endsWith('.sql'))
    .sort();
}

for (const name of files('migrations')) {
  try {
    await db.exec(fs.readFileSync(path.join(root, 'migrations', name), 'utf8'));
    console.log('APPLY', name);
  } catch (error) {
    console.error('APPLY FAIL', name, error instanceof Error ? error.message : error);
    process.exit(1);
  }
}

// Rollbacks run strictly newest first (the reverse of the apply order). מגן I-2: for v7.3 + v7.4
// that is 4, 3, 2, 1: 20261212110000_v73_security_fixes.down first (its guard and give_wow wrap
// depend on the bin columns), then recycle_bin, reactions, wow. Any later rollback (v7.5:
// weekly_stars, stage_expiry, stage_job, adjustable_thresholds) runs before those four.
const rollbacks = files('rollback').reverse();
const required = [
  '20261212110000_v73_security_fixes.down.sql',
  '20261211140000_recycle_bin.down.sql',
  '20261211130000_reactions.down.sql',
  '20261211120000_wow.down.sql',
];
const at = required.map((name) => rollbacks.indexOf(name));
if (at.some((i) => i < 0) || at.some((i, n) => n > 0 && i <= at[n - 1])) {
  console.error('ROLLBACK ORDER FAIL: expected', required.join(' → '), 'got positions', at.join(','));
  process.exit(1);
}
// v7.5 / v7.5.1 / v7.5.2: the newest runs first (L-26 cron_secret_invocations, M-10 account_file_purge,
// L-22 bin_job_together, M-9 quarantine, then the v7.5 four).
const newer = [
  '20261218140000_queue_open_too_long_alert.down.sql',
  '20261218130000_profile_bio.down.sql',
  '20261218120000_own_photo_delete.down.sql',
  '20261218110000_db_jobs_schedule_explicit.down.sql',
  '20261217150000_profile_reports.down.sql',
  '20261217140000_terms_consent.down.sql',
  '20261217130000_avatar_face.down.sql',
  '20261217120000_cron_schedule_explicit.down.sql',
  '20261217110000_purge_claim_user_gone.down.sql',
  '20261216130000_ops_alerts_admin.down.sql',
  '20261216120000_queue_retention_default.down.sql',
  '20261216110000_guard_counters_definer.down.sql',
  '20261215150000_private_schema_usage.down.sql',
  '20261215140000_queue_row_retention.down.sql',
  '20261215130000_ops_alerts.down.sql',
  '20261215120000_file_purge_claim_flag.down.sql',
  '20261215110000_staging_sweep_report.down.sql',
  '20261214120000_cron_secret_invocations.down.sql',
  '20261214110000_account_file_purge.down.sql',
  '20261213120000_bin_job_together.down.sql',
  '20261213110000_photo_quarantine.down.sql',
  '20261212150000_weekly_stars.down.sql',
  '20261212140000_stage_expiry.down.sql',
  '20261212130000_stage_job.down.sql',
  '20261212120000_adjustable_thresholds.down.sql',
];
if (JSON.stringify(rollbacks.slice(0, newer.length)) !== JSON.stringify(newer) || rollbacks.indexOf(required[0]) !== newer.length) {
  console.error('ROLLBACK ORDER FAIL: expected', newer.join(' → '), 'then v73_security_fixes first');
  process.exit(1);
}
console.log('ROLLBACK ORDER OK (v7.8a)', newer.map((name) => name.slice(15, -9)).join(' → '));
const laterFirst = rollbacks.filter((name) => name > '20261212110000_v73_security_fixes.down.sql');
if (laterFirst.some((name) => rollbacks.indexOf(name) > at[0])) {
  console.error('ROLLBACK ORDER FAIL: a later rollback runs after v73_security_fixes.down');
  process.exit(1);
}
console.log('ROLLBACK ORDER OK', required.map((name) => name.slice(15, -9)).join(' → '));
for (const name of rollbacks) {
  try {
    await db.exec(fs.readFileSync(path.join(root, 'rollback', name), 'utf8'));
    console.log('ROLLBACK', name);
  } catch (error) {
    console.error('ROLLBACK FAIL', name, error instanceof Error ? error.message : error);
    process.exit(1);
  }
}

// L-24: no rollback leaves the force on in the session (a plain session-level set is cleared too).
const forceLeft = await db.query(`select coalesce(current_setting('wipe.rollback_force', true), '') as v`);
if (!['', 'off'].includes(forceLeft.rows[0].v)) {
  console.error('ROLLBACK FAIL wipe.rollback_force leaked into the session:', forceLeft.rows[0].v);
  process.exit(1);
}

const gone = await db.query(
  `select to_regprocedure('public.viewer_is_admin()') as fn`,
);
if (gone.rows[0].fn) {
  console.error('ROLLBACK FAIL viewer_is_admin still exists');
  process.exit(1);
}

const privateSchema = await db.query(`select to_regnamespace('private') as ns`);
if (privateSchema.rows[0].ns) {
  console.error('ROLLBACK FAIL private schema still exists');
  process.exit(1);
}

console.log('CHAIN OK', files('migrations').length, 'migrations,', rollbacks.length, 'rollbacks');
await db.close();
