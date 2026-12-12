-- v7.8a item 4: the five database jobs are scheduled by an explicit, hand-run step, like r24-3.
-- Not applied by the app. Rollback: supabase/rollback/20261218110000_db_jobs_schedule_explicit.down.sql.
--
-- 20261212120000_adjustable_thresholds, 20261212130000_stage_job, 20261212140000_stage_expiry and
-- 20261212150000_weekly_stars were never applied (checked with list_migrations, 12.12.2026), so they were edited
-- in place: applying them schedules nothing and installs no extension. Applying THIS file schedules nothing
-- either. After Dolev approves (pg_cron enabled in the dashboard), a person runs:
--   select private.schedule_db_jobs();    -- wipe-active-voters, wipe-stage-job, wipe-silver-tune,
--                                          -- wipe-stage-expiry, wipe-weekly-stars
--   select private.unschedule_db_jobs();  -- removes those five (no other job is touched)
-- Neither installs pg_cron: without it, schedule_ raises 'pg_cron_missing'. Both need the job context (SQL editor /
-- migrations; never a client JWT) and are revoked from every API role. Each job checks its own flag
-- (stage_job_enabled, stage_expiry, weekly stars ...), so scheduling is not the same as turning anything on.
-- If an older copy of one of the four files already scheduled a job somewhere, this file leaves it as it is.

begin;

do $$
begin
  if to_regprocedure('private.refresh_active_voters(boolean,timestamptz)') is null
     or to_regprocedure('private.run_stage_job(timestamptz)') is null
     or to_regprocedure('private.tune_silver_factor(timestamptz)') is null
     or to_regprocedure('private.run_stage_expiry(timestamptz)') is null
     or to_regprocedure('private.close_weekly_stars(timestamptz)') is null then
    raise exception 'apply 20261212120000 .. 20261212150000 first';
  end if;
end;
$$;

create or replace function private.unschedule_db_jobs()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  removed integer := 0;
  wanted text;
begin
  perform private.require_job_context();
  if to_regclass('cron.job') is null then
    return 0;
  end if;
  foreach wanted in array array['wipe-active-voters', 'wipe-stage-job', 'wipe-silver-tune', 'wipe-stage-expiry', 'wipe-weekly-stars'] loop
    if exists (select 1 from cron.job as j where j.jobname = wanted) then
      perform cron.unschedule(wanted);
      removed := removed + 1;
    end if;
  end loop;
  return removed;
end;
$$;

create or replace function private.schedule_db_jobs()
returns text[]
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.require_job_context();
  if to_regprocedure('cron.schedule(text,text,text)') is null then
    raise exception 'pg_cron_missing: enable pg_cron first (needs Dolev''s approval); nothing was scheduled';
  end if;
  perform private.unschedule_db_jobs();
  -- Hourly; the function recomputes once per Israel day at or after 04:00 (DST safe).
  perform cron.schedule('wipe-active-voters', '7 * * * *', $job$select private.refresh_active_voters(false)$job$);
  -- Does nothing while stage_job_enabled is false.
  perform cron.schedule('wipe-stage-job', '*/5 * * * *', $job$select private.run_stage_job(now())$job$);
  -- Sunday 02:30 UTC is 04:30 Israel in winter.
  perform cron.schedule('wipe-silver-tune', '30 2 * * 0', $job$select private.tune_silver_factor(now())$job$);
  perform cron.schedule('wipe-stage-expiry', '*/5 * * * *', $job$select private.run_stage_expiry(now())$job$);
  -- Hourly at minute 7: archives the week that just ended (once).
  perform cron.schedule('wipe-weekly-stars', '7 * * * *', $job$select private.close_weekly_stars(now())$job$);
  return array['wipe-active-voters', 'wipe-stage-job', 'wipe-silver-tune', 'wipe-stage-expiry', 'wipe-weekly-stars'];
end;
$$;

revoke all on function private.schedule_db_jobs() from public, anon, authenticated, service_role;
revoke all on function private.unschedule_db_jobs() from public, anon, authenticated, service_role;

commit;
