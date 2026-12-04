-- QA draft rollback for 20261204170300_hide_vote_counts.sql (tested in PGlite only). Run in ONE transaction, then redeploy 6aed373.
begin;
alter table public.photos add column downs_count integer not null default 0;
alter table public.photos add column grace_until timestamptz;
update public.photos p set downs_count = pp.downs_count, grace_until = pp.grace_until from public.photo_private pp where pp.photo_id = p.id;
alter table public.photos drop constraint photos_likes_nonnegative;
alter table public.photos add constraint photos_counts_nonnegative check (likes_count >= 0 and downs_count >= 0);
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
  new.downs_count := 0;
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
revoke all on function public.vote_counters() from public, anon, authenticated;
drop trigger if exists photos_create_private on public.photos;
drop function if exists public.photo_private_create();
drop view if exists public.profile_stage_counts;
drop function if exists public.weekly_photo_board(integer);
drop function if exists public.photo_should_open_grace(uuid);
drop table public.photo_private;
-- votes_delete_own + grant delete are left in place (harmless; lets undo keep working).
commit;
