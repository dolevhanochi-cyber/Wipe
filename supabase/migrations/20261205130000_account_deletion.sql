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

  update public.profiles
  set deletion_requested_at = null
  where id = auth.uid()
    and deletion_requested_at is not null;
end;
$$;

revoke all on function public.restore_pending_deletion() from public, anon;
grant execute on function public.restore_pending_deletion() to authenticated;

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
    or public.is_admin()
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
      or public.is_admin()
    )
    and (
      owner_id = (select auth.uid())
      or public.is_admin()
      or not exists (
        select 1
        from public.profiles as owner
        where owner.id = photos.owner_id
          and owner.deletion_requested_at is not null
      )
    )
  );
