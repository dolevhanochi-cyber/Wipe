-- Rolls back 20261216130000_ops_alerts_admin.sql (I-10): drops the admin read function.
-- Deletes no alert row. Not applied by the app.

begin;

drop function if exists public.admin_ops_alerts();

commit;
