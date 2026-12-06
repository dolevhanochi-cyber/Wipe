-- A reporter can file at most 5 reports in a rolling hour.
-- The daily quota of 10 stays. Five an hour stops a burst from using
-- the whole day in one minute. Does not delete reports.
-- Not applied by the app.

alter table public.product_config
  add column if not exists report_hourly_quota integer not null default 5;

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

    select count(*)
      into hour_count
    from public.reports
    where reporter_id = (select auth.uid())
      and created_at >= now() - interval '1 hour';

    if hour_count >= rules.report_hourly_quota then
      raise exception 'report_hourly_limit';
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
