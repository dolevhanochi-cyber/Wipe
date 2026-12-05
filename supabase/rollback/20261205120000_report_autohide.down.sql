-- Rolls back 20261205120000_report_autohide.sql.
-- Does not delete photos or reports.
begin;

drop trigger if exists reports_after_insert on public.reports;
drop function if exists public.reports_after_insert();
drop function if exists public.hide_photo_for_reports(uuid);
drop function if exists public.restore_hidden_photo(uuid);
drop function if exists public.viewer_is_admin();

drop policy if exists photos_select_active on public.photos;
create policy photos_select_active
  on public.photos
  for select
  to anon, authenticated
  using (deleted_at is null);

drop policy if exists owner_notices_select_own on public.owner_notices;
drop table if exists public.owner_notices;

alter table public.photos drop column if exists grace_remaining;
alter table public.photos drop column if exists timer_remaining;
alter table public.photos drop column if exists hidden_at;

commit;
