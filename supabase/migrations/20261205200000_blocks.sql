-- User-to-user blocks (decision 59). Not an admin ban.
-- A block hides photos both ways. The blocked person cannot see who
-- blocked them. Undo and unblock delete the row, so they do not use a
-- slot in the daily or burst counts.
-- Not applied by the app. Does not delete profiles or photos.
-- is_blocked_pair lives in schema private so PostgREST /rpc cannot see it.
-- PostgREST exposes public (and graphql_public), not private.

begin;

create schema if not exists private;
revoke all on schema private from public;
revoke all on schema private from anon, authenticated;
grant usage on schema private to anon, authenticated;

alter table public.product_config
  add column if not exists block_daily_limit integer not null default 20;

alter table public.product_config
  add column if not exists block_burst_limit integer not null default 10;

alter table public.product_config
  add column if not exists block_burst_window_minutes integer not null default 10;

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

create table if not exists public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint blocks_not_self check (blocker_id <> blocked_id)
);

alter table public.blocks enable row level security;
revoke all on table public.blocks from public, anon, authenticated;
grant select, insert, delete on table public.blocks to authenticated;

drop policy if exists blocks_select_own on public.blocks;
create policy blocks_select_own
  on public.blocks
  for select
  to authenticated
  using (blocker_id = (select auth.uid()));

drop policy if exists blocks_insert_own on public.blocks;
create policy blocks_insert_own
  on public.blocks
  for insert
  to authenticated
  with check (blocker_id = (select auth.uid()));

drop policy if exists blocks_delete_own on public.blocks;
create policy blocks_delete_own
  on public.blocks
  for delete
  to authenticated
  using (blocker_id = (select auth.uid()));

create or replace function private.is_blocked_pair(left_id uuid, right_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select left_id is not null
    and right_id is not null
    and exists (
      select 1
      from public.blocks
      where (blocker_id = left_id and blocked_id = right_id)
         or (blocker_id = right_id and blocked_id = left_id)
    );
$$;

revoke all on function private.is_blocked_pair(uuid, uuid) from public;
revoke all on function private.is_blocked_pair(uuid, uuid) from anon, authenticated;
grant execute on function private.is_blocked_pair(uuid, uuid) to anon, authenticated;
drop function if exists public.is_blocked_pair(uuid, uuid);

create or replace function public.blocks_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  rules public.product_config;
  day_start timestamptz;
  day_count integer;
  burst_count integer;
begin
  if (select auth.uid()) is null or new.blocker_id is distinct from (select auth.uid()) then
    raise exception 'block_forbidden';
  end if;

  if new.blocker_id = new.blocked_id then
    raise exception 'block_self';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('wipe-block-' || new.blocker_id::text)
  );

  -- After the lock, a duplicate is a quiet no-op and does not use a slot.
  if exists (
    select 1
    from public.blocks
    where blocker_id = new.blocker_id
      and blocked_id = new.blocked_id
  ) then
    return null;
  end if;

  if not public.email_confirmed(new.blocker_id) then
    raise exception 'email_unverified';
  end if;

  select * into rules from public.product_rules();

  day_start := (
    date_trunc('day', now() at time zone 'Asia/Jerusalem')
    at time zone 'Asia/Jerusalem'
  );

  select count(*)
    into day_count
  from public.blocks
  where blocker_id = new.blocker_id
    and created_at >= day_start;

  if day_count >= rules.block_daily_limit then
    raise exception 'block_daily_limit';
  end if;

  select count(*)
    into burst_count
  from public.blocks
  where blocker_id = new.blocker_id
    and created_at >= now() - make_interval(mins => rules.block_burst_window_minutes);

  if burst_count >= rules.block_burst_limit then
    raise exception 'block_burst_limit';
  end if;

  new.created_at := now();
  return new;
end;
$$;

revoke all on function public.blocks_before_insert() from public, anon, authenticated;

drop trigger if exists blocks_before_insert on public.blocks;
create trigger blocks_before_insert
  before insert on public.blocks
  for each row execute function public.blocks_before_insert();

drop policy if exists photos_select_active on public.photos;
create policy photos_select_active
  on public.photos
  for select
  to anon, authenticated
  using (
    deleted_at is null
    and (
      hidden_at is null
      or owner_id = (select auth.uid())
      or public.viewer_is_admin()
    )
    and (
      owner_id = (select auth.uid())
      or public.viewer_is_admin()
      or not private.owner_is_pending(owner_id)
    )
    and (
      owner_id = (select auth.uid())
      or public.viewer_is_admin()
      or not private.is_blocked_pair((select auth.uid()), owner_id)
    )
  );

