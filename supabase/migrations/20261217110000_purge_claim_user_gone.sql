-- v7.7 (בודק r24 note 1): the account file purge claim also checks that the account is really gone.
-- Not applied by the app. Rollback: supabase/rollback/20261217110000_purge_claim_user_gone.down.sql.
--
-- account_file_purge_claim() handed out every open queue row. A row whose user still exists in auth.users
-- (an account restored after it was queued, or a row queued by mistake) would have had its files removed.
-- Now such a row is skipped: it stays queued, unclaimed, and is not counted as an attempt. Everything else
-- (the flag, the job context, the 10 attempt limit, the 15 minute claim lease) is the same as in
-- 20261215120000_file_purge_claim_flag.sql. No flag is changed, nothing is scheduled.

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
      -- בודק r24 (1): never hand out an account that still exists (restored, or queued by mistake).
      and not exists (select 1 from auth.users as account where account.id = open.user_id)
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
