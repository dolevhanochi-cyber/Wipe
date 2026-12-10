-- מגן M-9: a soft-deleted photo must not stay readable in the PUBLIC bucket.
-- Not applied by the app. Rollback: supabase/rollback/20261213110000_photo_quarantine.down.sql.
-- Depends on 20261212140000_stage_expiry.sql.
--
-- The soft delete (private.run_stage_expiry) only sets photos.deleted_at. The file stays in the
-- public `photos` bucket, so a saved or shared URL keeps working. This migration adds the step that
-- moves such a file into a PRIVATE bucket, `quarantine`, and makes the soft delete refuse to run
-- until that step exists.
--
--   bucket        quarantine: private, jpeg only, 5 MB, and NO policy on storage.objects for any
--                 client role. Only service_role (which bypasses RLS) can touch it.
--   the move      a Storage API call (the database cannot move a file), so it is done by the Edge
--                 Function supabase/functions/quarantine-photos with the service role key. It reads
--                 public.photos_pending_quarantine(), moves each file with the Storage move API
--                 (destinationBucket = quarantine), then calls public.photo_quarantined(). Both RPCs
--                 are service_role only and start with private.require_job_context() (מגן I-3).
--   the row       photos.storage_path becomes 'quarantine/<old path>' and photo_private keeps
--                 quarantined_at and quarantine_from. The row stays (soft delete), the file is kept.
--   guard         product_config.photo_quarantine_enabled (default false) says "the mover is
--                 deployed and scheduled". stage_expiry_enabled cannot be true without it (a CHECK
--                 constraint), run_stage_expiry skips while it is off, and also while soft-deleted
--                 photos are older than one hour and still not quarantined (the mover is not keeping
--                 up). The flag can only be turned on while the private bucket exists.
--
-- NOTHING HERE DELETES A FILE, A BUCKET OR A ROW.
-- TODO (needs Dolev's approval, not built): removing quarantined files for good (retention period,
-- then Storage API remove). Until then quarantined files are kept, private, and counted by
-- public.orphan_quarantine_objects() once their row is gone (for example after an account purge).

begin;

do $$
begin
  if to_regprocedure('private.run_stage_expiry(timestamptz)') is null
     or to_regprocedure('private.require_job_context()') is null then
    raise exception 'apply 20261212140000_stage_expiry.sql before 20261213110000_photo_quarantine.sql';
  end if;
end;
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('quarantine', 'quarantine', false, 5242880, array['image/jpeg'])
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;
-- No policy is created for this bucket on purpose. Every existing storage.objects policy names its
-- own bucket_id (tested), so a client role has no access to it.

alter table public.product_config add column if not exists photo_quarantine_enabled boolean not null default false;
alter table public.photo_private add column if not exists quarantined_at timestamptz;
alter table public.photo_private add column if not exists quarantine_from text;

alter table public.product_config drop constraint if exists product_config_expiry_needs_quarantine;
alter table public.product_config add constraint product_config_expiry_needs_quarantine
  check (not stage_expiry_enabled or photo_quarantine_enabled);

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

-- The quarantine switch can only be turned on while a private `quarantine` bucket exists.
create or replace function private.guard_quarantine_flag()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.photo_quarantine_enabled
     and not exists (select 1 from storage.buckets where id = 'quarantine' and public = false) then
    raise exception 'quarantine_bucket_missing: create the private quarantine bucket first';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_quarantine_flag() from public, anon, authenticated;

drop trigger if exists product_config_guard_quarantine on public.product_config;
create trigger product_config_guard_quarantine
  before insert or update of photo_quarantine_enabled on public.product_config
  for each row execute function private.guard_quarantine_flag();

-- Soft-deleted photos whose file is still in the public bucket, oldest first.
create or replace function public.photos_pending_quarantine(max_rows integer default 50)
returns table (photo_id uuid, owner_id uuid, storage_path text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_job_context();
  return query
  select item.id, item.owner_id, item.storage_path
  from public.photos as item
  join public.photo_private as hidden on hidden.photo_id = item.id
  where item.deleted_at is not null
    and hidden.quarantined_at is null
    and item.storage_path not like 'quarantine/%'
  order by item.deleted_at
  limit least(greatest(coalesce(max_rows, 50), 1), 200);
end;
$$;

-- Called after the file is in the quarantine bucket under the same key. Only for a soft-deleted
-- photo whose current path is exactly moved_key, so it cannot point a row at another file.
create or replace function public.photo_quarantined(target uuid, moved_key text)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  current_path text;
begin
  perform private.require_job_context();
  select item.storage_path into current_path
  from public.photos as item
  join public.photo_private as hidden on hidden.photo_id = item.id
  where item.id = target
    and item.deleted_at is not null
    and hidden.quarantined_at is null
  for update of item, hidden;
  if current_path is null or current_path <> moved_key or current_path like 'quarantine/%' then
    return false;
  end if;
  update public.photos set storage_path = 'quarantine/' || current_path where id = target;
  update public.photo_private set quarantined_at = now(), quarantine_from = current_path where photo_id = target;
  return true;
end;
$$;

-- List only: files in the quarantine bucket that no photo row points at (for example after an
-- account purge cascaded the rows away). Removing them is the approval-gated TODO above.
create or replace function public.orphan_quarantine_objects(
  older_than interval default interval '24 hours',
  max_rows integer default 200
)
returns table (name text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_job_context();
  if older_than is null or older_than < interval '1 hour' then
    raise exception 'orphan_threshold_too_small: older_than must be at least 1 hour';
  end if;
  return query
  select object.name, object.created_at
  from storage.objects as object
  where object.bucket_id = 'quarantine'
    and object.created_at < now() - older_than
    and not exists (
      select 1 from public.photos as photo where photo.storage_path = 'quarantine/' || object.name
    )
  order by object.created_at
  limit least(greatest(coalesce(max_rows, 200), 1), 1000);
end;
$$;

revoke all on function public.photos_pending_quarantine(integer) from public, anon, authenticated;
revoke all on function public.photo_quarantined(uuid, text) from public, anon, authenticated;
revoke all on function public.orphan_quarantine_objects(interval, integer) from public, anon, authenticated;
grant execute on function public.photos_pending_quarantine(integer) to service_role;
grant execute on function public.photo_quarantined(uuid, text) to service_role;
grant execute on function public.orphan_quarantine_objects(interval, integer) to service_role;

-- run_stage_expiry as in 20261212140000_stage_expiry.sql, plus the two quarantine checks.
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
  -- M-9: a soft delete is allowed only while the quarantine step is on and keeping up.
  if not rules.photo_quarantine_enabled then
    return jsonb_build_object('skipped', 'quarantine_off');
  end if;
  if exists (
    select 1
    from public.photos as gone
    join public.photo_private as hidden on hidden.photo_id = gone.id
    where gone.deleted_at is not null
      and hidden.quarantined_at is null
      and gone.storage_path not like 'quarantine/%'
      and gone.deleted_at < at - interval '1 hour'
  ) then
    return jsonb_build_object('skipped', 'quarantine_backlog');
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
