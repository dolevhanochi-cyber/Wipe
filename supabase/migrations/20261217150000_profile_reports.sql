-- v7.7 bug 5: a person with no visible photo can be reported, so "report" and "block + report"
-- on a profile work. reports.photo_id becomes optional; a profile report carries
-- reported_user_id instead. Every rule the photo report had still applies (own id, verified
-- e-mail, daily / hourly quotas, dismissed when the reported person blocked the reporter), plus:
-- no self-report and one profile report per reporter and person. Autohide only looks at photo
-- reports. Not applied by the app; rollback: supabase/rollback/20261217150000_profile_reports.down.sql.

begin;

alter table public.reports
  add column if not exists reported_user_id uuid references public.profiles (id) on delete cascade;

alter table public.reports alter column photo_id drop not null;

alter table public.reports
  add constraint reports_has_target check (photo_id is not null or reported_user_id is not null);

create unique index if not exists reports_one_per_person
  on public.reports (reporter_id, reported_user_id)
  where photo_id is null;

create index if not exists reports_reported_user_idx
  on public.reports (reported_user_id)
  where reported_user_id is not null;

create or replace function public.reports_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  rules public.product_config;
  today_count integer;
  hour_count integer;
  day_start timestamptz;
  blocked_reporter boolean := false;
  target_owner uuid;
begin
  if tg_op = 'INSERT' then
    if (select auth.uid()) is null or new.reporter_id is distinct from (select auth.uid()) then
      raise exception 'report_reporter_mismatch';
    end if;

    if not public.email_confirmed((select auth.uid())) then
      raise exception 'email_unverified';
    end if;

    -- Bug 5: a report names a photo, or (with no photo) the person. Photo reports keep the
    -- photo's owner; a profile report names the person directly.
    if new.photo_id is not null then
      new.reported_user_id := null;
      select photo.owner_id into target_owner
      from public.photos as photo
      where photo.id = new.photo_id;
    else
      if new.reported_user_id is null then
        raise exception 'report_target_missing';
      end if;
      if not exists (select 1 from public.profiles where id = new.reported_user_id) then
        raise exception 'report_target_missing';
      end if;
      target_owner := new.reported_user_id;
    end if;

    if target_owner = (select auth.uid()) then
      raise exception 'report_self';
    end if;

    if target_owner is not null and exists (
      select 1
      from public.blocks as block
      where block.blocker_id = target_owner
        and block.blocked_id = (select auth.uid())
    ) then
      blocked_reporter := true;
    end if;

    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtext('wipe-report-' || (select auth.uid())::text)
    );

    select * into rules from public.product_rules();

    day_start := (
      date_trunc('day', now() at time zone 'Asia/Jerusalem')
      at time zone 'Asia/Jerusalem'
    );

    select count(*)
      into today_count
    from public.reports
    where reporter_id = (select auth.uid())
      and created_at >= day_start;

    if today_count >= rules.report_daily_quota then
      raise exception 'report_daily_limit';
    end if;

    select count(*)
      into hour_count
    from public.reports
    where reporter_id = (select auth.uid())
      and created_at >= now() - interval '1 hour';

    if hour_count >= rules.report_hourly_quota then
      raise exception 'report_hourly_limit';
    end if;

    new.status := case when blocked_reporter then 'dismissed' else 'open' end;
    new.created_at := now();
    return new;
  end if;

  if not public.is_admin() then
    raise exception 'report_admin_only';
  end if;

  new.reporter_id := old.reporter_id;
  new.photo_id := old.photo_id;
  new.reported_user_id := old.reported_user_id;
  new.reason := old.reason;
  new.created_at := old.created_at;
  return new;
end;
$$;

revoke all on function public.reports_before_write() from public, anon, authenticated;

create or replace function public.reports_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.photo_id is not null then
    perform public.hide_photo_for_reports(new.photo_id);
  end if;
  return new;
end;
$$;

revoke all on function public.reports_after_insert() from public, anon, authenticated;

commit;
