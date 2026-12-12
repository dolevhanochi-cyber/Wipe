-- v7.8a (מגן I-15): an operational alert for any account file purge queue row that has been open
-- (done_at is null) for more than 7 days, whether it is still waiting, claimed or stuck.
-- Not applied by the app. Rollback: supabase/rollback/20261218140000_queue_open_too_long_alert.down.sql.
--
-- private.account_file_purge_queue is the only queue in the schema. The check rides on the existing
-- private.check_account_file_purge_alerts() (L-33), which the scheduled purge call runs, so it runs only
-- when Dolev schedules the jobs explicitly; nothing is scheduled here. Same body as
-- 20261215130000_ops_alerts.sql plus the new kind 'account_file_purge_queue_old': raised while at least
-- one open row is older than 7 days (the detail has the count and the oldest queued_at), resolved when
-- none is. Admins read it through public.admin_ops_alerts() (I-10). No flag is changed.

begin;

alter table private.ops_alerts drop constraint if exists ops_alerts_kind_known;
alter table private.ops_alerts add constraint ops_alerts_kind_known
  check (kind in ('pg_net_missing', 'cron_secrets_missing', 'account_file_purge_stuck', 'account_file_purge_queue_old'));

create or replace function private.check_account_file_purge_alerts()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  stuck integer;
  old_open integer;
  oldest timestamptz;
begin
  select count(*)::integer into stuck
  from private.account_file_purge_queue
  where done_at is null and attempts >= 10;
  if stuck > 0 then
    perform private.raise_ops_alert('account_file_purge_stuck', stuck || ' account(s) failed 10 times');
  else
    perform private.resolve_ops_alert('account_file_purge_stuck');
  end if;

  -- I-15
  select count(*)::integer, min(queued_at) into old_open, oldest
  from private.account_file_purge_queue
  where done_at is null and queued_at < now() - interval '7 days';
  if old_open > 0 then
    perform private.raise_ops_alert(
      'account_file_purge_queue_old',
      old_open || ' queue row(s) open for more than 7 days; oldest queued ' || to_char(oldest at time zone 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC'
    );
  else
    perform private.resolve_ops_alert('account_file_purge_queue_old');
  end if;
  return stuck;
end;
$$;

revoke all on function private.check_account_file_purge_alerts() from public, anon, authenticated, service_role;

commit;
