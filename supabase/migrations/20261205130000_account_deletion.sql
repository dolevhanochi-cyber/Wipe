-- 30-day account hide and restore.
-- account_purge_enabled defaults to false. purge_expired_accounts deletes
-- nothing while that flag is off. There is no schedule and no cron.
-- Do not turn the flag on until Dolev approves it.
-- Not applied by the app. Does not delete existing rows.

alter table public.product_config
  add column if not exists account_purge_enabled boolean not null default false;

alter table public.profiles
  add column if not exists deletion_requested_at timestamptz;

create or replace function public.request_account_deletion()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'account_sign_in';
  end if;

  perform set_config('wipe.account_deletion', '1', true);

  update public.profiles
  set deletion_requested_at = coalesce(deletion_requested_at, now())
  where id = auth.uid();
end;
$$;

revoke all on function public.request_account_deletion() from public, anon;
grant execute on function public.request_account_deletion() to authenticated;

create or replace function public.restore_pending_deletion()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return;
  end if;

  perform set_config('wipe.account_deletion', '1', true);

  update public.profiles
  set deletion_requested_at = null
  where id = auth.uid()
    and deletion_requested_at is not null;
end;
$$;

revoke all on function public.restore_pending_deletion() from public, anon;
grant execute on function public.restore_pending_deletion() to authenticated;

revoke insert (deletion_requested_at) on public.profiles from authenticated;
revoke update (deletion_requested_at) on public.profiles from authenticated;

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
    if new.deletion_requested_at is distinct from old.deletion_requested_at
       and current_setting('wipe.account_deletion', true) is distinct from '1' then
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
    if new.deletion_requested_at is not null then
      raise exception 'profile_field_locked';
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

-- Returns 0 and deletes nothing unless account_purge_enabled is true.
create or replace function public.purge_expired_accounts()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  rules public.product_config;
  removed integer := 0;
begin
  select * into rules from public.product_config where id;
  if rules.account_purge_enabled is not true then
    return 0;
  end if;

  delete from auth.users as account
  using public.profiles as person
  where person.id = account.id
    and person.deletion_requested_at is not null
    and person.deletion_requested_at < now() - make_interval(days => rules.account_delete_grace_days);

  get diagnostics removed = row_count;
  return removed;
end;
$$;

revoke all on function public.purge_expired_accounts() from public, anon, authenticated;

drop policy if exists profiles_select_public on public.profiles;
create policy profiles_select_public
  on public.profiles
  for select
  to anon, authenticated
  using (
    deletion_requested_at is null
    or id = (select auth.uid())
    or public.viewer_is_admin()
  );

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
      or not exists (
        select 1
        from public.profiles as owner
        where owner.id = photos.owner_id
          and owner.deletion_requested_at is not null
      )
    )
  );
