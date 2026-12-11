-- מגן L-26: scheduled Edge Function calls authenticate with a CRON_SECRET kept in Supabase Vault,
-- never with the service role key. Not applied by the app.
-- Rollback: supabase/rollback/20261214120000_cron_secret_invocations.down.sql.
--
-- What this adds (all inert until Dolev does the one-time Vault setup AND turns the feature flags on):
--   private.call_edge_function(name)        the only place that makes the HTTP call (pg_net). It reads two
--                                           Vault secrets at call time: wipe_cron_secret and
--                                           wipe_functions_base_url. It sends the header x-cron-secret.
--                                           Only the functions quarantine-photos and purge-account-files can
--                                           be named. Nothing is called if Vault, pg_net or a secret is
--                                           missing (it returns null, it never falls back to another key).
--   private.run_quarantine_photos_call()    calls quarantine-photos only while photo_quarantine_enabled.
--   private.run_account_file_purge_call()   calls purge-account-files only while account_purge_enabled AND
--                                           account_file_purge_enabled.
--   (v7.7) NO pg_cron job is scheduled here; scheduling is the explicit step
--   private.schedule_edge_function_jobs() (20261217120000_cron_schedule_explicit.sql).
-- The service role key is never stored in the database, in Vault or in a cron command. The Edge Functions
-- use the key Supabase injects into them for Storage access only.
-- purge_expired_accounts() itself is NOT scheduled here (Dolev has not approved turning deletion on).

begin;

do $$
begin
  if to_regprocedure('private.require_job_context()') is null then
    raise exception 'apply 20261212130000_stage_job.sql first';
  end if;
  if to_regprocedure('public.account_file_purge_enabled()') is null then
    raise exception 'apply 20261214110000_account_file_purge.sql first';
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'product_config' and column_name = 'photo_quarantine_enabled') then
    raise exception 'apply 20261213110000_photo_quarantine.sql first';
  end if;
end;
$$;

create schema if not exists private;

create or replace function private.call_edge_function(function_name text)
returns bigint
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  secret text;
  base text;
begin
  perform private.require_job_context();
  if function_name is null or function_name not in ('quarantine-photos', 'purge-account-files') then
    raise exception 'unknown_function';
  end if;
  if to_regclass('vault.decrypted_secrets') is null
     or to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then
    return null;
  end if;
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'wipe_cron_secret' limit 1;
  select decrypted_secret into base from vault.decrypted_secrets where name = 'wipe_functions_base_url' limit 1;
  if secret is null or length(secret) < 32 or base is null or base !~ '^https://[a-z0-9.-]+/functions/v1/?$' then
    return null;
  end if;
  return net.http_post(
    url := rtrim(base, '/') || '/' || function_name,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', secret),
    timeout_milliseconds := 20000
  );
end;
$$;

create or replace function private.run_quarantine_photos_call()
returns bigint
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  rules public.product_config;
begin
  perform private.require_job_context();
  select * into rules from public.product_config where id;
  if rules.photo_quarantine_enabled is not true then
    return null;
  end if;
  return private.call_edge_function('quarantine-photos');
end;
$$;

create or replace function private.run_account_file_purge_call()
returns bigint
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  rules public.product_config;
begin
  perform private.require_job_context();
  select * into rules from public.product_config where id;
  if rules.account_purge_enabled is not true or rules.account_file_purge_enabled is not true then
    return null;
  end if;
  return private.call_edge_function('purge-account-files');
end;
$$;

revoke all on function private.call_edge_function(text) from public, anon, authenticated, service_role;
revoke all on function private.run_quarantine_photos_call() from public, anon, authenticated, service_role;
revoke all on function private.run_account_file_purge_call() from public, anon, authenticated, service_role;

commit;

-- v7.7 (בודק r24 note 3): applying this file schedules NOTHING. The two jobs (wipe-quarantine-photos every
-- 5 minutes, wipe-account-file-purge every 10 minutes) are scheduled by a separate, explicit step:
-- `select private.schedule_edge_function_jobs();` from 20261217120000_cron_schedule_explicit.sql, run by
-- hand once Dolev approves (see supabase/README.md). This file has never been applied anywhere.
do $cron$
begin
  raise notice 'wipe-quarantine-photos and wipe-account-file-purge are not scheduled by this migration (explicit step: private.schedule_edge_function_jobs())';
end;
$cron$;
