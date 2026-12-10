-- v7.5.3 מגן L-30, L-33: a place for operational alerts and two alerts built on it. Not applied by the app.
-- Rollback: supabase/rollback/20261215130000_ops_alerts.down.sql.
--
-- private.ops_alerts holds one OPEN alert per kind (partial unique index). Nothing is sent anywhere: an alert
-- is a row that a human or a dashboard reads with public.ops_alerts_open() (service context only).
--
-- L-30  pg_net missing. private.call_edge_function (L-26) silently returned null when pg_net or Vault was
--       missing. Now, when a scheduled call is wanted (its feature flag is on) and pg_net (net.http_post)
--       is not installed, it records the alert 'pg_net_missing'. It does NOT install pg_net: only Dolev can
--       approve that. When pg_net is present the open alert is resolved. Missing Vault secrets are recorded
--       as 'cron_secrets_missing' the same way.
-- L-33  stuck queue. A queued account whose files could not be removed after 10 attempts is "stuck" and is
--       never handed out again. private.check_account_file_purge_alerts() records 'account_file_purge_stuck'
--       while at least one such account exists and resolves it when none does. It is called from the
--       scheduled purge call, so it runs whenever the cron job runs (the alert is recorded even while the
--       flags are off, because a stuck account is a problem either way).
-- No flag is turned on and nothing is scheduled by this migration.

begin;

create schema if not exists private;

create table if not exists private.ops_alerts (
  id bigint generated always as identity primary key,
  kind text not null,
  detail text,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  seen_count integer not null default 1,
  resolved_at timestamptz,
  constraint ops_alerts_kind_known check (kind in ('pg_net_missing', 'cron_secrets_missing', 'account_file_purge_stuck'))
);
create unique index if not exists ops_alerts_open_kind_idx on private.ops_alerts (kind) where resolved_at is null;
alter table private.ops_alerts enable row level security;
alter table private.ops_alerts force row level security;
revoke all on table private.ops_alerts from public, anon, authenticated;

create or replace function private.raise_ops_alert(alert_kind text, alert_detail text default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  insert into private.ops_alerts (kind, detail)
  values (alert_kind, left(alert_detail, 200))
  on conflict (kind) where resolved_at is null
  do update set last_seen_at = now(), seen_count = private.ops_alerts.seen_count + 1, detail = excluded.detail;
end;
$$;

create or replace function private.resolve_ops_alert(alert_kind text)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update private.ops_alerts set resolved_at = now() where kind = alert_kind and resolved_at is null;
$$;

-- Open alerts, counts only for a human or a dashboard.
create or replace function public.ops_alerts_open()
returns table (kind text, detail text, first_seen_at timestamptz, last_seen_at timestamptz, seen_count integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_job_context();
  return query
  select a.kind, a.detail, a.first_seen_at, a.last_seen_at, a.seen_count
  from private.ops_alerts as a
  where a.resolved_at is null
  order by a.first_seen_at;
end;
$$;

-- L-33
create or replace function private.check_account_file_purge_alerts()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  stuck integer;
begin
  select count(*)::integer into stuck
  from private.account_file_purge_queue
  where done_at is null and attempts >= 10;
  if stuck > 0 then
    perform private.raise_ops_alert('account_file_purge_stuck', stuck || ' account(s) failed 10 times');
  else
    perform private.resolve_ops_alert('account_file_purge_stuck');
  end if;
  return stuck;
end;
$$;

-- L-30: same body as 20261214120000_cron_secret_invocations.sql, plus the alerts.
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
  if to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then
    perform private.raise_ops_alert('pg_net_missing', 'net.http_post is not available; pg_net is not installed');
    return null;
  end if;
  perform private.resolve_ops_alert('pg_net_missing');
  if to_regclass('vault.decrypted_secrets') is null then
    perform private.raise_ops_alert('cron_secrets_missing', 'vault.decrypted_secrets is not available');
    return null;
  end if;
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'wipe_cron_secret' limit 1;
  select decrypted_secret into base from vault.decrypted_secrets where name = 'wipe_functions_base_url' limit 1;
  if secret is null or length(secret) < 32 or base is null or base !~ '^https://[a-z0-9.-]+/functions/v1/?$' then
    perform private.raise_ops_alert('cron_secrets_missing', 'wipe_cron_secret or wipe_functions_base_url is missing or invalid');
    return null;
  end if;
  perform private.resolve_ops_alert('cron_secrets_missing');
  return net.http_post(
    url := rtrim(base, '/') || '/' || function_name,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', secret),
    timeout_milliseconds := 20000
  );
end;
$$;

-- The scheduled purge call also checks for stuck accounts (L-33). Same flag rule as L-32 (only the file flag).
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
  perform private.check_account_file_purge_alerts();
  select * into rules from public.product_config where id;
  if rules.account_file_purge_enabled is not true then
    return null;
  end if;
  return private.call_edge_function('purge-account-files');
end;
$$;

revoke all on function private.raise_ops_alert(text, text) from public, anon, authenticated, service_role;
revoke all on function private.resolve_ops_alert(text) from public, anon, authenticated, service_role;
revoke all on function private.check_account_file_purge_alerts() from public, anon, authenticated, service_role;
revoke all on function private.call_edge_function(text) from public, anon, authenticated, service_role;
revoke all on function private.run_account_file_purge_call() from public, anon, authenticated, service_role;
revoke all on function public.ops_alerts_open() from public, anon, authenticated;
grant execute on function public.ops_alerts_open() to service_role;

commit;
