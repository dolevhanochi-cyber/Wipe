-- Weekly stars on real data (feature 5; spec 11.4, design-v5 build phase 3, design-v6 stars.png).
-- Not applied by the app. Rollback: supabase/rollback/20261212150000_weekly_stars.down.sql.
-- Depends on 20261212140000_stage_expiry.sql (and through it on the blocks, bin and pending files).
--
-- Ranked by likes only (never wipe downs), counted from the votes of the current week: a 'like'
-- whose latest change (votes.updated_at) falls inside the week. The week starts at 00:00 Israel
-- time (Asia/Jerusalem, summer time included) on product_config.weekly_reset_dow (0 = Sunday;
-- default 2 = Tuesday, the day the stars screen already counts down to). Nothing is reset or
-- deleted at the turn of the week: the new week simply counts from its own start.
--
-- Computed on the server. A deleted, hidden, in-the-bin photo, or one whose owner is pending
-- deletion, is out of the board at once. A blocked pair never sees each other (spec 647); the
-- board is ranked again for each viewer. The API returns likes only: no downs, grace, wows,
-- bin or other owner field, not even for an admin.
--
-- Hourly (pg_cron), private.close_weekly_stars() archives the week that just ended (top 50 photos
-- and creators) into private.weekly_results, once. The creator ranked #1 of a closed week gets
-- one "Star of the Week" crown; public.star_weeks(user) is that count (×N on the profile).

begin;

do $$
begin
  if to_regprocedure('private.run_stage_expiry(timestamptz)') is null
     or to_regprocedure('private.is_blocked_pair(uuid,uuid)') is null
     or to_regprocedure('private.owner_is_pending(uuid)') is null then
    raise exception 'apply 20261212140000_stage_expiry.sql (and the blocks and pending files) before 20261212150000_weekly_stars.sql';
  end if;
end;
$$;

alter table public.product_config add column if not exists weekly_reset_dow smallint not null default 2;
alter table public.product_config add column if not exists weekly_top_n integer not null default 30;
alter table public.product_config drop constraint if exists product_config_weekly_reset_dow_valid;
alter table public.product_config add constraint product_config_weekly_reset_dow_valid
  check (weekly_reset_dow between 0 and 6);
alter table public.product_config drop constraint if exists product_config_weekly_top_n_valid;
alter table public.product_config add constraint product_config_weekly_top_n_valid
  check (weekly_top_n between 3 and 50);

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

create index if not exists votes_like_updated_idx on public.votes (updated_at) where value = 'like';

-- The start of the week that contains "at": 00:00 Israel time on the reset day.
create or replace function private.week_start(at timestamptz)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  with local_time as (
    select (at at time zone 'Asia/Jerusalem') as stamp,
           coalesce((select weekly_reset_dow from public.product_config where id), 2)::integer as reset_dow
  )
  select (
    date_trunc('day', stamp)
    - make_interval(days => ((extract(dow from stamp)::integer - reset_dow + 7) % 7))
  ) at time zone 'Asia/Jerusalem'
  from local_time;
$$;

-- The next start after the week that contains "at" (the reset moment the screen counts down to).
create or replace function private.week_end(at timestamptz)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select private.week_start(private.week_start(at) + interval '7 days 12 hours');
$$;

-- Likes per photo inside [from_at, to_at), on photos that may be on the board.
-- viewer is null for the archive (no block filter).
create or replace function private.weekly_photo_likes(viewer uuid, from_at timestamptz, to_at timestamptz)
returns table (photo_id uuid, owner_id uuid, likes integer, created_at timestamptz)
language sql
stable
set search_path = ''
as $$
  select item.id, item.owner_id, count(*)::integer, item.created_at
  from public.votes as vote
  join public.photos as item on item.id = vote.photo_id
  where vote.value = 'like'
    and vote.updated_at >= from_at
    and vote.updated_at < to_at
    and item.deleted_at is null
    and item.hidden_at is null
    and item.bin_entered_at is null
    and not private.owner_is_pending(item.owner_id)
    and (viewer is null or not private.is_blocked_pair(viewer, item.owner_id))
  group by item.id, item.owner_id, item.created_at;
$$;

