-- Rolls back 20261212140000_stage_expiry.sql.
-- Unschedules wipe-stage-expiry, drops run_stage_expiry, the expired_at column and the flag, and
-- puts back the owner_notices kinds from 20261212130000_stage_job.sql.
-- Photos it already soft-deleted stay deleted (rows are kept; nothing is restored or removed).
-- Aborts while bin_deleted / photo_deleted notices exist, unless in the same transaction (L-24, never at session level):
--   begin;
--   set local wipe.rollback_force = 'on';
--   -- then this file (its own begin only warns; its commit ends the transaction)
-- (then the kinds check is added NOT VALID and the notices are kept). Not applied by the app.

begin;

do $$
begin
  if coalesce(current_setting('wipe.rollback_force', true), '') <> 'on'
     and exists (select 1 from public.owner_notices where kind in ('bin_deleted', 'photo_deleted')) then
    raise exception 'expiry_notices_remain: expiry notices exist. Use set local wipe.rollback_force = on to roll back anyway.';
  end if;
end;
$$;

do $cron$
begin
  if to_regnamespace('cron') is not null then
    if exists (select 1 from cron.job where jobname = 'wipe-stage-expiry') then
      perform cron.unschedule('wipe-stage-expiry');
    end if;
  end if;
end;
$cron$;

drop function if exists private.run_stage_expiry(timestamptz);

alter table public.owner_notices drop constraint if exists owner_notices_kind_known;
do $$
begin
  if exists (select 1 from public.owner_notices where kind in ('bin_deleted', 'photo_deleted')) then
    alter table public.owner_notices add constraint owner_notices_kind_known check (kind in (
      'photo_hidden', 'photo_restored', 'wow_received', 'wow_unlocked', 'reaction_digest',
      'bin_entered', 'bin_6h', 'bin_returned', 'bin_returned_rescuer', 'danger_started'
    )) not valid;
  else
    alter table public.owner_notices add constraint owner_notices_kind_known check (kind in (
      'photo_hidden', 'photo_restored', 'wow_received', 'wow_unlocked', 'reaction_digest',
      'bin_entered', 'bin_6h', 'bin_returned', 'bin_returned_rescuer', 'danger_started'
    ));
  end if;
end;
$$;

alter table public.photo_private drop column if exists expired_at;
alter table public.product_config drop column if exists stage_expiry_enabled;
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
