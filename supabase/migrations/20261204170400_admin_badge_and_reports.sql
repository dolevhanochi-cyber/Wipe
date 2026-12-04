-- is_admin() answers only for the signed-in caller.
-- The old is_admin(uuid) let any signed-in user ask about someone else.
-- That function is replaced by is_admin_uid(uuid), which is not executable
-- by anon or authenticated. Policies and triggers call is_admin() with no
-- argument.
--
-- The public admin badge is profiles.is_admin. A trigger on public.admins
-- keeps it in sync. A profile update from a signed-in user cannot change it.
--
-- One report per person per photo.

create or replace function public.is_admin_uid(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.admins
    where user_id = uid
  );
$$;

revoke all on function public.is_admin_uid(uuid) from public, anon, authenticated;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin_uid((select auth.uid()));
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

drop policy if exists reports_select_admin on public.reports;
drop policy if exists reports_update_admin on public.reports;

drop function if exists public.is_admin(uuid);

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

alter table public.profiles
  add column if not exists is_admin boolean not null default false;

create or replace function public.profiles_lock_admin_flag()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Dashboard and migrations run with no JWT, so they can set the flag.
  -- A signed-in user cannot.
  if (select auth.uid()) is not null then
    if tg_op = 'INSERT' then
      new.is_admin := false;
    else
      new.is_admin := old.is_admin;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.profiles_lock_admin_flag() from public, anon, authenticated;

drop trigger if exists profiles_lock_admin_flag on public.profiles;
create trigger profiles_lock_admin_flag
  before insert or update on public.profiles
  for each row execute function public.profiles_lock_admin_flag();

create or replace function public.admins_sync_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    update public.profiles
    set is_admin = false
    where id = old.user_id;
    return old;
  end if;

  update public.profiles
  set is_admin = true
  where id = new.user_id;
  return new;
end;
$$;

revoke all on function public.admins_sync_profile() from public, anon, authenticated;

drop trigger if exists admins_sync_profile on public.admins;
create trigger admins_sync_profile
  after insert or delete on public.admins
  for each row execute function public.admins_sync_profile();

-- Backfill runs as the migration role, which has no JWT, so the lock allows it.
update public.profiles as profile
set is_admin = true
where exists (
  select 1
  from public.admins as admin
  where admin.user_id = profile.id
);

delete from public.reports as extra
where exists (
  select 1
  from public.reports as kept
  where kept.reporter_id = extra.reporter_id
    and kept.photo_id = extra.photo_id
    and kept.ctid < extra.ctid
);

alter table public.reports
  add constraint reports_one_per_photo unique (reporter_id, photo_id);

comment on column public.profiles.is_admin is
  'Public badge. Maintained from public.admins. A signed-in user cannot change it.';