drop policy if exists profiles_select_public on public.profiles;
create policy profiles_select_public
  on public.profiles
  for select
  to anon, authenticated
  using (
    id = (select auth.uid())
    or public.viewer_is_admin()
    or (
      deletion_requested_at is null
      and not private.is_blocked_pair((select auth.uid()), id)
    )
  );

-- Profiles of a blocked pair are hidden both ways, so the settings list and
-- the "you blocked" screen read names through this definer. It returns a row
-- only when the caller is the blocker.
create or replace function public.block_peer(peer uuid)
returns table (username text, display_name text, avatar_url text)
language sql
stable
security definer
set search_path = ''
as $$
  select
    case when person.deletion_requested_at is null then person.username end,
    case when person.deletion_requested_at is null then person.display_name end,
    case when person.deletion_requested_at is null then person.avatar_url end
  from public.blocks as mine
  join public.profiles as person on person.id = mine.blocked_id
  where mine.blocker_id = (select auth.uid())
    and mine.blocked_id = peer;
$$;

revoke all on function public.block_peer(uuid) from public, anon;
grant execute on function public.block_peer(uuid) to authenticated;

create or replace function public.my_block_list()
returns table (blocked_id uuid, username text, display_name text, avatar_url text)
language sql
stable
security definer
set search_path = ''
as $$
  select
    person.id,
    case when person.deletion_requested_at is null then person.username end,
    case when person.deletion_requested_at is null then person.display_name end,
    case when person.deletion_requested_at is null then person.avatar_url end
  from public.blocks as mine
  join public.profiles as person on person.id = mine.blocked_id
  where mine.blocker_id = (select auth.uid())
  order by mine.created_at desc;
$$;

revoke all on function public.my_block_list() from public, anon;
grant execute on function public.my_block_list() to authenticated;

create or replace function public.weekly_photo_board(limit_count integer default 20)
returns table (
  photo_id uuid,
  "rank" integer,
  stage public.photo_stage,
  likes_count integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select ranked.id, ranked.place::integer, ranked.stage, ranked.likes_count
  from (
    select
      item.id,
      item.stage,
      item.likes_count,
      row_number() over (
        order by item.likes_count desc, item.created_at desc
      ) as place
    from public.photos as item
    where item.deleted_at is null
      and item.hidden_at is null
      and item.created_at >= now() - interval '7 days'
      and not private.owner_is_pending(item.owner_id)
      and not private.is_blocked_pair((select auth.uid()), item.owner_id)
  ) as ranked
  where ranked.place <= least(greatest(coalesce(limit_count, 20), 1), 50);
$$;

revoke all on function public.weekly_photo_board(integer) from public;
grant execute on function public.weekly_photo_board(integer) to anon, authenticated;

create or replace function public.apply_vote()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  photo_owner uuid;
  photo_stage public.photo_stage;
  photo_deleted timestamptz;
  photo_hidden timestamptz;
  owner_pending boolean;
begin
  if tg_op = 'UPDATE' then
    if new.user_id is distinct from old.user_id or new.photo_id is distinct from old.photo_id then
      raise exception 'vote_immutable';
    end if;
  end if;

  if new.user_id is distinct from auth.uid() then
    raise exception 'vote_forbidden';
  end if;

  if not public.email_is_verified(new.user_id) then
    raise exception 'email_unverified';
  end if;

  select p.owner_id, p.stage, p.deleted_at, p.hidden_at
    into photo_owner, photo_stage, photo_deleted, photo_hidden
  from public.photos p
  where p.id = new.photo_id;

  if photo_owner is null or photo_deleted is not null or photo_hidden is not null then
    raise exception 'photo_unavailable';
  end if;

  select deletion_requested_at is not null
    into owner_pending
  from public.profiles
  where id = photo_owner;

  if owner_pending or private.is_blocked_pair(new.user_id, photo_owner) then
    raise exception 'photo_unavailable';
  end if;

  if photo_owner = new.user_id then
    raise exception 'vote_own_photo';
  end if;

  if new.value = 'down' and photo_stage::text in ('gold', 'star') then
    raise exception 'vote_down_closed';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.apply_vote() from public, anon, authenticated;

commit;
