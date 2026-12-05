-- A report from someone the photo owner has blocked is stored as dismissed.
-- Raising an exception, or dropping the row, would tell that person they are blocked.
-- The dismissed row still takes the unique key and still counts toward the quotas.
-- Autohide counts open reports only, so a dismissed row does not hide the photo.
-- The check is one way. It does not call the bidirectional helper. Not applied by the app.

begin;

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

  -- Only an open report can hide a photo. A dismissed report does not count.
  select count(distinct r.reporter_id)
    into distinct_reporters
  from public.reports as r
  join public.profiles as person on person.id = r.reporter_id
  join public.photos as photo on photo.id = r.photo_id
  where r.photo_id = target
    and r.status = 'open'
    and person.created_at <= now() - make_interval(hours => rules.report_min_account_age_hours)
    and public.email_confirmed(person.id)
    and not exists (
      select 1
      from public.blocks as block
      where block.blocker_id = photo.owner_id
        and block.blocked_id = r.reporter_id
    );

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

commit;
