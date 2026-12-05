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
      or public.is_admin()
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

alter table public.profiles drop column if exists deletion_requested_at;
alter table public.product_config drop column if exists account_purge_enabled;

commit;
