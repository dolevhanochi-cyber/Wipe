-- QA draft rollback for 20261204170400_admin_badge_and_reports.sql (tested in PGlite only). One transaction.
-- Does NOT restore deleted duplicate reports. Restores is_admin(uuid default auth.uid()) for the PR #2 client.
begin;
drop policy if exists reports_select_admin on public.reports;
drop policy if exists reports_update_admin on public.reports;
alter table public.reports drop constraint if exists reports_one_per_photo;
drop trigger if exists admins_sync_profile on public.admins;
drop trigger if exists profiles_lock_admin_flag on public.profiles;
drop function if exists public.admins_sync_profile();
drop function if exists public.profiles_lock_admin_flag();
alter table public.profiles drop column if exists is_admin;
create or replace function public.is_admin(uid uuid default auth.uid())
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.admins where user_id = uid); $$;
revoke all on function public.is_admin(uuid) from public, anon;
grant execute on function public.is_admin(uuid) to authenticated;
-- the zero-arg overload is dropped only after the policies stop using it
create policy reports_select_admin on public.reports for select to authenticated using (public.is_admin(auth.uid()));
create policy reports_update_admin on public.reports for update to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));
create or replace function public.reports_before_write()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.reporter_id is distinct from (select auth.uid()) then raise exception 'report_reporter_mismatch'; end if;
    new.status := 'open'; new.created_at := now(); return new;
  end if;
  if not public.is_admin(auth.uid()) then raise exception 'report_admin_only'; end if;
  new.reporter_id := old.reporter_id; new.photo_id := old.photo_id; new.reason := old.reason; new.created_at := old.created_at;
  return new;
end; $$;
drop function if exists public.is_admin();
drop function if exists public.is_admin_uid(uuid);
commit;
