-- Rolls back 20261217150000_profile_reports.sql. Profile-only reports (no photo) are deleted,
-- because photo_id goes back to not null; photo reports stay. The report triggers return to their
-- 20261205210000 / 20261205120000 bodies. Not applied by the app.
-- v7.8a (מגן L-37): reports are moderation evidence, so this refuses while any profile-only report
-- exists. To delete them anyway, set the force in the same transaction (L-24):
--   begin;
--   set local wipe.rollback_force = 'on';
--   -- then this file
-- Export the profile-only reports first if they may be needed (select * from public.reports
-- where photo_id is null). With no profile-only reports it runs without the force.

begin;

do $$
declare
  waiting integer;
begin
  select count(*) into waiting from public.reports where photo_id is null;
  if waiting > 0 and coalesce(current_setting('wipe.rollback_force', true), '') <> 'on' then
    raise exception 'profile_reports_exist: % profile-only report(s) would be deleted. Export them, then use set local wipe.rollback_force = on to roll back anyway.', waiting;
  end if;
end;
$$;

delete from public.reports where photo_id is null;

drop index if exists public.reports_reported_user_idx;
drop index if exists public.reports_one_per_person;
alter table public.reports drop constraint if exists reports_has_target;
alter table public.reports alter column photo_id set not null;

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
begin
  if tg_op = 'INSERT' then
    if (select auth.uid()) is null or new.reporter_id is distinct from (select auth.uid()) then
      raise exception 'report_reporter_mismatch';
    end if;

    if not public.email_confirmed((select auth.uid())) then
      raise exception 'email_unverified';
    end if;

    if exists (
      select 1
      from public.photos as photo
      join public.blocks as block
        on block.blocker_id = photo.owner_id
       and block.blocked_id = (select auth.uid())
      where photo.id = new.photo_id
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
  perform public.hide_photo_for_reports(new.photo_id);
  return new;
end;
$$;

revoke all on function public.reports_after_insert() from public, anon, authenticated;

alter table public.reports drop column if exists reported_user_id;

-- L-24: never leave the force on in the session.
select set_config('wipe.rollback_force', 'off', false);

commit;
