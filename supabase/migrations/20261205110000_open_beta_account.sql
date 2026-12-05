-- Open beta account. Additive only.
-- New profile columns stay null on existing rows. No username is renamed or removed.
-- The new username pattern applies to new profiles. Existing ones keep the old check.
-- Not applied by the app.

alter table public.profiles add column if not exists age_confirmed_16 boolean;
alter table public.profiles add column if not exists age_confirmed_at timestamptz;
alter table public.profiles add column if not exists display_name text;
alter table public.profiles add column if not exists display_name_changed_at timestamptz;

comment on column public.profiles.age_confirmed_16 is
  'True only after the device confirms age 16 or older. A birthdate is never stored.';
comment on column public.profiles.age_confirmed_at is
  'When age_confirmed_16 was set. Not a birthdate.';

create or replace function public.email_is_verified(user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users
    where id = user_id
      and id = (select auth.uid())
      and email_confirmed_at is not null
  );
$$;

revoke all on function public.email_is_verified(uuid) from public, anon;
grant execute on function public.email_is_verified(uuid) to authenticated;

create or replace function public.username_available(candidate text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.username_matches_config(candidate)
    and not exists (
      select 1
      from public.profiles
      where lower(username) = lower(btrim(coalesce(candidate, '')))
    );
$$;

revoke all on function public.username_available(text) from public;
grant execute on function public.username_available(text) to anon, authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  desired text;
  shown text;
  rules public.product_config;
begin
  desired := btrim(coalesce(new.raw_user_meta_data ->> 'username', ''));
  shown := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), '');
  select * into rules from public.product_config where id;

  if desired = '' then
    raise exception 'username_required';
  end if;

  if lower(desired) = any (rules.username_reserved) then
    raise exception 'username_reserved';
  end if;

  if not public.username_matches_config(desired) or not public.username_is_valid(desired) then
    raise exception 'username_invalid';
  end if;

  if coalesce(new.raw_user_meta_data ->> 'age_confirmed_16', '') is distinct from 'true' then
    raise exception 'age_required';
  end if;

  if shown is not null and char_length(shown) > rules.display_name_max_length then
    raise exception 'display_name_long';
  end if;

  insert into public.profiles (
    id,
    username,
    age_confirmed_16,
    age_confirmed_at,
    display_name,
    display_name_changed_at
  ) values (
    new.id,
    desired,
    true,
    now(),
    shown,
    case when shown is null then null else now() end
  );

  return new;
exception
  when unique_violation then
    raise exception 'username_taken';
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

create or replace function public.guard_profile_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  rules public.product_config;
begin
  select * into rules from public.product_config where id;

  if tg_op = 'UPDATE' and new.username is distinct from old.username then
    raise exception 'username_immutable';
  end if;

  if tg_op = 'UPDATE' then
    if new.age_confirmed_16 is distinct from old.age_confirmed_16
       or new.age_confirmed_at is distinct from old.age_confirmed_at then
      raise exception 'profile_field_locked';
    end if;
    if new.display_name is not distinct from old.display_name
       and new.display_name_changed_at is distinct from old.display_name_changed_at then
      raise exception 'profile_field_locked';
    end if;
  end if;

  if tg_op = 'INSERT' then
    if lower(btrim(new.username)) = any (rules.username_reserved) then
      raise exception 'username_reserved';
    end if;
    if not public.username_matches_config(new.username) then
      raise exception 'username_invalid';
    end if;
    if new.age_confirmed_16 is distinct from true then
      raise exception 'age_required';
    end if;
    if new.age_confirmed_at is null then
      new.age_confirmed_at := now();
    end if;
  end if;

  if new.display_name is not null and char_length(btrim(new.display_name)) > rules.display_name_max_length then
    raise exception 'display_name_long';
  end if;

  if tg_op = 'UPDATE' and new.display_name is distinct from old.display_name then
    if old.display_name_changed_at is not null
       and old.display_name_changed_at > now() - make_interval(days => rules.display_name_change_interval_days) then
      raise exception 'display_name_too_soon';
    end if;
    new.display_name_changed_at := now();
  end if;

  return new;
end;
$$;

revoke all on function public.guard_profile_account() from public, anon, authenticated;

revoke insert (age_confirmed_16, age_confirmed_at, display_name_changed_at)
  on public.profiles from authenticated;
revoke update (age_confirmed_16, age_confirmed_at, display_name_changed_at)
  on public.profiles from authenticated;

drop trigger if exists profiles_guard_account on public.profiles;
create trigger profiles_guard_account
  before insert or update on public.profiles
  for each row execute function public.guard_profile_account();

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

  if not public.email_is_verified(new.user_id) then
    raise exception 'email_unverified';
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

revoke all on function public.apply_vote() from public, anon, authenticated;

create or replace function public.photos_before_insert()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  stage_rules public.stage_config;
  product public.product_config;
begin
  if new.owner_id is distinct from auth.uid() then
    raise exception 'photo_owner_mismatch';
  end if;

  if not public.email_is_verified(auth.uid()) then
    raise exception 'email_unverified';
  end if;

  if new.storage_path is null
     or new.storage_path !~ ('^' || auth.uid()::text || '/[A-Za-z0-9_-]+\.jpe?g$') then
    raise exception 'photo_path_invalid';
  end if;

  select * into stage_rules from public.stage_rules();
  select * into product from public.product_rules();

  new.stage := 'new';
  new.likes_count := 0;
  new.stage_reached_at := now();
  new.expires_at := now() + make_interval(hours => stage_rules.new_window_hours);
  new.deleted_at := null;
  if new.created_at is null then
    new.created_at := now();
  end if;
  new.danger_min_downs := public.danger_min_downs(stage_rules.silver_like_goal);

  if new.caption is not null then
    new.caption := nullif(btrim(new.caption), '');
    if new.caption is not null and char_length(new.caption) > product.caption_max_length then
      raise exception 'caption_too_long';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.photos_before_insert() from public, anon, authenticated;
