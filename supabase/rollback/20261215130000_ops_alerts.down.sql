-- Rolls back 20261215130000_ops_alerts.sql (L-30, L-33): restores private.call_edge_function and
-- private.run_account_file_purge_call as they were before it (from 20261214120000 and 20261215120000), drops
-- the alert helpers, public.ops_alerts_open() and private.ops_alerts. Dropping the alerts table loses the
-- recorded alerts (they are operational notes, not user data). Not applied by the app.

begin;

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
  if rules.account_file_purge_enabled is not true then
    return null;
  end if;
  return private.call_edge_function('purge-account-files');
end;
$$;

drop function if exists public.ops_alerts_open();
drop function if exists private.check_account_file_purge_alerts();
drop function if exists private.raise_ops_alert(text, text);
drop function if exists private.resolve_ops_alert(text);
drop table if exists private.ops_alerts;

revoke all on function private.call_edge_function(text) from public, anon, authenticated, service_role;
revoke all on function private.run_account_file_purge_call() from public, anon, authenticated, service_role;

commit;
