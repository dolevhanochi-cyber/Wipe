-- Adjustable thresholds (decision 23, approved by Dolev 4.12.2026 22:00; spec section 3).
-- Not applied by the app. Rollback: supabase/rollback/20261212120000_adjustable_thresholds.down.sql.
-- Depends on 20261211140000_recycle_bin.sql (bin_return_* columns) and the wow migration.
--
-- A = active voters: distinct users who voted per day (Asia/Jerusalem), the mean of the last 7 days,
--     computed once a day at 04:00 Israel time and stored in private.active_voters (with a change log).
-- At upload S, B, R, gold, star and M are computed from the current A and locked onto the photo in
-- photo_private.thresholds (owner-only by RLS). They never change for that photo.
-- Rounding: each value rounds to an integer, 0.5 up, then clamps to its min and max.
--   S = clamp(round(silver_factor * A), 10, 100)
--   B = clamp(round(bar_factor * S), 3, 30)        (the 12-hour bar)
--   R = clamp(round(bin_return_factor * B), 3, 15) (likes to return from the bin)
--   gold = clamp(round(3 * S), 30, 300), star = clamp(round(10 * S), 150, 1000)
--   M = clamp(round(danger_min_factor * S), 5, 20) (decision 37, locked at upload per decision 50)
-- launch_mode = false sends every threshold to its maximum (100 / 30 / 15 / 300 / 1000, M 20).
-- A photo without locked thresholds (uploaded before this migration) reads the maxima, which are the
-- fixed numbers it was uploaded under. Existing rows are not rewritten.
-- The weekly silver_factor tuning is config only here (silver_factor_tune = false). Its weekly
-- function is in 20261212130000_stage_job.sql, also off.
-- pg_cron: the hourly refresh of A is scheduled at the end, only where pg_cron is available.

begin;

do $$
begin
  if to_regclass('public.product_config') is null
     or not exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'product_config' and column_name = 'bin_return_factor'
     ) then
    raise exception 'apply 20261211140000_recycle_bin.sql before 20261212120000_adjustable_thresholds.sql';
  end if;
end;
$$;

alter table public.product_config add column if not exists launch_mode boolean not null default true;
alter table public.product_config add column if not exists active_voters_window_days integer not null default 7;
alter table public.product_config add column if not exists active_voters_recompute_hour integer not null default 4;
alter table public.product_config add column if not exists active_voters_timezone text not null default 'Asia/Jerusalem';
alter table public.product_config add column if not exists silver_factor numeric not null default 0.2;
alter table public.product_config add column if not exists silver_min integer not null default 10;
alter table public.product_config add column if not exists silver_max integer not null default 100;
alter table public.product_config add column if not exists bar_hours integer not null default 12;
alter table public.product_config add column if not exists bar_factor numeric not null default 0.3;
alter table public.product_config add column if not exists bar_min integer not null default 3;
alter table public.product_config add column if not exists bar_max integer not null default 30;
alter table public.product_config add column if not exists gold_multiplier numeric not null default 3;
alter table public.product_config add column if not exists gold_min integer not null default 30;
alter table public.product_config add column if not exists gold_max integer not null default 300;
alter table public.product_config add column if not exists star_multiplier numeric not null default 10;
alter table public.product_config add column if not exists star_min integer not null default 150;
alter table public.product_config add column if not exists star_max integer not null default 1000;
alter table public.product_config add column if not exists danger_window_hours integer not null default 2;
alter table public.product_config add column if not exists threshold_rounding text not null default 'half_up_then_clamp';
alter table public.product_config add column if not exists silver_factor_tune boolean not null default false;
alter table public.product_config add column if not exists tune_low_rate numeric not null default 0.25;
alter table public.product_config add column if not exists tune_high_rate numeric not null default 0.6;
alter table public.product_config add column if not exists silver_factor_low numeric not null default 0.15;
alter table public.product_config add column if not exists silver_factor_high numeric not null default 0.25;

alter table public.product_config drop constraint if exists product_config_thresholds_sane;
alter table public.product_config add constraint product_config_thresholds_sane check (
  silver_min >= 1 and silver_min <= silver_max
  and bar_min >= 1 and bar_min <= bar_max
  and bin_return_min >= 1 and bin_return_min <= bin_return_max
  and gold_min <= gold_max and star_min <= star_max
  and danger_min_floor <= danger_min_cap
  and silver_factor > 0 and bar_factor > 0 and gold_multiplier > 0 and star_multiplier > 0
  and active_voters_window_days between 1 and 31
  and active_voters_recompute_hour between 0 and 23
  and bar_hours > 0 and danger_window_hours > 0
  and threshold_rounding = 'half_up_then_clamp'
);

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

-- One row per person per Israel day on which they voted. Feeds A. Wows do not count
-- (wow_counts_toward_active_voters = false).
create table if not exists private.voter_days (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  primary key (day, user_id)
);
revoke all on table private.voter_days from public, anon, authenticated;

