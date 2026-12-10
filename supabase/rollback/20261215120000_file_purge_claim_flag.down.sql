-- Rolls back 20261215120000_file_purge_claim_flag.sql (מגן L-32): restores account_file_purge_enabled(),
-- account_file_purge_claim() and private.run_account_file_purge_call() as they were in
-- 20261214110000_account_file_purge.sql and 20261214120000_cron_secret_invocations.sql (both flags required).
-- It deletes no data. Not applied by the app.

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
  return rules.account_purge_enabled is true and rules.account_file_purge_enabled is true;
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
  if rules.account_purge_enabled is not true or rules.account_file_purge_enabled is not true then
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
  if rules.account_purge_enabled is not true or rules.account_file_purge_enabled is not true then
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