create or replace function private.weekly_photo_ranks(viewer uuid, from_at timestamptz, to_at timestamptz)
returns table (photo_id uuid, owner_id uuid, likes integer, place integer)
language sql
stable
set search_path = ''
as $$
  select scored.photo_id, scored.owner_id, scored.likes,
         row_number() over (order by scored.likes desc, scored.created_at desc, scored.photo_id)::integer
  from private.weekly_photo_likes(viewer, from_at, to_at) as scored;
$$;

create or replace function private.weekly_creator_ranks(viewer uuid, from_at timestamptz, to_at timestamptz)
returns table (owner_id uuid, likes integer, place integer)
language sql
stable
set search_path = ''
as $$
  select totals.owner_id, totals.likes,
         row_number() over (order by totals.likes desc, person.username, totals.owner_id)::integer
  from (
    select scored.owner_id, sum(scored.likes)::integer as likes
    from private.weekly_photo_likes(viewer, from_at, to_at) as scored
    group by scored.owner_id
  ) as totals
  join public.profiles as person on person.id = totals.owner_id;
$$;

revoke all on function private.week_start(timestamptz) from public, anon, authenticated;
revoke all on function private.week_end(timestamptz) from public, anon, authenticated;
revoke all on function private.weekly_photo_likes(uuid, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function private.weekly_photo_ranks(uuid, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function private.weekly_creator_ranks(uuid, timestamptz, timestamptz) from public, anon, authenticated;

create table if not exists private.weekly_closed (
  week_start timestamptz primary key,
  closed_at timestamptz not null default now()
);

create table if not exists private.weekly_results (
  week_start timestamptz not null references private.weekly_closed (week_start),
  board text not null check (board in ('photo', 'creator')),
  subject_id uuid not null,
  owner_id uuid not null,
  likes integer not null check (likes >= 0),
  place integer not null check (place >= 1),
  primary key (week_start, board, subject_id)
);
create index if not exists weekly_results_crown_idx on private.weekly_results (owner_id) where board = 'creator' and place = 1;

revoke all on table private.weekly_closed from public, anon, authenticated;
revoke all on table private.weekly_results from public, anon, authenticated;

-- Archives the week that ended before "at", once. Does nothing for a week already closed.
create or replace function private.close_weekly_stars(at timestamptz)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  this_start timestamptz := private.week_start(at);
  last_start timestamptz := private.week_start(private.week_start(at) - interval '12 hours');
  written integer := 0;
begin
  perform private.require_job_context();
  if exists (select 1 from private.weekly_closed where week_start = last_start) then
    return 0;
  end if;

  insert into private.weekly_closed (week_start, closed_at) values (last_start, at);

  insert into private.weekly_results (week_start, board, subject_id, owner_id, likes, place)
  select last_start, 'photo', ranked.photo_id, ranked.owner_id, ranked.likes, ranked.place
  from private.weekly_photo_ranks(null, last_start, this_start) as ranked
  where ranked.place <= 50;
  get diagnostics written = row_count;

  insert into private.weekly_results (week_start, board, subject_id, owner_id, likes, place)
  select last_start, 'creator', ranked.owner_id, ranked.owner_id, ranked.likes, ranked.place
  from private.weekly_creator_ranks(null, last_start, this_start) as ranked
  where ranked.place <= 50;

  return written;
end;
$$;
revoke all on function private.close_weekly_stars(timestamptz) from public, anon, authenticated;

create or replace function public.weekly_stars_photos(limit_count integer default 30)
returns table (
  photo_id uuid,
  "rank" integer,
  likes_week integer,
  owner_id uuid,
  username text,
  display_name text,
  avatar_url text,
  storage_path text
)
language sql
stable
security definer
set search_path = ''
as $$
  select ranked.photo_id, ranked.place, ranked.likes, ranked.owner_id,
         person.username, person.display_name, person.avatar_url, item.storage_path
  from private.weekly_photo_ranks((select auth.uid()), private.week_start(now()), now() + interval '1 second') as ranked
  join public.photos as item on item.id = ranked.photo_id
  join public.profiles as person on person.id = ranked.owner_id
  where (select auth.uid()) is not null
    and ranked.place <= least(greatest(coalesce(limit_count, 30), 1), 50)
  order by ranked.place;
$$;

create or replace function public.weekly_stars_creators(limit_count integer default 30)
returns table (
  owner_id uuid,
  "rank" integer,
  likes_week integer,
  username text,
  display_name text,
  avatar_url text
)
language sql
stable
security definer
set search_path = ''
as $$
  select ranked.owner_id, ranked.place, ranked.likes,
         person.username, person.display_name, person.avatar_url
  from private.weekly_creator_ranks((select auth.uid()), private.week_start(now()), now() + interval '1 second') as ranked
  join public.profiles as person on person.id = ranked.owner_id
  where (select auth.uid()) is not null
    and ranked.place <= least(greatest(coalesce(limit_count, 30), 1), 50)
  order by ranked.place;
$$;

-- The viewer's own place this week. photo_* is their best photo. *_to_top is how many more likes
-- reach the last top place (weekly_top_n); 0 when already inside it or when the board is short.
create or replace function public.weekly_stars_me()
returns table (
  week_start timestamptz,
  resets_at timestamptz,
  top_n integer,
  photo_id uuid,
  photo_rank integer,
  photo_likes integer,
  photo_to_top integer,
  creator_rank integer,
  creator_likes integer,
  creator_to_top integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  from_at timestamptz := private.week_start(now());
  to_at timestamptz := now() + interval '1 second';
  cutoff integer := coalesce((select weekly_top_n from public.product_config where id), 30);
  best record;
  mine record;
  last_photo integer;
  last_creator integer;
begin
  if me is null then
    raise exception 'auth_required';
  end if;

  select ranked.photo_id, ranked.place, ranked.likes into best
  from private.weekly_photo_ranks(me, from_at, to_at) as ranked
  where ranked.owner_id = me
  order by ranked.place
  limit 1;

  select ranked.place, ranked.likes into mine
  from private.weekly_creator_ranks(me, from_at, to_at) as ranked
  where ranked.owner_id = me;

  select ranked.likes into last_photo
  from private.weekly_photo_ranks(me, from_at, to_at) as ranked
  where ranked.place = cutoff;

  select ranked.likes into last_creator
  from private.weekly_creator_ranks(me, from_at, to_at) as ranked
  where ranked.place = cutoff;

  week_start := from_at;
  resets_at := private.week_end(now());
  top_n := cutoff;
  photo_id := best.photo_id;
  photo_rank := best.place;
  photo_likes := coalesce(best.likes, 0);
  photo_to_top := case
    when best.place is not null and best.place <= cutoff then 0
    when last_photo is null then 0
    else greatest(last_photo - coalesce(best.likes, 0) + 1, 0)
  end;
  creator_rank := mine.place;
  creator_likes := coalesce(mine.likes, 0);
  creator_to_top := case
    when mine.place is not null and mine.place <= cutoff then 0
    when last_creator is null then 0
    else greatest(last_creator - coalesce(mine.likes, 0) + 1, 0)
  end;
  return next;
end;
$$;

-- How many closed weeks this user was the #1 creator ("Star of the Week ×N").
create or replace function public.star_weeks(target uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when (select auth.uid()) is null then 0
    when private.is_blocked_pair((select auth.uid()), target) then 0
    when private.owner_is_pending(target) then 0
    else (
      select count(*)::integer
      from private.weekly_results as result
      where result.owner_id = target and result.board = 'creator' and result.place = 1
    )
  end;
$$;

revoke all on function public.weekly_stars_photos(integer) from public, anon;
revoke all on function public.weekly_stars_creators(integer) from public, anon;
revoke all on function public.weekly_stars_me() from public, anon;
revoke all on function public.star_weeks(uuid) from public, anon;
grant execute on function public.weekly_stars_photos(integer) to authenticated;
grant execute on function public.weekly_stars_creators(integer) to authenticated;
grant execute on function public.weekly_stars_me() to authenticated;
grant execute on function public.star_weeks(uuid) to authenticated;

-- Hourly at minute 7: archives the week that just ended (once). Guarded where pg_cron is missing.
do $cron$
begin
  if exists (select 1 from pg_catalog.pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('wipe-weekly-stars', '7 * * * *', $job$select private.close_weekly_stars(now())$job$);
  else
    raise notice 'pg_cron is not available here: wipe-weekly-stars was not scheduled';
  end if;
end;
$cron$;

commit;
