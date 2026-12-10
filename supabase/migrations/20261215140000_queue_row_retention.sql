-- v7.5.3 I-8: a retention period for FINISHED rows of private.account_file_purge_queue.
-- Not applied by the app. Rollback: supabase/rollback/20261215140000_queue_row_retention.down.sql.
--
-- product_config.account_file_purge_queue_retention_days (integer, NULL by default, CHECK >= 1).
-- NULL means keep forever: nothing is deleted. There is no default deletion and nothing is scheduled.
-- public.account_file_purge_queue_cleanup() deletes only rows that are DONE (done_at is not null) and whose
-- done_at is older than the retention. Open rows (waiting or stuck) are never deleted, whatever the value.
-- It is service context only (I-3) and has to be called by hand. Dolev decides the number.

begin;

alter table public.product_config add column if not exists account_file_purge_queue_retention_days integer;
alter table public.product_config drop constraint if exists product_config_queue_retention_sane;
alter table public.product_config add constraint product_config_queue_retention_sane
  check (account_file_purge_queue_retention_days is null or account_file_purge_queue_retention_days >= 1);

create or replace function public.product_rules()
returns public.product_config
language sql
stable
security definer
set search_path = ''
as $$
  select * from public.product_config where id;
$$;
revoke all on function public.product_rules() from public, anon;
grant execute on function public.product_rules() to authenticated;

create or replace function public.account_file_purge_queue_cleanup()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  days integer;
  removed integer := 0;
begin
  perform private.require_job_context();
  select account_file_purge_queue_retention_days into days from public.product_config where id;
  if days is null then
    return 0;
  end if;
  delete from private.account_file_purge_queue
  where done_at is not null
    and done_at < now() - make_interval(days => days);
  get diagnostics removed = row_count;
  return removed;
end;
$$;

revoke all on function public.account_file_purge_queue_cleanup() from public, anon, authenticated;
grant execute on function public.account_file_purge_queue_cleanup() to service_role;

commit;
