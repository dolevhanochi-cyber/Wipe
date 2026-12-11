// v7.7 בודק r24 (3): applying the migrations schedules no job; scheduling is an explicit function call.
// pg_cron is stubbed (schema cron with job / schedule / unschedule). Nothing here touches a real project.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { setup } from './social-harness.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const { db, check, query, as, su, user, done } = await setup();

// Every migration is already applied by setup(); no cron schema exists, so nothing could be scheduled.
const noCron = (await su(`select to_regnamespace('cron') as ns`)).rows[0];
check('after every migration there is no cron schema (nothing installed or scheduled)', noCron.ns === null, JSON.stringify(noCron));

const missing = await su(`select private.schedule_edge_function_jobs()`);
check('without pg_cron the explicit step refuses and schedules nothing', /pg_cron_missing/.test(missing.error || ''), missing.error || 'ran');
const unNone = await su(`select private.unschedule_edge_function_jobs() as n`);
check('unschedule without pg_cron is a no-op', unNone.rows?.[0]?.n === 0, JSON.stringify(unNone));

// Stub pg_cron, then re-apply 20261214120000 on top: it must not schedule anything even with cron present.
await db.exec(`reset role;
  create schema cron;
  create table cron.job (jobid bigint generated always as identity primary key, jobname text unique, schedule text, command text);
  create function cron.schedule(job_name text, sched text, cmd text) returns bigint language sql as $$
    insert into cron.job (jobname, schedule, command) values (job_name, sched, cmd) returning jobid $$;
  create function cron.unschedule(job_name text) returns boolean language sql as $$
    delete from cron.job where jobname = job_name returning true $$;`);
await db.exec(fs.readFileSync(path.join(here, '..', 'migrations', '20261214120000_cron_secret_invocations.sql'), 'utf8'));
await db.exec(fs.readFileSync(path.join(here, '..', 'migrations', '20261217120000_cron_schedule_explicit.sql'), 'utf8'));
const afterApply = (await su(`select count(*)::int as n from cron.job`)).rows[0].n;
check('re-applying both migrations with pg_cron present schedules nothing', afterApply === 0, String(afterApply));

const asUser = await as(await user('cron_probe'), `select private.schedule_edge_function_jobs()`);
check('a signed-in user cannot schedule', Boolean(asUser.error), asUser.error || 'ran');
const asAnon = await as(null, `select private.schedule_edge_function_jobs()`);
check('anon cannot schedule', Boolean(asAnon.error), asAnon.error || 'ran');
const priv = (await su(`select has_function_privilege('service_role','private.schedule_edge_function_jobs()','execute') as s,
  has_function_privilege('authenticated','private.schedule_edge_function_jobs()','execute') as a`)).rows[0];
check('no API role may execute it', priv.s === false && priv.a === false, JSON.stringify(priv));

const sched = await su(`select private.schedule_edge_function_jobs() as names`);
const jobs = (await su(`select jobname, schedule, command from cron.job order by jobname`)).rows;
check('the explicit step schedules exactly the two jobs', !sched.error && jobs.length === 2
  && jobs[0].jobname === 'wipe-account-file-purge' && jobs[0].schedule === '*/10 * * * *' && jobs[0].command.includes('run_account_file_purge_call')
  && jobs[1].jobname === 'wipe-quarantine-photos' && jobs[1].schedule === '*/5 * * * *', JSON.stringify({ sched, jobs }));
await su(`select private.schedule_edge_function_jobs()`);
check('running it twice keeps two jobs (idempotent)', (await su(`select count(*)::int as n from cron.job`)).rows[0].n === 2);
await su(`select cron.schedule('other-job', '* * * * *', 'select 1')`);
const removed = (await su(`select private.unschedule_edge_function_jobs() as n`)).rows[0].n;
const left = (await su(`select jobname from cron.job`)).rows.map((r) => r.jobname);
check('unschedule removes only its two jobs', removed === 2 && left.length === 1 && left[0] === 'other-job', JSON.stringify({ removed, left }));

// the flags are still off: a scheduled call would do nothing
const flags = (await su(`select photo_quarantine_enabled as q, account_file_purge_enabled as f, account_purge_enabled as p from public.product_config`)).rows[0];
check('every related flag is still off', !flags.q && !flags.f && !flags.p, JSON.stringify(flags));

await db.exec(fs.readFileSync(path.join(here, '..', 'rollback', '20261217120000_cron_schedule_explicit.down.sql'), 'utf8'));
const gone = (await su(`select to_regprocedure('private.schedule_edge_function_jobs()') as a, to_regprocedure('private.unschedule_edge_function_jobs()') as b`)).rows[0];
check('rollback drops both functions', gone.a === null && gone.b === null, JSON.stringify(gone));

done('CRON SCHEDULE OK');
