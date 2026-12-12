-- Rolls back 20261218130000_profile_bio.sql. Not applied by the app.
-- Drops every bio written so far (the column goes). Export them first if they matter.

begin;

drop function if exists public.set_bio(text);
drop trigger if exists profiles_clean_bio on public.profiles;
drop function if exists public.profiles_clean_bio();
alter table public.profiles drop constraint if exists profiles_bio_clean;
alter table public.profiles drop constraint if exists profiles_bio_length;
drop function if exists private.clean_bio(text);
drop function if exists private.bio_grapheme_count(text);
drop function if exists private.bio_is_extend(integer);
alter table public.profiles drop column if exists bio;

commit;
