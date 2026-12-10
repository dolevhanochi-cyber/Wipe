-- Rolls back 20261215150000_private_schema_usage.sql (I-9): gives USAGE on schema private back to anon and
-- authenticated, as it was after 20261205180000 and 20261205200000. Not applied by the app.

begin;

grant usage on schema private to anon, authenticated;

commit;
