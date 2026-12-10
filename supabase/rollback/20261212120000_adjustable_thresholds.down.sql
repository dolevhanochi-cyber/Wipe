-- Rolls back 20261212120000_adjustable_thresholds.sql.
-- Unschedules the A refresh, restores photo_private_create and photo_should_open_grace, then drops
-- the locked thresholds (their values are lost), A, the voter-day log and the config columns.
-- Aborts while a live photo still has locked thresholds, because dropping them would switch that
-- photo to the fixed 100/300/1000 mid-life. To roll back anyway, run in the same transaction (L-24, never at session level):
--   begin;
--   set local wipe.rollback_force = 'on';
--   -- then this file (its own begin only warns; its commit ends the transaction)
-- Not applied by the app.

begin;

do $$
begin
  if coalesce(current_setting('wipe.rollback_force', true), '') <> 'on'
     and exists (
       select 1 from public.photos as photo
       join public.photo_private as hidden on hidden.photo_id = photo.id
       where photo.deleted_at is null and hidden.thresholds is not null
     ) then
    raise exception 'locked_thresholds_remain: live photos have locked thresholds. Use set local wipe.rollback_force = on to roll back anyway.';
  end if;
end;
$$;

do $cron$
begin
  -- Nested so cron.job is only planned where pg_cron exists.
  if to_regnamespace('cron') is not null then
    if exists (select 1 from cron.job where jobname = 'wipe-active-voters') then
      perform cron.unschedule('wipe-active-voters');
    end if;
  end if;
end;
$cron$;

create or replace function public.photo_private_create()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.photo_private (photo_id)
  values (new.id)
  on conflict (photo_id) do nothing;
  return new;
end;
$$;
revoke all on function public.photo_private_create() from public, anon, authenticated;

create or replace function public.photo_should_open_grace(photo uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.photos as item
    join public.photo_private as hidden on hidden.photo_id = item.id
    where item.id = photo
      and item.stage in ('new', 'silver')
      and hidden.downs_count > item.likes_count
      and hidden.downs_count >= coalesce(
        item.danger_min_downs,
        (select grace_min_downs from public.stage_rules())
      )
  );
$$;
revoke all on function public.photo_should_open_grace(uuid) from public, anon, authenticated;

drop function if exists public.upload_thresholds();
drop function if exists private.photo_thresholds(uuid);
drop function if exists private.legacy_thresholds(integer);
drop function if exists private.thresholds_for(numeric);
drop function if exists private.current_active_voters();
drop function if exists private.refresh_active_voters(boolean, timestamptz);
drop function if exists private.measure_active_voters(timestamptz);
drop function if exists private.round_clamp(numeric, integer, integer);
drop trigger if exists votes_mark_voter_day on public.votes;
drop function if exists private.votes_mark_voter_day();

-- QA round 21 (c): keep the locked thresholds in a private backup table before dropping the column,
-- so a re-apply of the migration can restore them. The backup is private (no client access) and is
-- removed by the re-apply after it restored the rows (L-29: see supabase/README.md, "Locked thresholds backup"
-- for when it is dropped and the manual cleanup). Nothing is deleted here.
create table if not exists public.locked_thresholds_backup (
  photo_id uuid primary key,
  thresholds jsonb not null,
  saved_at timestamptz not null default now()
);
revoke all on table public.locked_thresholds_backup from public, anon, authenticated;
alter table public.locked_thresholds_backup enable row level security;
-- מגן L-28: force it too, so even the table owner's own queries obey RLS (there is no policy: no client reads or writes it).
alter table public.locked_thresholds_backup force row level security;
insert into public.locked_thresholds_backup (photo_id, thresholds)
select hidden.photo_id, hidden.thresholds
from public.photo_private as hidden
where hidden.thresholds is not null
on conflict (photo_id) do update set thresholds = excluded.thresholds, saved_at = now();

alter table public.photo_private drop constraint if exists photo_private_thresholds_shape;
alter table public.photo_private drop column if exists thresholds;

drop table if exists private.threshold_log;
drop table if exists private.active_voters;
drop table if exists private.voter_days;

alter table public.product_config drop constraint if exists product_config_thresholds_sane;
alter table public.product_config
  drop column if exists launch_mode,
  drop column if exists active_voters_window_days,
  drop column if exists active_voters_recompute_hour,
  drop column if exists active_voters_timezone,
  drop column if exists silver_factor,
  drop column if exists silver_min,
  drop column if exists silver_max,
  drop column if exists bar_hours,
  drop column if exists bar_factor,
  drop column if exists bar_min,
  drop column if exists bar_max,
  drop column if exists gold_multiplier,
  drop column if exists gold_min,
  drop column if exists gold_max,
  drop column if exists star_multiplier,
  drop column if exists star_min,
  drop column if exists star_max,
  drop column if exists danger_window_hours,
  drop column if exists threshold_rounding,
  drop column if exists silver_factor_tune,
  drop column if exists tune_low_rate,
  drop column if exists tune_high_rate,
  drop column if exists silver_factor_low,
  drop column if exists silver_factor_high;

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
