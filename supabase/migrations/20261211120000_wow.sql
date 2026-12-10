-- Wow (decision 25, spec 11.17). Not applied by the app.
-- A person whose photo reached silver for the first time ever can give a wow:
-- one per photo, up to wow_daily_limit a day (reset 00:00 Asia/Jerusalem),
-- never on their own photo, a blocked pair's photo, or a deleted/hidden photo.
-- A wow is final: there is no undo, and it counts toward the day's limit.
-- Everything is enforced here. The client only calls public.give_wow.
--
-- Public: photos.wow_count. Who gave a wow is shown only to the owner, in a notice.
-- Effective likes (likes + capped wow points) are never stored or sent; the owner's
-- client derives them from its own photo. wow_points / effective_likes are for the
-- stage job, which is not built (no cron here).
-- Additive. Existing photos start at wow_count 0. Profiles that already have a photo
-- that reached silver (deleted or not) are unlocked now, as the spec says unlocking is permanent.

begin;

alter table public.product_config add column if not exists wow_value integer not null default 5;
alter table public.product_config add column if not exists wow_daily_limit integer not null default 3;
alter table public.product_config add column if not exists wow_timezone text not null default 'Asia/Jerusalem';
alter table public.product_config add column if not exists wow_unlock_on text not null default 'first_silver';
alter table public.product_config add column if not exists wow_longpress_ms integer not null default 450;
alter table public.product_config add column if not exists wow_longpress_slop_px integer not null default 10;

-- select * is expanded when the function is created, so it is created again after new columns.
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

alter table public.profiles add column if not exists wow_unlocked_at timestamptz;
alter table public.photos add column if not exists wow_count integer not null default 0;
alter table public.photos drop constraint if exists photos_wow_count_nonnegative;
alter table public.photos add constraint photos_wow_count_nonnegative check (wow_count >= 0);

-- A signed-in user cannot set or change their own unlock time.
create or replace function public.profiles_lock_wow_unlock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null then
    if tg_op = 'INSERT' then
      new.wow_unlocked_at := null;
    else
      new.wow_unlocked_at := old.wow_unlocked_at;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.profiles_lock_wow_unlock() from public, anon, authenticated;

drop trigger if exists profiles_lock_wow_unlock on public.profiles;
create trigger profiles_lock_wow_unlock
  before insert or update on public.profiles
  for each row execute function public.profiles_lock_wow_unlock();

-- A new photo always starts with no wows, whatever the client sends.
create or replace function public.photos_social_defaults()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.wow_count := 0;
  return new;
end;
$$;

revoke all on function public.photos_social_defaults() from public, anon, authenticated;

drop trigger if exists photos_social_defaults on public.photos;
create trigger photos_social_defaults
  before insert on public.photos
  for each row execute function public.photos_social_defaults();

create table if not exists public.wows (
  photo_id uuid not null references public.photos (id) on delete cascade,
  giver_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  in_bin boolean not null default false,
  primary key (photo_id, giver_id)
);

create index if not exists wows_giver_created_idx on public.wows (giver_id, created_at desc);

alter table public.wows enable row level security;
alter table public.wows force row level security;
revoke all on table public.wows from public, anon, authenticated;
grant select on table public.wows to authenticated;

-- A giver can see their own wows (to know a photo already has one). Nobody else can.
drop policy if exists wows_select_own on public.wows;
create policy wows_select_own
  on public.wows
  for select
  to authenticated
  using (giver_id = (select auth.uid()));

alter table public.owner_notices add column if not exists actor_id uuid references public.profiles (id) on delete set null;
alter table public.owner_notices add column if not exists group_count integer not null default 1;
alter table public.owner_notices add column if not exists updated_at timestamptz not null default now();
alter table public.owner_notices drop constraint if exists owner_notices_kind_known;
alter table public.owner_notices add constraint owner_notices_kind_known
  check (kind in ('photo_hidden', 'photo_restored', 'wow_received', 'wow_unlocked'));

create or replace function private.wow_day_start(tz text)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select (date_trunc('day', now() at time zone tz) at time zone tz);
$$;

revoke all on function private.wow_day_start(text) from public, anon, authenticated;

