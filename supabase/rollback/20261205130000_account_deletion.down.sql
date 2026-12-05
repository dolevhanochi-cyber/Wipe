-- Rolls back 20261205130000_account_deletion.sql.
-- Does not delete profiles or photos. Restores the report-hide select rules.
begin;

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
  );

drop policy if exists profiles_select_public on public.profiles;
create policy profiles_select_public
  on public.profiles
  for select
  to anon, authenticated
  using (true);

drop function if exists public.purge_expired_accounts();
drop function if exists public.restore_pending_deletion();
drop function if exists public.request_account_deletion();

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

alter table public.profiles drop column if exists deletion_requested_at;
alter table public.product_config drop column if exists account_purge_enabled;

commit;
