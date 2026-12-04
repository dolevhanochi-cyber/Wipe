-- Reports, and a restated lock on admin.
--
-- public.admins has no policies. is_admin(uid) only reads that table.
-- This file drops any policy on public.admins and grants no write on it,
-- so a signed-in user cannot make themselves an admin through the table
-- or through is_admin(). There is no role column on public.profiles.
--
-- Authenticated users may insert a report only as themselves.
-- Only an admin can select or update reports. There is no delete policy.

do $$
declare
  policy_name text;
begin
  for policy_name in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'admins'
  loop
    execute format('drop policy %I on public.admins', policy_name);
  end loop;
end;
$$;

revoke all on table public.admins from public, anon, authenticated;

revoke all on function public.is_admin(uuid) from public, anon;
grant execute on function public.is_admin(uuid) to authenticated;

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  photo_id uuid not null references public.photos (id) on delete cascade,
  reason text not null,
  status text not null default 'open',
  created_at timestamptz not null default now(),
  constraint reports_reason_length check (char_length(btrim(reason)) between 1 and 500),
  constraint reports_status_known check (status in ('open', 'reviewed', 'dismissed'))
);

create index reports_created_idx on public.reports (created_at desc);

alter table public.reports enable row level security;

revoke all on table public.reports from public, anon, authenticated;
grant insert on table public.reports to authenticated;
grant select, update on table public.reports to authenticated;

create policy reports_insert_own
  on public.reports
  for insert
  to authenticated
  with check (reporter_id = (select auth.uid()));

create policy reports_select_admin
  on public.reports
  for select
  to authenticated
  using (public.is_admin());

create policy reports_update_admin
  on public.reports
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create or replace function public.reports_before_write()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.reporter_id is distinct from (select auth.uid()) then
      raise exception 'report_reporter_mismatch';
    end if;
    new.status := 'open';
    new.created_at := now();
    return new;
  end if;

  if not public.is_admin() then
    raise exception 'report_admin_only';
  end if;

  new.reporter_id := old.reporter_id;
  new.photo_id := old.photo_id;
  new.reason := old.reason;
  new.created_at := old.created_at;
  return new;
end;
$$;

revoke all on function public.reports_before_write() from public, anon, authenticated;

create trigger reports_before_write
  before insert or update on public.reports
  for each row execute function public.reports_before_write();
