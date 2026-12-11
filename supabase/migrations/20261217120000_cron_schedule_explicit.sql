-- v7.7 (בודק r24 note 3): scheduling the Edge Function calls is a separate, explicit step.
-- Not applied by the app. Rollback: supabase/rollback/20261217120000_cron_schedule_explicit.down.sql.
--
-- 20261214120000_cron_secret_invocations.sql no longer schedules anything when it is applied. Applying THIS
-- file schedules nothing either: it only adds two functions that a person runs by hand, after Dolev
-- approves (Vault setup done, functions deployed, pg_cron enabled in the dashboard):
--   select private.schedule_edge_function_jobs();    -- wipe-quarantine-photos */5, wipe-account-file-purge */10
--   select private.unschedule_edge_function_jobs();  -- removes both (no other job is touched)
-- Neither installs pg_cron: if it is not installed, schedule_ raises 'pg_cron_missing'.
-- Both need the job context (SQL editor / migrations; never a client JWT) and are revoked from every API role.
-- The jobs only make a call while their feature flag is on (run_quarantine_photos_call /
-- run_account_file_purge_call check it), so scheduling is not the same as turning anything on.
-- If an older copy of 20261214120000 already scheduled the jobs somewhere, this file leaves them as they are.

begin;

do $$
begin
  if to_regprocedure('private.run_quarantine_photos_call()') is null
     or to_regprocedure('private.run_account_file_purge_call()') is null then
    raise exception 'apply 20261214120000_cron_secret_invocations.sql first';
  end if;
end;
$$;

create or replace function private.schedule_edge_function_jobs()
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
  perform private.unschedule_edge_function_jobs();
  perform cron.schedule('wipe-quarantine-photos', '*/5 * * * *', $job$select private.run_quarantine_photos_call()$job$);
  perform cron.schedule('wipe-account-file-purge', '*/10 * * * *', $job$select private.run_account_file_purge_call()$job$);
  return array['wipe-quarantine-photos', 'wipe-account-file-purge'];
end;
$$;

create or replace function private.unschedule_edge_function_jobs()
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
  foreach wanted in array array['wipe-quarantine-photos', 'wipe-account-file-purge'] loop
    if exists (select 1 from cron.job as j where j.jobname = wanted) then
      perform cron.unschedule(wanted);
      removed := removed + 1;
    end if;
  end loop;
  return removed;
end;
$$;

revoke all on function private.schedule_edge_function_jobs() from public, anon, authenticated, service_role;
revoke all on function private.unschedule_edge_function_jobs() from public, anon, authenticated, service_role;

commit;
