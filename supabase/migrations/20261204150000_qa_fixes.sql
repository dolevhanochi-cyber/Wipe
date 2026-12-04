-- Forward fix. Migrations 1-6 are already applied.
-- Upsert fired the old BEFORE trigger's counter update on the failed insert
-- and again on the update. Validation stays BEFORE; counters move AFTER,
-- including DELETE. Then recount every photo from the votes table.

grant execute on function public.username_is_valid(text) to anon, authenticated;

drop policy if exists avatars_select_own on storage.objects;
create policy avatars_select_own
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists photos_select_own on storage.objects;
create policy photos_select_own
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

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

  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.vote_counters()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.photos
    set
      likes_count = likes_count + (new.value = 'like')::integer,
      downs_count = downs_count + (new.value = 'down')::integer
    where id = new.photo_id;
  elsif tg_op = 'UPDATE' and new.value is distinct from old.value then
    update public.photos
    set
      likes_count = greatest(
        likes_count - (old.value = 'like')::integer + (new.value = 'like')::integer,
        0
      ),
      downs_count = greatest(
        downs_count - (old.value = 'down')::integer + (new.value = 'down')::integer,
        0
      )
    where id = new.photo_id;
  elsif tg_op = 'DELETE' then
    update public.photos
    set
      likes_count = greatest(likes_count - (old.value = 'like')::integer, 0),
      downs_count = greatest(downs_count - (old.value = 'down')::integer, 0)
    where id = old.photo_id;
    return old;
  end if;

  return new;
end;
$$;

revoke all on function public.apply_vote() from public, anon, authenticated;
revoke all on function public.vote_counters() from public, anon, authenticated;

drop trigger if exists votes_apply on public.votes;
create trigger votes_apply
  before insert or update on public.votes
  for each row execute function public.apply_vote();

drop trigger if exists votes_counters on public.votes;
create trigger votes_counters
  after insert or update or delete on public.votes
  for each row execute function public.vote_counters();

update public.photos as photo
set
  likes_count = coalesce(tallies.likes_count, 0),
  downs_count = coalesce(tallies.downs_count, 0)
from (
  select
    counted.id,
    coalesce(sum((vote.value = 'like')::integer), 0)::integer as likes_count,
    coalesce(sum((vote.value = 'down')::integer), 0)::integer as downs_count
  from public.photos as counted
  left join public.votes as vote on vote.photo_id = counted.id
  group by counted.id
) as tallies
where photo.id = tallies.id;
