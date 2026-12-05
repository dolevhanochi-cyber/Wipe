-- Rolls back 20261204170500_locale_and_photo_views.sql. Does not delete photos.
-- Safe to run more than once: revoke only while the view still exists.
begin;

do $$
begin
  if to_regclass('public.photo_owner') is not null then
    execute 'revoke all on public.photo_owner from public, anon, authenticated';
  end if;
  if to_regclass('public.photo_public') is not null then
    execute 'revoke all on public.photo_public from public, anon, authenticated';
  end if;
end $$;

drop view if exists public.photo_owner;
drop view if exists public.photo_public;

alter table public.profiles drop constraint if exists profiles_locale_known;
alter table public.profiles drop column if exists locale;

commit;
