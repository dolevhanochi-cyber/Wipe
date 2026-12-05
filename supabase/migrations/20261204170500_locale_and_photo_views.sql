-- Phase 1. Not applied by the app. Adds the language column and the two
-- photo views from decision 16a. photo_public has no wipe-down fields.
-- photo_owner is only the caller's rows, and security_invoker keeps
-- photo_private's owner-only policy, including for admins.

alter table public.profiles
  add column if not exists locale text;

alter table public.profiles
  drop constraint if exists profiles_locale_known;

alter table public.profiles
  add constraint profiles_locale_known
  check (locale is null or locale in ('he', 'en'));

create or replace view public.photo_public
with (security_invoker = true) as
select
  id,
  owner_id,
  storage_path,
  caption,
  stage,
  likes_count,
  stage_reached_at,
  expires_at,
  created_at
from public.photos
where deleted_at is null;

create or replace view public.photo_owner
with (security_invoker = true) as
select
  photo.id,
  photo.owner_id,
  photo.storage_path,
  photo.caption,
  photo.stage,
  photo.likes_count,
  photo.stage_reached_at,
  photo.expires_at,
  photo.created_at,
  private.downs_count,
  private.grace_until
from public.photos as photo
join public.photo_private as private on private.photo_id = photo.id
where photo.deleted_at is null
  and photo.owner_id = (select auth.uid());

revoke all on public.photo_public from public, anon, authenticated;
revoke all on public.photo_owner from public, anon, authenticated;
grant select on public.photo_public to anon, authenticated;
grant select on public.photo_owner to authenticated;
