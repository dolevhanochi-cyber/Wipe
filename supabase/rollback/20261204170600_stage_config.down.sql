-- Restores the literal 24h window and the grace minimum of 20 from 20261204170300.
begin;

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

drop function if exists public.stage_rules();
drop table if exists public.stage_config;

commit;
