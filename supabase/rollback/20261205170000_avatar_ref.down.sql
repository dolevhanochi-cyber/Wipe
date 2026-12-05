-- Rolls back 20261205170000_avatar_ref.sql.
-- Does not change or delete avatar files or profile rows.
begin;

alter table public.profiles drop constraint if exists profiles_avatar_ref;
drop function if exists public.avatar_ref_allowed(uuid, text);

commit;
