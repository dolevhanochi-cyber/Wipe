-- v7.5.3 מגן I-9: revoke USAGE on schema private from anon and authenticated. Not applied by the app.
-- Rollback: supabase/rollback/20261215150000_private_schema_usage.down.sql.
--
-- private was granted USAGE to anon and authenticated by 20261205180000_pending_photos.sql and
-- 20261205200000_blocks.sql because two RLS helper functions live there and are executable by them:
-- private.owner_is_pending(uuid) and private.is_blocked_pair(uuid, uuid).
-- Checked in PGlite (tests/private-schema.mjs): after the revoke
--   - the RLS policies on photos, profiles and photo_private that call those helpers still work (same row
--     counts before and after, for anon and authenticated): policy expressions are stored parsed and are
--     not looked up by name at run time;
--   - a DIRECT call such as select private.is_blocked_pair(...) by authenticated is refused
--     ("permission denied for schema private").
-- The client never uses the private schema (no .schema('private') anywhere). The full jest suite and the
-- SQL suites are run after this change. service_role and the owner keep their access.

begin;

revoke usage on schema private from anon, authenticated;

commit;