-- Wows given today by this person. Reads only the caller's own rows.
create or replace function private.wows_given_today(giver uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from public.wows
  where giver_id = giver
    and created_at >= private.wow_day_start((select rules.wow_timezone from public.product_config as rules where rules.id));
$$;

revoke all on function private.wows_given_today(uuid) from public, anon, authenticated;

-- What the long-press dialog needs: unlocked, how many are left today, the limit.
create or replace function public.wow_status()
returns table (unlocked boolean, left_today integer, daily_limit integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  rules public.product_config;
  unlocked_at timestamptz;
begin
  if uid is null then
    raise exception 'not_signed_in';
  end if;
  select * into rules from public.product_config where id;
  select profile.wow_unlocked_at into unlocked_at from public.profiles as profile where profile.id = uid;
  return query select
    unlocked_at is not null,
    greatest(rules.wow_daily_limit - private.wows_given_today(uid), 0),
    rules.wow_daily_limit;
end;
$$;

revoke all on function public.wow_status() from public, anon;
grant execute on function public.wow_status() to authenticated;

create or replace function public.give_wow(target uuid)
returns table (wow_count integer, left_today integer)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  rules public.product_config;
  item public.photos;
  owner_pending boolean;
  unlocked_at timestamptz;
  given integer;
  grouped uuid;
  new_count integer;
begin
  if uid is null then
    raise exception 'not_signed_in';
  end if;
  if not public.email_is_verified(uid) then
    raise exception 'email_unverified';
  end if;

  -- One wow transaction per giver at a time, so two parallel calls cannot both pass the count.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('wipe-wow-' || uid::text));

  select * into rules from public.product_config where id;

  select profile.wow_unlocked_at into unlocked_at from public.profiles as profile where profile.id = uid;
  if unlocked_at is null then
    raise exception 'wow_locked';
  end if;

  select * into item from public.photos as photo where photo.id = target for update;
  if item.id is null or item.deleted_at is not null or item.hidden_at is not null then
    raise exception 'photo_unavailable';
  end if;

  select profile.deletion_requested_at is not null into owner_pending
  from public.profiles as profile where profile.id = item.owner_id;
  if owner_pending or private.is_blocked_pair(uid, item.owner_id) then
    raise exception 'photo_unavailable';
  end if;

  if item.owner_id = uid then
    raise exception 'wow_own_photo';
  end if;

  if exists (select 1 from public.wows as wow where wow.photo_id = target and wow.giver_id = uid) then
    raise exception 'wow_already';
  end if;

  given := private.wows_given_today(uid);
  if given >= rules.wow_daily_limit then
    raise exception 'wow_daily_limit';
  end if;

  insert into public.wows (photo_id, giver_id) values (target, uid);

  update public.photos as photo
  set wow_count = photo.wow_count + 1
  where photo.id = target
  returning photo.wow_count into new_count;

  -- Owner notice, grouped per photo inside wow_notify_group_minutes. A grouped notice has no single name.
  select notice.id into grouped
  from public.owner_notices as notice
  where notice.photo_id = target
    and notice.kind = 'wow_received'
    and notice.created_at >= now() - make_interval(mins => rules.wow_notify_group_minutes)
  order by notice.created_at desc
  limit 1
  for update;

  if grouped is null then
    insert into public.owner_notices (owner_id, photo_id, kind, actor_id)
    values (item.owner_id, target, 'wow_received', uid);
  else
    update public.owner_notices
    set group_count = group_count + 1, actor_id = null, updated_at = now()
    where id = grouped;
  end if;

  return query select new_count, greatest(rules.wow_daily_limit - given - 1, 0);
end;
$$;

revoke all on function public.give_wow(uuid) from public, anon;
grant execute on function public.give_wow(uuid) to authenticated;

-- First silver ever unlocks wow for the owner, whatever moved the stage (the job, or an admin).
create or replace function public.photos_unlock_wow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed integer;
begin
  if old.stage = 'new' and new.stage in ('silver', 'gold', 'star') then
    update public.profiles
    set wow_unlocked_at = now()
    where id = new.owner_id
      and wow_unlocked_at is null;
    get diagnostics changed = row_count;
    if changed > 0 then
      insert into public.owner_notices (owner_id, photo_id, kind)
      values (new.owner_id, new.id, 'wow_unlocked');
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.photos_unlock_wow() from public, anon, authenticated;

drop trigger if exists photos_unlock_wow on public.photos;
create trigger photos_unlock_wow
  after update of stage on public.photos
  for each row execute function public.photos_unlock_wow();

update public.profiles as profile
set wow_unlocked_at = now()
where profile.wow_unlocked_at is null
  and exists (
    select 1 from public.photos as photo
    where photo.owner_id = profile.id
      and photo.stage in ('silver', 'gold', 'star')
  );

-- For the stage job (not built). wow_points(T) = min(wows * wow_value, floor(wow_max_share * T)).
create or replace function public.wow_points(wows integer, threshold integer)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select least(
    greatest(coalesce(wows, 0), 0) * rules.wow_value,
    floor(rules.wow_max_share * greatest(coalesce(threshold, 0), 0))::integer
  )
  from public.product_config as rules
  where rules.id;
$$;

revoke all on function public.wow_points(integer, integer) from public, anon, authenticated;

create or replace function public.effective_likes(likes integer, wows integer, threshold integer)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(coalesce(likes, 0), 0) + public.wow_points(wows, threshold);
$$;

revoke all on function public.effective_likes(integer, integer, integer) from public, anon, authenticated;

commit;