create table if not exists private.active_voters (
  id boolean primary key default true check (id),
  value numeric not null check (value >= 0),
  window_days integer not null,
  computed_for date not null,
  computed_at timestamptz not null default now()
);
revoke all on table private.active_voters from public, anon, authenticated;

-- Config change log (A refreshes and silver_factor tuning).
create table if not exists private.threshold_log (
  id bigint generated always as identity primary key,
  changed_at timestamptz not null default now(),
  key text not null,
  old_value text,
  new_value text,
  reason text
);
revoke all on table private.threshold_log from public, anon, authenticated;

insert into private.voter_days (user_id, day)
select distinct vote.user_id, (vote.created_at at time zone 'Asia/Jerusalem')::date
from public.votes as vote
union
select distinct vote.user_id, (vote.updated_at at time zone 'Asia/Jerusalem')::date
from public.votes as vote
on conflict do nothing;

create or replace function private.votes_mark_voter_day()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  tz text;
begin
  select rules.active_voters_timezone into tz from public.product_config as rules where rules.id;
  insert into private.voter_days (user_id, day)
  values (new.user_id, (now() at time zone coalesce(tz, 'Asia/Jerusalem'))::date)
  on conflict do nothing;
  return new;
end;
$$;
revoke all on function private.votes_mark_voter_day() from public, anon, authenticated;

drop trigger if exists votes_mark_voter_day on public.votes;
create trigger votes_mark_voter_day
  after insert or update of value on public.votes
  for each row execute function private.votes_mark_voter_day();

-- 0.5 rounds up, then clamp.
create or replace function private.round_clamp(raw numeric, lo integer, hi integer)
returns integer
language sql
immutable
set search_path = ''
as $$
  select least(hi, greatest(lo, floor(coalesce(raw, 0) + 0.5)::integer));
$$;
revoke all on function private.round_clamp(numeric, integer, integer) from public, anon, authenticated;

-- The mean of distinct voters per day over the last window_days full days before as_of.
create or replace function private.measure_active_voters(as_of timestamptz)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  with rules as (
    select active_voters_window_days as days, active_voters_timezone as tz
    from public.product_config where id
  ), today as (
    select (as_of at time zone rules.tz)::date as day, rules.days from rules
  )
  select coalesce(count(voter.user_id)::numeric, 0) / today.days
  from today
  left join private.voter_days as voter
    on voter.day >= today.day - today.days and voter.day < today.day
  group by today.days;
$$;
revoke all on function private.measure_active_voters(timestamptz) from public, anon, authenticated;

-- Hourly by pg_cron. Recomputes once per Israel day, at or after 04:00. force = true always recomputes.
create or replace function private.refresh_active_voters(force boolean default false, as_of timestamptz default now())
returns numeric
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  rules public.product_config;
  local_now timestamp;
  current_row private.active_voters;
  fresh numeric;
begin
  select * into rules from public.product_config where id;
  local_now := as_of at time zone rules.active_voters_timezone;
  select * into current_row from private.active_voters where id;

  if not force then
    if extract(hour from local_now) < rules.active_voters_recompute_hour then
      return current_row.value;
    end if;
    if current_row.computed_for = local_now::date then
      return current_row.value;
    end if;
  end if;

  fresh := round(private.measure_active_voters(as_of), 2);
  insert into private.active_voters (id, value, window_days, computed_for, computed_at)
  values (true, fresh, rules.active_voters_window_days, local_now::date, as_of)
  on conflict (id) do update
    set value = excluded.value,
        window_days = excluded.window_days,
        computed_for = excluded.computed_for,
        computed_at = excluded.computed_at;

  if current_row.value is distinct from fresh then
    insert into private.threshold_log (changed_at, key, old_value, new_value, reason)
    values (as_of, 'active_voters', current_row.value::text, fresh::text, 'daily refresh');
  end if;
  return fresh;
end;
$$;
revoke all on function private.refresh_active_voters(boolean, timestamptz) from public, anon, authenticated;

-- A for an upload right now. If the daily value was never computed, it is computed once here.
create or replace function private.current_active_voters()
returns numeric
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  stored numeric;
begin
  select value into stored from private.active_voters where id;
  if stored is null then
    stored := private.refresh_active_voters(true);
  end if;
  return stored;
end;
$$;
revoke all on function private.current_active_voters() from public, anon, authenticated;

-- The thresholds for a given A, from product_config. jsonb so they can be locked onto a photo.
create or replace function private.thresholds_for(active numeric)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  rules public.product_config;
  s integer;
  b integer;
begin
  select * into rules from public.product_config where id;
  if not rules.launch_mode then
    return jsonb_build_object(
      'v', 1, 'launch_mode', false, 'a', active,
      's', rules.silver_max, 'b', rules.bar_max, 'r', rules.bin_return_max,
      'gold', rules.gold_max, 'star', rules.star_max, 'm', rules.danger_min_cap
    );
  end if;
  s := private.round_clamp(rules.silver_factor * coalesce(active, 0), rules.silver_min, rules.silver_max);
  b := private.round_clamp(rules.bar_factor * s, rules.bar_min, rules.bar_max);
  return jsonb_build_object(
    'v', 1, 'launch_mode', true, 'a', active, 'silver_factor', rules.silver_factor,
    's', s,
    'b', b,
    'r', private.round_clamp(rules.bin_return_factor * b, rules.bin_return_min, rules.bin_return_max),
    'gold', private.round_clamp(rules.gold_multiplier * s, rules.gold_min, rules.gold_max),
    'star', private.round_clamp(rules.star_multiplier * s, rules.star_min, rules.star_max),
    'm', private.round_clamp(rules.danger_min_factor * s, rules.danger_min_floor, rules.danger_min_cap)
  );
