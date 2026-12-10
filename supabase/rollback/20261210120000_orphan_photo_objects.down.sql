-- Removes public.orphan_photo_objects from 20261210120000_orphan_photo_objects.sql.
-- Does not touch any photo row or storage object.

drop function if exists public.orphan_photo_objects(interval, integer);
