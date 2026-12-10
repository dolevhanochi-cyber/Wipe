-- Rolls back 20261215110000_staging_sweep_report.sql (v7.5.3 M-11). Drops the list function only. It deletes
-- no file, bucket or row. Not applied by the app.

begin;

drop function if exists public.old_upload_staging_objects(interval, integer);

commit;
