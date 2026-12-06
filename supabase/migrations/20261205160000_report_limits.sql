-- Report limits. Additive. Does not delete reports.
-- Depends on 20261205101200 (product_config) and 20261205120000 (hide).
-- Not applied by the app.
--
-- report_daily_quota = 10: a person can file ten reports a day. That covers a bad
-- evening and stops a script from filling the queue.
-- report_min_account_age_hours = 24: a confirmed account younger than a day can
-- still report, but those reports do not count toward the 3-report hide.
-- A brand-new mailbox cannot hide someone else's photo on the day it is opened.
-- privacy_page_enabled defaults to true. Dolev approved showing the beta draft.
-- The page still says it is a draft. The app reads the client flag, which is also on.

do $$
begin
  if to_regclass('public.product_config') is null then
    raise exception 'apply 20261205101200 before 20261205160000';
  end if;
end;
$$;

alter table public.product_config
  add column if not exists report_daily_quota integer not null default 10;

alter table public.product_config
  add column if not exists report_min_account_age_hours integer not null default 24;

alter table public.product_config
  add column if not exists privacy_page_enabled boolean not null default true;

create or replace function public.product_rules()
returns public.product_config
language sql
stable
security definer
set search_path = ''
as $$
  select * from public.product_config where id;
$$;

revoke all on function public.product_rules() from public, anon;
grant execute on function public.product_rules() to authenticated;

-- Internal only. Not granted to anon or authenticated, so nobody can probe another account.
create or replace function public.email_confirmed(user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users
    where id = user_id
      and email_confirmed_at is not null
  );
$$;

revoke all on function public.email_confirmed(uuid) from public, anon, authenticated;

create or replace function public.reports_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  rules public.product_config;
  today_count integer;
  day_start timestamptz;
begin
  if tg_op = 'INSERT' then
    if (select auth.uid()) is null or new.reporter_id is distinct from (select auth.uid()) then
      raise exception 'report_reporter_mismatch';
    end if;

    if not public.email_confirmed((select auth.uid())) then
      raise exception 'email_unverified';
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

  select count(distinct r.reporter_id)
    into distinct_reporters
  from public.reports as r
  join public.profiles as person on person.id = r.reporter_id
  where r.photo_id = target
    and r.status = 'open'
    and person.created_at <= now() - make_interval(hours => rules.report_min_account_age_hours)
    and public.email_confirmed(person.id);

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
