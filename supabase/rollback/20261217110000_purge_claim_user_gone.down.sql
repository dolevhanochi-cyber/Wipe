-- Rolls back 20261217110000_purge_claim_user_gone.sql: account_file_purge_claim() as in
-- 20261215120000_file_purge_claim_flag.sql (without the auth.users check). Deletes nothing.
-- Not applied by the app.

begin;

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

revoke all on function public.account_file_purge_claim(integer) from public, anon, authenticated;
grant execute on function public.account_file_purge_claim(integer) to service_role;

commit;
