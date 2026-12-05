-- Rolls back 20261205101200_product_config.sql.
-- Drops only the objects that migration added. Does not delete photos or profiles.
-- Restores the insert and grace functions from 20261204170600_stage_config.sql.
begin;

create or replace function public.photos_before_insert()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  rules public.stage_config;
begin
  if new.owner_id is distinct from auth.uid() then
    raise exception 'photo_owner_mismatch';
  end if;

  if new.storage_path is null
     or new.storage_path !~ ('^' || auth.uid()::text || '/[A-Za-z0-9_-]+\.jpe?g$') then
    raise exception 'photo_path_invalid';
  end if;

  select * into rules from public.stage_rules();

  new.stage := 'new';
  new.likes_count := 0;
  new.stage_reached_at := now();
  new.expires_at := now() + make_interval(hours => rules.new_window_hours);
  new.deleted_at := null;
  if new.created_at is null then
    new.created_at := now();
  end if;

  if new.caption is not null then
    new.caption := nullif(btrim(new.caption), '');
    if new.caption is not null and char_length(new.caption) > rules.caption_max then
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
      and hidden.downs_count >= (select grace_min_downs from public.stage_rules())
  );
$$;

revoke all on function public.photo_should_open_grace(uuid) from public, anon, authenticated;

alter table public.photos drop column if exists danger_min_downs;

drop function if exists public.username_matches_config(text);
drop function if exists public.danger_min_downs(integer);
drop function if exists public.product_rules();
drop table if exists public.product_config;

commit;
