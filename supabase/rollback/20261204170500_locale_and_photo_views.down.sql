-- Rolls back 20261204170500_locale_and_photo_views.sql. Does not delete photos.
begin;

revoke all on public.photo_owner from public, anon, authenticated;
revoke all on public.photo_public from public, anon, authenticated;
drop view if exists public.photo_owner;
drop view if exists public.photo_public;

alter table public.profiles drop constraint if exists profiles_locale_known;
alter table public.profiles drop column if exists locale;

commit;
