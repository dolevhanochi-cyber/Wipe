-- Rolls back 20261213110000_photo_quarantine.sql (מגן M-9).
-- Restores run_stage_expiry as in 20261212140000_stage_expiry.sql, drops the quarantine RPCs, the
-- switch, its guard and the two photo_private columns.
-- It does NOT delete the `quarantine` bucket or any file in it (storage.protect_delete blocks a
-- bucket delete, and no file is ever removed here); it only goes on being private with no policy.
-- Aborts while stage_expiry_enabled is on (the soft delete would run without the quarantine step),
-- while any photo is quarantined (its storage_path points at the quarantine bucket and the
-- quarantine_from column would be lost), or while soft-deleted photos are not quarantined yet.
-- To force, in the SAME transaction (L-24, never at session level):
--   begin;
--   set local wipe.rollback_force = 'on';
--   -- then this file (its own begin only gives a warning; its commit ends the transaction)
-- With the force on, quarantined photos keep the 'quarantine/' path and their row is untouched.
-- Run it BEFORE 20261212150000_weekly_stars.down.sql (newest first). Not applied by the app.

begin;

do $$
declare
  forced boolean := coalesce(current_setting('wipe.rollback_force', true), '') = 'on';
begin
  if not forced then
    if exists (select 1 from public.product_config where stage_expiry_enabled) then
      raise exception 'expiry_on: turn stage_expiry_enabled off first.';
    end if;
    if exists (select 1 from public.photo_private where quarantined_at is not null) then
      raise exception 'quarantined_photos_remain: photos are in the quarantine bucket. Use set local wipe.rollback_force = on to roll back anyway.';
    end if;
    if exists (
      select 1 from public.photos as gone
      where gone.deleted_at is not null and gone.storage_path not like 'quarantine/%'
    ) then
      raise exception 'soft_deleted_in_public_bucket: soft-deleted photos are still in the public bucket. Use set local wipe.rollback_force = on to roll back anyway.';
    end if;
  end if;
end;
$$;

drop trigger if exists product_config_guard_quarantine on public.product_config;
drop function if exists private.guard_quarantine_flag();
drop function if exists public.orphan_quarantine_objects(interval, integer);
drop function if exists public.photo_quarantined(uuid, text);
drop function if exists public.photos_pending_quarantine(integer);
alter table public.product_config drop constraint if exists product_config_expiry_needs_quarantine;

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

alter table public.photo_private drop column if exists quarantine_from;
alter table public.photo_private drop column if exists quarantined_at;
alter table public.product_config drop column if exists photo_quarantine_enabled;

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

-- L-24: never leave the force on in the session.
select set_config('wipe.rollback_force', 'off', false);

commit;
