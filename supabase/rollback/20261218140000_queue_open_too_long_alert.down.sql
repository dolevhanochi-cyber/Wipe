-- Rolls back 20261218140000_queue_open_too_long_alert.sql (I-15): restores
-- private.check_account_file_purge_alerts() as in 20261215130000_ops_alerts.sql, deletes the
-- 'account_file_purge_queue_old' alert rows (operational notes, not user data; the queue itself is
-- untouched) and puts the old list of kinds back. Not applied by the app.

begin;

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

revoke all on function private.check_account_file_purge_alerts() from public, anon, authenticated, service_role;

delete from private.ops_alerts where kind = 'account_file_purge_queue_old';
alter table private.ops_alerts drop constraint if exists ops_alerts_kind_known;
alter table private.ops_alerts add constraint ops_alerts_kind_known
  check (kind in ('pg_net_missing', 'cron_secrets_missing', 'account_file_purge_stuck'));

commit;
