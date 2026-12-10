-- v7.5.3 מגן L-32: picking jobs from the file-purge queue depends only on account_file_purge_enabled.
-- Not applied by the app. Rollback: supabase/rollback/20261215120000_file_purge_claim_flag.down.sql.
--
-- Before: account_file_purge_claim() and the gate account_file_purge_enabled() (and the cron wrapper
-- private.run_account_file_purge_call) required account_purge_enabled AND account_file_purge_enabled.
-- Now they require only account_file_purge_enabled. Reason: when account_purge_enabled is turned off, the
-- accounts that were already purged still have files waiting in the queue; the file removal must be able to
-- finish them. Turning account_file_purge_enabled off stops the file removal (claims return nothing).
--
-- purge_expired_accounts() is NOT changed: it still needs BOTH flags, so no account is purged (and queued)
-- while account_purge_enabled is off. The CHECK product_config_purge_needs_file_purge stays. All flags stay off.

begin;

create or replace function public.account_file_purge_enabled()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  rules public.product_config;
begin
  perform private.require_job_context();
  select * into rules from public.product_config where id;
  return rules.account_file_purge_enabled is true;
end;
$$;

create or replace function public.account_file_purge_claim(max_rows integer default 20)
returns table (user_id uuid, attempts integer)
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
    return;
  end if;
  return query
  update private.account_file_purge_queue as item
  set claimed_at = now(), attempts = item.attempts + 1
  where item.user_id in (
    select open.user_id
    from private.account_file_purge_queue as open
    where open.done_at is null
      and open.attempts < 10
      and (open.claimed_at is null or open.claimed_at < now() - interval '15 minutes')
    order by open.queued_at
    limit least(greatest(coalesce(max_rows, 20), 1), 100)
    for update skip locked
  )
  returning item.user_id, item.attempts;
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

revoke all on function public.account_file_purge_enabled() from public, anon, authenticated;
revoke all on function public.account_file_purge_claim(integer) from public, anon, authenticated;
revoke all on function private.run_account_file_purge_call() from public, anon, authenticated, service_role;
grant execute on function public.account_file_purge_enabled() to service_role;
grant execute on function public.account_file_purge_claim(integer) to service_role;

commit;
