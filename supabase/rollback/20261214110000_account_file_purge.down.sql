-- Rolls back 20261214110000_account_file_purge.sql (מגן M-10).
-- Restores purge_expired_accounts() as in 20261205130000_account_deletion.sql (no queue, no job-context
-- check), drops the file-purge RPCs, the queue, the two flags and the CHECK constraints.
-- Aborts while an account is still waiting for its files to be removed (the queue rows would be lost and
-- those files would stay behind as orphans), unless the force is set in the SAME transaction (L-24):
--   begin;
--   set local wipe.rollback_force = 'on';
--   -- then this file (its own begin only warns; its commit ends the transaction)
-- L-34 / L-35: it also refuses while account_purge_enabled or account_file_purge_enabled is on, and NO force
-- overrides that one (the L-24 wipe.rollback_force only overrides the pending-files check above). Reason: with
-- a flag on, accounts can still be purged; rolling back would put the old purge_expired_accounts() back (no
-- queue) and drop the queue, so accounts could be deleted with their files left behind. Turning both flags
-- off first is one cheap, deliberate update, so there is no case where overriding is the better choice.
-- It deletes no file, bucket or account. Run it BEFORE 20261213120000_bin_job_together.down.sql and AFTER
-- 20261214120000_cron_secret_invocations.down.sql (newest first). Not applied by the app.

begin;

do $$
begin
  if coalesce(current_setting('wipe.rollback_force', true), '') <> 'on'
     and to_regclass('private.account_file_purge_queue') is not null
     and exists (select 1 from private.account_file_purge_queue where done_at is null) then
    raise exception 'file_purge_pending: purged accounts still have files to remove. Use set local wipe.rollback_force = on to roll back anyway.';
  end if;
end;
$$;

do $$
begin
  -- L-35: deliberately NOT bypassed by wipe.rollback_force.
  if exists (
       select 1 from public.product_config
       where account_purge_enabled is true or account_file_purge_enabled is true
     ) then
    raise exception 'file_purge_flag_on: account_purge_enabled or account_file_purge_enabled is on. Turn both off first; no force overrides this.';
  end if;
end;
$$;

create or replace function public.purge_expired_accounts()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  rules public.product_config;
  removed integer := 0;
begin
  select * into rules from public.product_config where id;
  if rules.account_purge_enabled is not true then
    return 0;
  end if;

  delete from auth.users as account
  using public.profiles as person
  where person.id = account.id
    and person.deletion_requested_at is not null
    and person.deletion_requested_at < now() - make_interval(days => rules.account_delete_grace_days);

  get diagnostics removed = row_count;
  return removed;
end;
$$;
revoke all on function public.purge_expired_accounts() from public, anon, authenticated;

drop function if exists public.account_file_purge_status();
drop function if exists public.account_file_purge_failed(uuid, text);
drop function if exists public.account_file_purge_done(uuid, jsonb);
drop function if exists public.account_file_purge_claim(integer);
drop function if exists public.account_file_purge_enabled();
drop table if exists private.account_file_purge_queue;

alter table public.product_config drop constraint if exists product_config_purge_needs_file_purge;
alter table public.product_config drop constraint if exists product_config_quarantine_retention_sane;
alter table public.product_config drop column if exists quarantine_retention_days;
alter table public.product_config drop column if exists account_file_purge_enabled;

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

-- L-24: never leave the force on in the session, even if it was set without LOCAL.
select set_config('wipe.rollback_force', 'off', false);

commit;
