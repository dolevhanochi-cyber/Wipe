-- v7.8a item 1 (gap X2): the owner deletes one of their own photos. Soft delete only.
-- Not applied by the app; the client flag PRODUCT_CONFIG.ownPhotoDeleteEnabled stays false until it is.
-- Rollback: supabase/rollback/20261218120000_own_photo_delete.down.sql.
--
-- public.delete_own_photo(target): the signed-in owner only. Sets deleted_at (the same soft delete the admin
-- and the stage expiry use, so the feed, profile, stars and bin stop showing it and the file sweep of
-- 20261213110000 handles the file later) and owner_deleted_at. A photo hidden for review cannot be deleted
-- (photo_under_review): the admin still needs it. A photo in the bin can (spec 3, point 9: "הסרה עכשיו").
-- Never deletes a row and never touches storage.
--
-- Gap X2 rule: deleting must not give back an upload or a live slot.
--   * The daily quota already counts deleted photos (public.owner_uploads_since, upload_limits).
--   * The live limit (max_live_photos = 3): public.photos_before_insert now adds
--     public.own_deleted_live_slots(): the owner's deleted photos that are still 'new' or 'silver' and whose
--     own clock (bin_ends_at while in the bin, else expires_at, else created_at + new_window_hours) has not
--     run out. Gold and star are permanent and were never going to leave, so deleting them frees nothing
--     to game (open question for אפיוני: their profile count; today counts are of photos that exist).
-- photos_before_insert is copied in full from 20261205140000_upload_limits.sql with that one addition.

begin;

alter table public.photos add column if not exists owner_deleted_at timestamptz;

create or replace function public.own_deleted_live_slots()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from public.photos as p
  cross join public.stage_rules() as rules
  where p.owner_id = auth.uid()
    and p.owner_deleted_at is not null
    and p.stage in ('new', 'silver')
    and coalesce(
          case when p.bin_entered_at is not null then p.bin_ends_at end,
          p.expires_at,
          p.created_at + make_interval(hours => rules.new_window_hours)
        ) > now();
$$;
revoke all on function public.own_deleted_live_slots() from public, anon;
grant execute on function public.own_deleted_live_slots() to authenticated;

create or replace function public.photos_before_insert()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  stage_rules public.stage_config;
  product public.product_config;
  live_count integer;
  today_count integer;
  day_start timestamptz;
begin
  if new.owner_id is distinct from auth.uid() then
    raise exception 'photo_owner_mismatch';
  end if;

  -- One upload transaction per person at a time, so two parallel inserts cannot both pass the count.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('wipe-upload-' || new.owner_id::text)
  );

  if not public.email_is_verified(auth.uid()) then
    raise exception 'email_unverified';
  end if;

  if new.storage_path is null
     or new.storage_path !~ ('^' || auth.uid()::text || '/[A-Za-z0-9_-]+\.jpe?g$') then
    raise exception 'photo_path_invalid';
  end if;

  select * into stage_rules from public.stage_rules();
  select * into product from public.product_rules();

  select count(*)
    into live_count
  from public.photos
  where owner_id = new.owner_id
    and deleted_at is null
    and (product.hidden_counts_as_live or hidden_at is null);

  -- v7.8a (gap X2): a photo the owner deleted keeps its live slot until it would have left the game anyway.
  live_count := live_count + public.own_deleted_live_slots();

  if live_count >= product.max_live_photos then
    raise exception 'upload_live_limit';
  end if;

  day_start := (
    date_trunc('day', now() at time zone 'Asia/Jerusalem')
    at time zone 'Asia/Jerusalem'
  );

  -- Includes a photo deleted today. The invoker cannot see deleted rows.
  today_count := public.owner_uploads_since(day_start);

  if today_count >= product.uploads_per_day then
    raise exception 'upload_daily_limit';
  end if;

  new.stage := 'new';
  new.likes_count := 0;
  new.stage_reached_at := now();
  new.expires_at := now() + make_interval(hours => stage_rules.new_window_hours);
  new.deleted_at := null;
  if new.created_at is null then
    new.created_at := now();
  end if;
  new.danger_min_downs := public.danger_min_downs(stage_rules.silver_like_goal);

  if new.caption is not null then
    new.caption := nullif(btrim(new.caption), '');
    if new.caption is not null and char_length(new.caption) > product.caption_max_length then
      raise exception 'caption_too_long';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.photos_before_insert() from public, anon, authenticated;

create or replace function public.delete_own_photo(target uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  item public.photos;
begin
  if me is null then
    raise exception 'not_signed_in';
  end if;
  select * into item from public.photos where id = target for update;
  if item.id is null or item.owner_id is distinct from me or item.deleted_at is not null then
    raise exception 'photo_not_found';
  end if;
  if item.hidden_at is not null then
    raise exception 'photo_under_review';
  end if;
  update public.photos
     set deleted_at = now(),
         owner_deleted_at = now()
   where id = target;
end;
$$;
revoke all on function public.delete_own_photo(uuid) from public, anon;
grant execute on function public.delete_own_photo(uuid) to authenticated;

commit;
