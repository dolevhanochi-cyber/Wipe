-- One vote per person per photo. The value can change.
-- Voting on your own photo is rejected here, not only in the app.
-- Gold and star accept wipe up only.
-- Counters on photos are maintained by this trigger.
-- The stage clock (100 / 300 / 1000 and the 2h wipe-down grace) is not run here.

create type public.vote_value as enum ('like', 'down');

create table public.votes (
  photo_id uuid not null references public.photos (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  value public.vote_value not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (photo_id, user_id)
);

create index votes_user_idx on public.votes (user_id);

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
begin
  if tg_op = 'UPDATE' then
    if new.user_id is distinct from old.user_id or new.photo_id is distinct from old.photo_id then
      raise exception 'vote_immutable';
    end if;
  end if;

  if new.user_id is distinct from auth.uid() then
    raise exception 'vote_forbidden';
  end if;

  select p.owner_id, p.stage, p.deleted_at
    into photo_owner, photo_stage, photo_deleted
  from public.photos p
  where p.id = new.photo_id;

  if photo_owner is null or photo_deleted is not null then
    raise exception 'photo_unavailable';
  end if;

  if photo_owner = new.user_id then
    raise exception 'vote_own_photo';
  end if;

  if new.value = 'down' and photo_stage::text in ('gold', 'star') then
    raise exception 'vote_down_closed';
  end if;

  if tg_op = 'INSERT' then
    if new.value = 'like' then
      update public.photos
      set likes_count = likes_count + 1
      where id = new.photo_id;
    else
      update public.photos
      set downs_count = downs_count + 1
      where id = new.photo_id;
    end if;
  elsif tg_op = 'UPDATE' and new.value is distinct from old.value then
    if old.value = 'like' then
      update public.photos
      set likes_count = greatest(likes_count - 1, 0)
      where id = new.photo_id;
    else
      update public.photos
      set downs_count = greatest(downs_count - 1, 0)
      where id = new.photo_id;
    end if;

    if new.value = 'like' then
      update public.photos
      set likes_count = likes_count + 1
      where id = new.photo_id;
    else
      update public.photos
      set downs_count = downs_count + 1
      where id = new.photo_id;
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

create trigger votes_apply
  before insert or update on public.votes
  for each row execute function public.apply_vote();

alter table public.votes enable row level security;

create policy votes_select_own
  on public.votes
  for select
  to authenticated
  using (user_id = auth.uid());

create policy votes_insert_own
  on public.votes
  for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and not exists (
      select 1
      from public.photos p
      where p.id = photo_id
        and (p.owner_id = auth.uid() or p.deleted_at is not null)
    )
    and not (
      value = 'down'
      and exists (
        select 1
        from public.photos p
        where p.id = photo_id
          and p.stage in ('gold', 'star')
      )
    )
  );

create policy votes_update_own
  on public.votes
  for update
  to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and not (
      value = 'down'
      and exists (
        select 1
        from public.photos p
        where p.id = photo_id
          and p.stage in ('gold', 'star')
      )
    )
  );

revoke all on table public.votes from public, anon, authenticated;
grant select, insert, update on table public.votes to authenticated;

revoke all on function public.apply_vote() from public, anon, authenticated;
