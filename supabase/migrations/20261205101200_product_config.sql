-- v7.1 product settings. Additive only.
-- Does not update or delete existing rows. stage_config is left as it is.
-- Existing photos keep danger_min_downs null and still use grace_min_downs (20).
-- New inserts lock the formula onto the photo. The table caption check stays at 200
-- so a caption already stored is still valid. New captions are limited to 80.
-- Not applied by the app.
-- Depends on 20261204170500_locale_and_photo_views.sql and
-- 20261204170600_stage_config.sql. Apply those first. See supabase/README.md.

do $$
begin
  if to_regclass('public.stage_config') is null then
    raise exception 'apply 20261204170500 and 20261204170600 before 20261205101200';
  end if;
end;
$$;

create table if not exists public.product_config (
  id boolean primary key default true check (id),
  caption_max_length integer not null,
  danger_min_factor numeric not null,
  danger_min_floor integer not null,
  danger_min_cap integer not null,
  danger_min_locks_at_upload boolean not null,
  uploads_per_day integer not null,
  max_live_photos integer not null,
  day_reset text not null,
  hidden_counts_as_live boolean not null,
  username_min_length integer not null,
  username_max_length integer not null,
  username_pattern text not null,
  username_reserved text[] not null,
  display_name_max_length integer not null,
  display_name_change_interval_days integer not null,
  wow_share_rounding text not null,
  wow_max_share numeric not null,
  wow_share_cap_applies_to_bin_r boolean not null,
  wow_danger_uses_share_cap boolean not null,
  wow_counts_toward_active_voters boolean not null,
  wow_value_in_bin integer not null,
  wow_notify_group_minutes integer not null,
  wow_push_max_per_day integer not null,
  min_age integer not null,
  email_verification_required boolean not null,
  email_unverified_cannot_vote_or_upload boolean not null,
  account_delete_grace_days integer not null,
  backup_retention_days integer not null,
  backup_redelete_purged_accounts_on_restore boolean not null,
  hidden_notify_owner boolean not null,
  report_autohide_threshold integer not null,
  report_autohide_distinct_reporters boolean not null,
  upload_auto_moderation boolean not null
);

insert into public.product_config (
  id,
  caption_max_length,
  danger_min_factor,
  danger_min_floor,
  danger_min_cap,
  danger_min_locks_at_upload,
  uploads_per_day,
  max_live_photos,
  day_reset,
  hidden_counts_as_live,
  username_min_length,
  username_max_length,
  username_pattern,
  username_reserved,
  display_name_max_length,
  display_name_change_interval_days,
  wow_share_rounding,
  wow_max_share,
  wow_share_cap_applies_to_bin_r,
  wow_danger_uses_share_cap,
  wow_counts_toward_active_voters,
  wow_value_in_bin,
  wow_notify_group_minutes,
  wow_push_max_per_day,
  min_age,
  email_verification_required,
  email_unverified_cannot_vote_or_upload,
  account_delete_grace_days,
  backup_retention_days,
  backup_redelete_purged_accounts_on_restore,
  hidden_notify_owner,
  report_autohide_threshold,
  report_autohide_distinct_reporters,
  upload_auto_moderation
) values (
  true,
  80,
  0.2,
  5,
  20,
  true,
  3,
  3,
  'midnight_Asia/Jerusalem',
  true,
  3,
  20,
  '^(?![.])(?!.*[.]$)(?!.*[.]{2})[a-z0-9._]{3,20}$',
  array['admin', 'wipe', 'support'],
  30,
  7,
  'floor',
  0.5,
  true,
  false,
  false,
  1,
  60,
  3,
  16,
  true,
  true,
  30,
  30,
  true,
  true,
  3,
  true,
  false
)
on conflict (id) do nothing;

alter table public.product_config enable row level security;
alter table public.product_config force row level security;
revoke all on table public.product_config from public, anon, authenticated;

alter table public.photos add column if not exists danger_min_downs integer;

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

-- Reads the factor, floor, and cap from product_config. Floor, then clamp.
create or replace function public.danger_min_downs(silver_like_goal integer)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select least(
    rules.danger_min_cap,
    greatest(
      rules.danger_min_floor,
      floor(silver_like_goal * rules.danger_min_factor)::integer
    )
  )
  from public.product_config as rules
  where rules.id;
$$;

revoke all on function public.danger_min_downs(integer) from public, anon;
grant execute on function public.danger_min_downs(integer) to authenticated;

-- Same rules as username.pattern. Does not replace username_is_valid.
create or replace function public.username_matches_config(value text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  rules public.product_config;
  candidate text;
begin
  select * into rules from public.product_config where id;
  candidate := lower(btrim(value));
  if candidate is null then
    return false;
  end if;
  if char_length(candidate) < rules.username_min_length
     or char_length(candidate) > rules.username_max_length then
    return false;
  end if;
  if left(candidate, 1) = '.' or right(candidate, 1) = '.' then
    return false;
  end if;
  if position('..' in candidate) > 0 then
    return false;
  end if;
  if candidate !~ '^[a-z0-9._]+$' then
    return false;
  end if;
  if candidate = any (rules.username_reserved) then
    return false;
  end if;
  return true;
end;
$$;

revoke all on function public.username_matches_config(text) from public;
grant execute on function public.username_matches_config(text) to anon, authenticated;

create or replace function public.photos_before_insert()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  stage_rules public.stage_config;
  product public.product_config;
begin
  if new.owner_id is distinct from auth.uid() then
    raise exception 'photo_owner_mismatch';
  end if;

  if new.storage_path is null
     or new.storage_path !~ ('^' || auth.uid()::text || '/[A-Za-z0-9_-]+\.jpe?g$') then
    raise exception 'photo_path_invalid';
  end if;

  select * into stage_rules from public.stage_rules();
  select * into product from public.product_rules();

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

-- Null danger_min_downs stays on the previous minimum. Existing photos are not rewritten.
create or replace function public.photo_should_open_grace(photo uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.photos as item
    join public.photo_private as hidden on hidden.photo_id = item.id
    where item.id = photo
      and item.stage in ('new', 'silver')
      and hidden.downs_count > item.likes_count
      and hidden.downs_count >= coalesce(
        item.danger_min_downs,
        (select grace_min_downs from public.stage_rules())
      )
  );
$$;

revoke all on function public.photo_should_open_grace(uuid) from public, anon, authenticated;
