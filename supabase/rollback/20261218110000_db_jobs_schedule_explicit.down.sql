-- Rolls back 20261218110000_db_jobs_schedule_explicit.sql: drops the two hand-run functions. Jobs that were
-- already scheduled stay scheduled (unschedule them first with private.unschedule_db_jobs() if wanted).
-- Not applied by the app.

begin;

drop function if exists private.schedule_db_jobs();
drop function if exists private.unschedule_db_jobs();

commit;
