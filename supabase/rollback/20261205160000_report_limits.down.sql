-- Rolls back 20261205160000_report_limits.sql.
-- Restores the report trigger from 20261204170400 and the hide function from 20261205120000.
-- Does not delete reports.
begin;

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

drop function if exists public.email_confirmed(uuid);

alter table public.product_config drop column if exists privacy_page_enabled;
alter table public.product_config drop column if exists report_min_account_age_hours;
alter table public.product_config drop column if exists report_daily_quota;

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

commit;
