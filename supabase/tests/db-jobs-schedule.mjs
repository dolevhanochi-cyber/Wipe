// v7.8a item 4: the four never-applied job migrations schedule nothing on apply; private.schedule_db_jobs() does.
// pg_cron is stubbed (schema cron with job / schedule / unschedule). Nothing here touches a real project.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { setup } from './social-harness.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const { db, check, as, su, user, done } = await setup();
const read = (dir, name) => fs.readFileSync(path.join(here, '..', dir, name), 'utf8');
const FOUR = [
  '20261212120000_adjustable_thresholds.sql',
  '20261212130000_stage_job.sql',
  '20261212140000_stage_expiry.sql',
  '20261212150000_weekly_stars.sql',
];
const JOBS = ['wipe-active-voters', 'wipe-silver-tune', 'wipe-stage-expiry', 'wipe-stage-job', 'wipe-weekly-stars'];

for (const file of FOUR) {
  const code = read('migrations', file).replace(/--.*$/gm, '');
  check(`${file} has no cron.schedule and no create extension`, !/cron\.schedule|create extension/i.test(code));
}
check('after every migration there is no cron schema', (await su(`select to_regnamespace('cron') as ns`)).rows[0].ns === null);

const missing = await su(`select private.schedule_db_jobs()`);
check('without pg_cron the explicit step refuses', /pg_cron_missing/.test(missing.error || ''), missing.error || 'ran');
check('unschedule without pg_cron is a no-op', (await su(`select private.unschedule_db_jobs() as n`)).rows?.[0]?.n === 0);

await db.exec(`reset role;
  create schema cron;
  create table cron.job (jobid bigint generated always as identity primary key, jobname text unique, schedule text, command text);
  create function cron.schedule(job_name text, sched text, cmd text) returns bigint language sql as $$
    insert into cron.job (jobname, schedule, command) values (job_name, sched, cmd) returning jobid $$;
  create function cron.unschedule(job_name text) returns boolean language sql as $$
    delete from cron.job where jobname = job_name returning true $$;`);
await db.exec(read('migrations', '20261218110000_db_jobs_schedule_explicit.sql'));
check('re-applying the explicit migration with pg_cron present schedules nothing', (await su(`select count(*)::int as n from cron.job`)).rows[0].n === 0);

const probe = await user('jobs_probe');
check('a signed-in user cannot schedule', Boolean((await as(probe, `select private.schedule_db_jobs()`)).error));
check('anon cannot schedule', Boolean((await as(null, `select private.schedule_db_jobs()`)).error));
const priv = (await su(`select has_function_privilege('service_role','private.schedule_db_jobs()','execute') as s,
  has_function_privilege('authenticated','private.schedule_db_jobs()','execute') as a`)).rows[0];
check('no API role may execute it', priv.s === false && priv.a === false, JSON.stringify(priv));

const sched = await su(`select private.schedule_db_jobs() as names`);
const jobs = (await su(`select jobname, schedule, command from cron.job order by jobname`)).rows;
const byName = Object.fromEntries(jobs.map((j) => [j.jobname, j]));
check('the explicit step schedules exactly the five jobs', !sched.error && jobs.map((j) => j.jobname).join() === JOBS.join(), JSON.stringify({ sched, jobs }));
check('with the schedules the files used to have',
  byName['wipe-active-voters']?.schedule === '7 * * * *' && byName['wipe-active-voters'].command.includes('refresh_active_voters(false)')
  && byName['wipe-stage-job']?.schedule === '*/5 * * * *' && byName['wipe-stage-job'].command.includes('run_stage_job(now())')
  && byName['wipe-silver-tune']?.schedule === '30 2 * * 0' && byName['wipe-silver-tune'].command.includes('tune_silver_factor(now())')
  && byName['wipe-stage-expiry']?.schedule === '*/5 * * * *' && byName['wipe-stage-expiry'].command.includes('run_stage_expiry(now())')
  && byName['wipe-weekly-stars']?.schedule === '7 * * * *' && byName['wipe-weekly-stars'].command.includes('close_weekly_stars(now())'),
  JSON.stringify(jobs));
await su(`select private.schedule_db_jobs()`);
check('running it twice keeps five jobs (idempotent)', (await su(`select count(*)::int as n from cron.job`)).rows[0].n === 5);
await su(`select private.schedule_edge_function_jobs()`);
const removed = (await su(`select private.unschedule_db_jobs() as n`)).rows[0].n;
const left = (await su(`select jobname from cron.job order by jobname`)).rows.map((r) => r.jobname);
check('unschedule removes only its five jobs', removed === 5 && left.join() === 'wipe-account-file-purge,wipe-quarantine-photos', JSON.stringify({ removed, left }));

await db.exec(read('rollback', '20261218110000_db_jobs_schedule_explicit.down.sql'));
const gone = (await su(`select to_regprocedure('private.schedule_db_jobs()') as a, to_regprocedure('private.unschedule_db_jobs()') as b`)).rows[0];
check('rollback drops both functions', gone.a === null && gone.b === null, JSON.stringify(gone));

done('DB JOBS SCHEDULE OK');
