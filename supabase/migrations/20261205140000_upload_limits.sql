-- Upload limits. Additive: replaces the insert function only.
-- Does not update or delete existing photos.
-- Three uploads a day, reset at midnight Asia/Jerusalem.
-- Three live photos. A hidden photo still counts as live.
-- Caption stays optional. An empty caption is stored as null. Max length is product_config.
-- Not applied by the app.

-- Counts this caller's uploads, including ones deleted today.
-- Another user's count is not returned.
create or replace function public.owner_uploads_since(since timestamptz)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from public.photos
  where owner_id = (select auth.uid())
    and created_at >= since;
$$;

revoke all on function public.owner_uploads_since(timestamptz) from public, anon;
grant execute on function public.owner_uploads_since(timestamptz) to authenticated;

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
