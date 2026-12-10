-- Rolls back 20261212130000_stage_job.sql.
-- Unschedules wipe-stage-job and wipe-silver-tune, drops the job functions, the photo_private job
-- columns (bar check, silver time, bin warning, the expiry queue) and stage_job_enabled, and puts
-- back the owner_notices kinds from 20261211130000_reactions.sql.
-- Aborts while photos are queued for expiry or stage-job notices exist, because that state would be
-- lost. To roll back anyway, run in the same session first:
--   set wipe.rollback_force = 'on';
-- With the override, existing stage-job notices are kept and the kinds check is added NOT VALID.
-- Deletes no row. Not applied by the app.

begin;

do $$
begin
  if coalesce(current_setting('wipe.rollback_force', true), '') <> 'on' then
    if exists (select 1 from public.photo_private where expire_reason is not null) then
      raise exception 'stage_queue_remain: photos are queued for expiry. Set wipe.rollback_force = on to roll back anyway.';
    end if;
    if exists (
      select 1 from public.owner_notices
      where kind in ('bin_entered', 'bin_6h', 'bin_returned', 'bin_returned_rescuer', 'danger_started')
    ) then
      raise exception 'stage_notices_remain: stage-job notices exist. Set wipe.rollback_force = on to roll back anyway.';
    end if;
  end if;
end;
$$;

do $cron$
begin
  if to_regnamespace('cron') is not null then
    if exists (select 1 from cron.job where jobname = 'wipe-stage-job') then
      perform cron.unschedule('wipe-stage-job');
    end if;
    if exists (select 1 from cron.job where jobname = 'wipe-silver-tune') then
      perform cron.unschedule('wipe-silver-tune');
    end if;
  end if;
end;
$cron$;

drop function if exists private.tune_silver_factor(timestamptz);
drop function if exists private.run_stage_job(timestamptz);
drop function if exists private.stage_queue_expiry(uuid, text, timestamptz);

alter table public.owner_notices drop constraint if exists owner_notices_kind_known;
do $$
begin
  if exists (
    select 1 from public.owner_notices
    where kind in ('bin_entered', 'bin_6h', 'bin_returned', 'bin_returned_rescuer', 'danger_started')
  ) then
    alter table public.owner_notices add constraint owner_notices_kind_known
      check (kind in ('photo_hidden', 'photo_restored', 'wow_received', 'wow_unlocked', 'reaction_digest')) not valid;
  else
    alter table public.owner_notices add constraint owner_notices_kind_known
      check (kind in ('photo_hidden', 'photo_restored', 'wow_received', 'wow_unlocked', 'reaction_digest'));
  end if;
end;
$$;

drop index if exists public.photo_private_expire_due_idx;
alter table public.photo_private drop constraint if exists photo_private_stage_job_values;
alter table public.photo_private drop column if exists expire_due_at;
alter table public.photo_private drop column if exists expire_reason;
alter table public.photo_private drop column if exists bin_warned_at;
alter table public.photo_private drop column if exists silver_reached_at;
alter table public.photo_private drop column if exists bar_outcome;
alter table public.photo_private drop column if exists bar_checked_at;

-- product_rules() returns the table row type: re-create it after the column goes.
alter table public.product_config drop column if exists stage_job_enabled;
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

commit;
