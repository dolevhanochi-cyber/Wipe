-- Rolls back 20261217120000_cron_schedule_explicit.sql: drops the two explicit scheduling functions.
-- It does not unschedule anything (run `select private.unschedule_edge_function_jobs();` first if the jobs
-- should go too). Not applied by the app.

begin;

drop function if exists private.schedule_edge_function_jobs();
drop function if exists private.unschedule_edge_function_jobs();

commit;
