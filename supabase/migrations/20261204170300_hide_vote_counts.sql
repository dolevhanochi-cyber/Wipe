-- Decision 16a. This file was not applied while it hid every count.
-- Likes stay on public.photos, so select * still returns them.
-- Wipe-down totals and the 2h grace deadline leave the public row.
-- They live in public.photo_private, which only the photo owner can select.
-- Nothing derived from wipe-downs (ratio, net, progress, danger flag,
-- grace deadline) is granted to anon or authenticated.
-- Votes stay selectable only by the person who cast them.
-- A voter may delete their own vote so the app can undo.
-- Share locks stop a vote or a new photo from landing between the copy
-- and the trigger swap. The closing recount repairs anything that still slipped.

lock table public.photos, public.votes in share row exclusive mode;

create table public.photo_private (
  photo_id uuid primary key references public.photos (id) on delete cascade,
  downs_count integer not null default 0,
  grace_until timestamptz,
  constraint photo_private_downs_nonnegative check (downs_count >= 0)
);

insert into public.photo_private (photo_id, downs_count, grace_until)
select id, downs_count, grace_until
from public.photos;

alter table public.photo_private enable row level security;
alter table public.photo_private force row level security;

create policy photo_private_select_owner
  on public.photo_private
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

revoke all on table public.photo_private from public, anon, authenticated;
grant select on table public.photo_private to authenticated;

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
  new.likes_count := 0;
  new.stage_reached_at := now();
  new.expires_at := now() + interval '24 hours';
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

drop trigger if exists photos_create_private on public.photos;
create trigger photos_create_private
  after insert on public.photos
  for each row execute function public.photo_private_create();

create or replace function public.vote_counters()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.photos
    set likes_count = likes_count + (new.value = 'like')::integer
    where id = new.photo_id;

    update public.photo_private
    set downs_count = downs_count + (new.value = 'down')::integer
    where photo_id = new.photo_id;
  elsif tg_op = 'UPDATE' and new.value is distinct from old.value then
    update public.photos
    set likes_count = greatest(
      likes_count - (old.value = 'like')::integer + (new.value = 'like')::integer,
      0
    )
    where id = new.photo_id;

    update public.photo_private
    set downs_count = greatest(
      downs_count - (old.value = 'down')::integer + (new.value = 'down')::integer,
      0
    )
    where photo_id = new.photo_id;
  elsif tg_op = 'DELETE' then
    update public.photos
    set likes_count = greatest(likes_count - (old.value = 'like')::integer, 0)
    where id = old.photo_id;

    update public.photo_private
    set downs_count = greatest(downs_count - (old.value = 'down')::integer, 0)
    where photo_id = old.photo_id;
    return old;
  end if;

  return new;
end;
$$;

revoke all on function public.vote_counters() from public, anon, authenticated;

-- Future cron. Reads wipe-downs and returns no numbers. Not granted to the API.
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
      and hidden.downs_count >= 20
  );
$$;

revoke all on function public.photo_should_open_grace(uuid) from public, anon, authenticated;

-- Weekly board. Rank uses likes on the server and returns the public like count.
-- It does not return wipe-downs or any field derived from them.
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
      and item.created_at >= now() - interval '7 days'
  ) as ranked
  where ranked.place <= least(greatest(coalesce(limit_count, 20), 1), 50);
$$;

revoke all on function public.weekly_photo_board(integer) from public;
grant execute on function public.weekly_photo_board(integer) to anon, authenticated;

create view public.profile_stage_counts
with (security_invoker = true) as
select owner_id, stage, count(*)::integer as photos
from public.photos
where deleted_at is null
group by owner_id, stage;

revoke all on table public.profile_stage_counts from public, anon, authenticated;
grant select on table public.profile_stage_counts to anon, authenticated;

alter table public.photos drop constraint photos_counts_nonnegative;
alter table public.photos drop column downs_count;
alter table public.photos drop column grace_until;
alter table public.photos
  add constraint photos_likes_nonnegative check (likes_count >= 0);

drop policy if exists votes_delete_own on public.votes;
create policy votes_delete_own
  on public.votes
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

grant delete on table public.votes to authenticated;

insert into public.photo_private (photo_id)
select id
from public.photos
on conflict (photo_id) do nothing;

update public.photos as photo
set likes_count = tallies.likes
from (
  select
    item.id,
    coalesce(sum((vote.value = 'like')::integer), 0)::integer as likes
  from public.photos as item
  left join public.votes as vote on vote.photo_id = item.id
  group by item.id
) as tallies
where photo.id = tallies.id;

update public.photo_private as hidden
set downs_count = tallies.downs
from (
  select
    item.id,
    coalesce(sum((vote.value = 'down')::integer), 0)::integer as downs
  from public.photos as item
  left join public.votes as vote on vote.photo_id = item.id
  group by item.id
) as tallies
where hidden.photo_id = tallies.id;

comment on table public.photo_private is
  'Wipe-down total and grace deadline. Selectable only by the photo owner.';
comment on column public.photos.likes_count is
  'Public like total. Wipe-downs are not on this table.';