end;
$$;
revoke all on function private.thresholds_for(numeric) from public, anon, authenticated;

alter table public.photo_private add column if not exists thresholds jsonb;
alter table public.photo_private drop constraint if exists photo_private_thresholds_shape;
alter table public.photo_private add constraint photo_private_thresholds_shape check (
  thresholds is null or (
    jsonb_typeof(thresholds -> 's') = 'number' and jsonb_typeof(thresholds -> 'b') = 'number'
    and jsonb_typeof(thresholds -> 'r') = 'number' and jsonb_typeof(thresholds -> 'gold') = 'number'
    and jsonb_typeof(thresholds -> 'star') = 'number' and jsonb_typeof(thresholds -> 'm') = 'number'
  )
);

-- QA round 21 (c): if the rollback of this migration saved the locked thresholds, put them back
-- (only where the photo has none now), then drop the backup table.
do $$
begin
  if to_regclass('public.locked_thresholds_backup') is not null then
    update public.photo_private as hidden
    set thresholds = backup.thresholds
    from public.locked_thresholds_backup as backup
    where backup.photo_id = hidden.photo_id
      and hidden.thresholds is null;
    drop table public.locked_thresholds_backup;
  end if;
end;
$$;

-- Photos from before this migration: the maxima (the fixed numbers they were uploaded under).
-- M keeps the value already locked on photos.danger_min_downs (20).
create or replace function private.legacy_thresholds(legacy_m integer)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'v', 1, 'legacy', true,
    's', rules.silver_max, 'b', rules.bar_max, 'r', rules.bin_return_max,
    'gold', rules.gold_max, 'star', rules.star_max,
    'm', coalesce(legacy_m, rules.danger_min_cap)
  )
  from public.product_config as rules where rules.id;
$$;
revoke all on function private.legacy_thresholds(integer) from public, anon, authenticated;

-- The thresholds that apply to one photo: the locked ones, else the legacy maxima.
create or replace function private.photo_thresholds(target uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(hidden.thresholds, private.legacy_thresholds(photo.danger_min_downs))
  from public.photos as photo
  left join public.photo_private as hidden on hidden.photo_id = photo.id
  where photo.id = target;
$$;
revoke all on function private.photo_thresholds(uuid) from public, anon, authenticated;

-- Locks the thresholds at upload. Clients cannot write photo_private, so they cannot pick their own.
create or replace function public.photo_private_create()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.photo_private (photo_id, thresholds)
  values (new.id, private.thresholds_for(private.current_active_voters()))
  on conflict (photo_id) do nothing;
  return new;
end;
$$;
revoke all on function public.photo_private_create() from public, anon, authenticated;

-- The danger check reads the locked M (decision 37 and 50).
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
      and item.bin_entered_at is null
      and hidden.downs_count > item.likes_count
      and hidden.downs_count >= (private.photo_thresholds(item.id) ->> 'm')::integer
  );
$$;
revoke all on function public.photo_should_open_grace(uuid) from public, anon, authenticated;

-- For the "almost live" upload screen: the S and B (and gold, star) a photo uploaded now would lock.
-- R and M are not returned (R is owner-only per photo in the bin; M is the danger rule).
create or replace function public.upload_thresholds()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  locked jsonb;
  rules public.product_config;
  stage_clock public.stage_config;
begin
  if (select auth.uid()) is null then
    raise exception 'not_signed_in';
  end if;
  select * into rules from public.product_config where id;
  select * into stage_clock from public.stage_config where id;
  locked := private.thresholds_for(private.current_active_voters());
  return jsonb_build_object(
    's', locked -> 's',
    'b', locked -> 'b',
    'gold', locked -> 'gold',
    'star', locked -> 'star',
    'new_hours', stage_clock.new_window_hours,
    'bar_hours', rules.bar_hours,
    'silver_hours', stage_clock.silver_window_hours
  );
end;
$$;
revoke all on function public.upload_thresholds() from public, anon;
grant execute on function public.upload_thresholds() to authenticated;

commit;

-- pg_cron (free, part of Supabase). Active only once this file is applied where pg_cron exists.
-- Hourly; the function itself recomputes once per Israel day at or after 04:00 (DST safe).
do $cron$
begin
  if exists (select 1 from pg_catalog.pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('wipe-active-voters', '7 * * * *', $job$select private.refresh_active_voters(false)$job$);
  else
    raise notice 'pg_cron is not available here: wipe-active-voters was not scheduled';
  end if;
end;
$cron$;
