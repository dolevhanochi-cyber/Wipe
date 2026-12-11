-- Rolls back 20261217130000_avatar_face.sql: drops profiles.avatar_face and its check.
-- The chosen faces are lost; avatar_url and every other column stay. Not applied by the app.

begin;

alter table public.profiles drop constraint if exists profiles_avatar_face_range;
alter table public.profiles drop column if exists avatar_face;

commit;
