-- Rolls back 20261217140000_terms_consent.sql: drops accept_terms(), the trigger, its function,
-- the version check, the allow-list (v7.8a L-36) and the two columns. The recorded versions are lost. Not applied by the app.

begin;

drop function if exists public.accept_terms(text);
drop trigger if exists profiles_record_terms on public.profiles;
drop function if exists public.profiles_record_terms();
drop function if exists private.terms_version_ok(text);
drop table if exists private.terms_versions;
alter table public.profiles drop column if exists terms_accepted_at;
alter table public.profiles drop column if exists terms_version;

commit;
