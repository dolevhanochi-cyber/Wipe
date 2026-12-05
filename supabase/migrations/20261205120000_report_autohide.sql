-- Three distinct reports hide a photo and pause its clocks.
-- The photo is not deleted. Existing rows are not rewritten.
-- The owner notice has no reporter. Admin is still public.admins, not a profile column.
-- Not applied by the app. Moderation stays manual (product_config.upload_auto_moderation).

alter table public.photos add column if not exists hidden_at timestamptz;
alter table public.photos add column if not exists timer_remaining interval;
alter table public.photos add column if not exists grace_remaining interval;

create table if not exists public.owner_notices (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  photo_id uuid not null references public.photos (id) on delete cascade,
  kind text not null,
  created_at timestamptz not null default now(),
  constraint owner_notices_kind_known check (kind in ('photo_hidden', 'photo_restored'))
);

alter table public.owner_notices enable row level security;
revoke all on table public.owner_notices from public, anon, authenticated;
grant select on table public.owner_notices to authenticated;

-- Anon may call this. It returns false when nobody is signed in.
-- is_admin() itself stays revoked from anon.
create or replace function public.viewer_is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when (select auth.uid()) is null then false
    else public.is_admin()
  end;
$$;

revoke all on function public.viewer_is_admin() from public;
grant execute on function public.viewer_is_admin() to anon, authenticated;

drop policy if exists owner_notices_select_own on public.owner_notices;
create policy owner_notices_select_own
  on public.owner_notices
  for select
  to authenticated
  using (owner_id = (select auth.uid()));

create or replace function public.hide_photo_for_reports(target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  rules public.product_config;
  distinct_reporters integer;
  photo_owner uuid;
  already timestamptz;
  stage_deadline timestamptz;
  grace_deadline timestamptz;
begin
  select * into rules from public.product_config where id;

  select count(distinct reporter_id)
    into distinct_reporters
  from public.reports
  where photo_id = target
    and status = 'open';

  if distinct_reporters < rules.report_autohide_threshold then
    return;
  end if;

  select owner_id, hidden_at, expires_at
    into photo_owner, already, stage_deadline
  from public.photos
  where id = target
    and deleted_at is null;

  select grace_until
    into grace_deadline
  from public.photo_private
  where photo_id = target;

  if photo_owner is null or already is not null then
    return;
  end if;

  update public.photos
  set
    hidden_at = now(),
    timer_remaining = case
      when stage_deadline is null then timer_remaining
      else stage_deadline - now()
    end,
    grace_remaining = case
      when grace_deadline is null then grace_remaining
      else grace_deadline - now()
    end,
    expires_at = null
  where id = target;

  update public.photo_private
  set grace_until = null
  where photo_id = target;

  if rules.hidden_notify_owner then
    insert into public.owner_notices (owner_id, photo_id, kind)
    values (photo_owner, target, 'photo_hidden');
  end if;
end;
$$;

revoke all on function public.hide_photo_for_reports(uuid) from public, anon, authenticated;

create or replace function public.reports_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.hide_photo_for_reports(new.photo_id);
  return new;
end;
$$;

revoke all on function public.reports_after_insert() from public, anon, authenticated;

drop trigger if exists reports_after_insert on public.reports;
create trigger reports_after_insert
  after insert on public.reports
  for each row execute function public.reports_after_insert();

create or replace function public.restore_hidden_photo(target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  photo_owner uuid;
  was_hidden timestamptz;
  stage_left interval;
  grace_left interval;
begin
  if not public.is_admin() then
    raise exception 'report_admin_only';
  end if;

  select owner_id, hidden_at, timer_remaining, grace_remaining
    into photo_owner, was_hidden, stage_left, grace_left
  from public.photos
  where id = target;

  if photo_owner is null or was_hidden is null then
    return;
  end if;

  update public.photos
  set
    hidden_at = null,
    expires_at = case when stage_left is null then expires_at else now() + stage_left end,
    timer_remaining = null,
    grace_remaining = null
  where id = target;

  update public.photo_private
  set grace_until = case
    when grace_left is null then grace_until
    else now() + grace_left
  end
  where photo_id = target;

  update public.reports
  set status = 'reviewed'
  where photo_id = target
    and status = 'open';

  insert into public.owner_notices (owner_id, photo_id, kind)
  values (photo_owner, target, 'photo_restored');
end;
$$;

revoke all on function public.restore_hidden_photo(uuid) from public, anon;
grant execute on function public.restore_hidden_photo(uuid) to authenticated;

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
