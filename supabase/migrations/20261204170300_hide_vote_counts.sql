-- Vote counts are not public.
-- likes_count and downs_count leave public.photos, so select * on photos
-- returns the stage and the timer fields and no vote counts.
-- Counts live in public.photo_counts. Only the photo owner can select that
-- table. Triggers that maintain the counts are security definer, so stage
-- changes and the later 2h grace job can still read them.
-- Votes stay select-own (see 20261204140000). This file does not open them.

create table public.photo_counts (
  photo_id uuid primary key references public.photos (id) on delete cascade,
  likes_count integer not null default 0,
  downs_count integer not null default 0,
  constraint photo_counts_nonnegative check (likes_count >= 0 and downs_count >= 0)
);

insert into public.photo_counts (photo_id, likes_count, downs_count)
select id, likes_count, downs_count
from public.photos;

alter table public.photo_counts enable row level security;
alter table public.photo_counts force row level security;

create policy photo_counts_select_owner
  on public.photo_counts
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.photos as photo
      where photo.id = photo_id
        and photo.owner_id = (select auth.uid())
    )
  );

revoke all on table public.photo_counts from public, anon, authenticated;
grant select on table public.photo_counts to authenticated;

create or replace function public.photos_before_insert()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.owner_id is distinct from auth.uid() then
    raise exception 'photo_owner_mismatch';
  end if;

  if new.storage_path is null
     or new.storage_path !~ ('^' || auth.uid()::text || '/[A-Za-z0-9_-]+\.jpe?g$') then
    raise exception 'photo_path_invalid';
  end if;

  new.stage := 'new';
  new.stage_reached_at := now();
  new.expires_at := now() + interval '24 hours';
  new.grace_until := null;
  new.deleted_at := null;
  if new.created_at is null then
    new.created_at := now();
  end if;

  if new.caption is not null then
    new.caption := nullif(btrim(new.caption), '');
    if new.caption is not null and char_length(new.caption) > 200 then
      raise exception 'caption_too_long';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.photos_before_insert() from public, anon, authenticated;

create or replace function public.photo_counts_create()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.photo_counts (photo_id)
  values (new.id)
  on conflict (photo_id) do nothing;
  return new;
end;
$$;

revoke all on function public.photo_counts_create() from public, anon, authenticated;

drop trigger if exists photos_create_counts on public.photos;
create trigger photos_create_counts
  after insert on public.photos
  for each row execute function public.photo_counts_create();

create or replace function public.vote_counters()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.photo_counts
    set
      likes_count = likes_count + (new.value = 'like')::integer,
      downs_count = downs_count + (new.value = 'down')::integer
    where photo_id = new.photo_id;
  elsif tg_op = 'UPDATE' and new.value is distinct from old.value then
    update public.photo_counts
    set
      likes_count = greatest(
        likes_count - (old.value = 'like')::integer + (new.value = 'like')::integer,
        0
      ),
      downs_count = greatest(
        downs_count - (old.value = 'down')::integer + (new.value = 'down')::integer,
        0
      )
    where photo_id = new.photo_id;
  elsif tg_op = 'DELETE' then
    update public.photo_counts
    set
      likes_count = greatest(likes_count - (old.value = 'like')::integer, 0),
      downs_count = greatest(downs_count - (old.value = 'down')::integer, 0)
    where photo_id = old.photo_id;
    return old;
  end if;

  return new;
end;
$$;

revoke all on function public.vote_counters() from public, anon, authenticated;

-- Future cron: true when a new or silver photo should open the 2h grace.
-- Not granted to the API. It reads counts but returns no numbers.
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
    join public.photo_counts as counts on counts.photo_id = item.id
    where item.id = photo
      and item.stage in ('new', 'silver')
      and counts.downs_count > counts.likes_count
      and counts.downs_count >= 20
  );
$$;

revoke all on function public.photo_should_open_grace(uuid) from public, anon, authenticated;

-- Weekly board: rank and stage only. Likes are used to order and are not returned.
create or replace function public.weekly_photo_board(limit_count integer default 20)
returns table (
  photo_id uuid,
  "rank" integer,
  stage public.photo_stage
)
language sql
stable
security definer
set search_path = ''
as $$
  select ranked.id, ranked.place::integer, ranked.stage
  from (
    select
      item.id,
      item.stage,
      row_number() over (
        order by counts.likes_count desc, item.created_at desc
      ) as place
    from public.photos as item
    join public.photo_counts as counts on counts.photo_id = item.id
    where item.deleted_at is null
      and item.created_at >= now() - interval '7 days'
  ) as ranked
  where ranked.place <= least(greatest(coalesce(limit_count, 20), 1), 50);
$$;

revoke all on function public.weekly_photo_board(integer) from public;
grant execute on function public.weekly_photo_board(integer) to anon, authenticated;

-- How many photos reached each stage. Badge counts, not vote counts.
create view public.profile_stage_counts
with (security_invoker = true) as
select owner_id, stage, count(*)::integer as photos
from public.photos
where deleted_at is null
group by owner_id, stage;

revoke all on table public.profile_stage_counts from public, anon, authenticated;
grant select on table public.profile_stage_counts to anon, authenticated;

alter table public.photos drop constraint photos_counts_nonnegative;
alter table public.photos drop column likes_count;
alter table public.photos drop column downs_count;

comment on table public.photo_counts is
  'Like and wipe-down totals. Selectable only by the photo owner. The API roles cannot read another person''s counts.';
