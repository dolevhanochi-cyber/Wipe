-- Stage expiry (feature 4, the deleting half). OFF: product_config.stage_expiry_enabled = false.
-- Kept apart from 20261212130000_stage_job.sql on purpose: the job only queues; this file is the
-- only place that removes a photo from the game, and it does nothing until the flag is turned on
-- by Dolev's decision.
-- Rollback: supabase/rollback/20261212140000_stage_expiry.down.sql. Not applied by the app.
--
-- private.run_stage_expiry(at), every 5 minutes through pg_cron (scheduled here, inert while off):
--   for each photo queued by the stage job (photo_private.expire_reason, expire_due_at <= at),
--   re-checks that the reason still holds, then soft-deletes the row (photos.deleted_at = at) and
--   leaves an owner notice (bin_deleted for bin_timeout, photo_deleted otherwise).
--   A queued photo that no longer qualifies (it reached gold or star, came home from the bin, or
--   is hidden for review) is taken off the queue instead.
-- It never removes a storage file and never deletes a row. Removing the files of soft-deleted
-- photos is a separate, later step through the Storage API (open question in the v7.5 report).

begin;

do $$
begin
  if to_regprocedure('private.run_stage_job(timestamptz)') is null then
    raise exception 'apply 20261212130000_stage_job.sql before 20261212140000_stage_expiry.sql';
  end if;
end;
$$;

alter table public.product_config add column if not exists stage_expiry_enabled boolean not null default false;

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

alter table public.photo_private add column if not exists expired_at timestamptz;

-- QA round 21 (b): after a forced rollback that kept notices of a newer kind, re-applying this
-- migration must not fail. If a notice of a kind outside this list exists, the check is added
-- NOT VALID (it still rejects new bad kinds; existing rows are kept, nothing is deleted).
alter table public.owner_notices drop constraint if exists owner_notices_kind_known;
do $$
begin
  if exists (select 1 from public.owner_notices where kind not in ('photo_hidden', 'photo_restored', 'wow_received', 'wow_unlocked', 'reaction_digest', 'bin_entered', 'bin_6h', 'bin_returned', 'bin_returned_rescuer', 'danger_started', 'bin_deleted', 'photo_deleted')) then
    alter table public.owner_notices add constraint owner_notices_kind_known check (kind in ('photo_hidden', 'photo_restored', 'wow_received', 'wow_unlocked', 'reaction_digest', 'bin_entered', 'bin_6h', 'bin_returned', 'bin_returned_rescuer', 'danger_started', 'bin_deleted', 'photo_deleted')) not valid;
  else
    alter table public.owner_notices add constraint owner_notices_kind_known check (kind in ('photo_hidden', 'photo_restored', 'wow_received', 'wow_unlocked', 'reaction_digest', 'bin_entered', 'bin_6h', 'bin_returned', 'bin_returned_rescuer', 'danger_started', 'bin_deleted', 'photo_deleted'));
  end if;
end;
$$;

create or replace function private.run_stage_expiry(at timestamptz default now())
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  rules public.product_config;
  item record;
  still boolean;
  n_expired integer := 0;
  n_dropped integer := 0;
begin
  perform private.require_job_context();
  select * into rules from public.product_config where id;
  if not rules.stage_expiry_enabled then
    return jsonb_build_object('skipped', 'disabled');
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtext('wipe-stage-job')) then
    return jsonb_build_object('skipped', 'busy');
  end if;

  for item in
    select photo.id, photo.owner_id, photo.stage, photo.hidden_at, photo.bin_entered_at,
           hidden.expire_reason, hidden.grace_until
    from public.photos as photo
    join public.photo_private as hidden on hidden.photo_id = photo.id
    where photo.deleted_at is null
      and hidden.expire_reason is not null
      and hidden.expire_due_at <= at
    order by hidden.expire_due_at
    for update of photo, hidden skip locked
  loop
    still := item.hidden_at is null
      and item.stage in ('new', 'silver')
      and case item.expire_reason
        when 'bin_timeout' then item.bin_entered_at is not null
        when 'danger' then item.grace_until is not null
        when 'gold_miss' then item.stage = 'silver'
        else item.stage = 'new' and item.bin_entered_at is null
      end;
    if not still then
      update public.photo_private set expire_reason = null, expire_due_at = null where photo_id = item.id;
      n_dropped := n_dropped + 1;
      continue;
    end if;
    update public.photos set deleted_at = at where id = item.id;
    update public.photo_private set expired_at = at where photo_id = item.id;
    insert into public.owner_notices (owner_id, photo_id, kind)
    values (item.owner_id, item.id, case when item.expire_reason = 'bin_timeout' then 'bin_deleted' else 'photo_deleted' end);
    n_expired := n_expired + 1;
  end loop;
  return jsonb_build_object('expired', n_expired, 'dropped', n_dropped);
end;
$$;
revoke all on function private.run_stage_expiry(timestamptz) from public, anon, authenticated;

commit;

do $cron$
begin
  if exists (select 1 from pg_catalog.pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('wipe-stage-expiry', '*/5 * * * *', $job$select private.run_stage_expiry(now())$job$);
  else
    raise notice 'pg_cron is not available here: wipe-stage-expiry was not scheduled';
  end if;
end;
$cron$;
