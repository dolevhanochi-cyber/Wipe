-- Rolls back 20261214120000_cron_secret_invocations.sql (מגן L-26): unschedules the two jobs and drops the
-- helper functions. It does not touch Vault (the secrets wipe_cron_secret and wipe_functions_base_url, if
-- Dolev created them, stay until he deletes them himself) and it deletes no data.
-- Run it FIRST in the chain (newest), before 20261214110000_account_file_purge.down.sql. Not applied by the app.

begin;

do $cron$
begin
  if to_regnamespace('cron') is not null then
    if exists (select 1 from cron.job where jobname = 'wipe-quarantine-photos') then
      perform cron.unschedule('wipe-quarantine-photos');
    end if;
    if exists (select 1 from cron.job where jobname = 'wipe-account-file-purge') then
      perform cron.unschedule('wipe-account-file-purge');
    end if;
  end if;
end;
$cron$;

drop function if exists private.run_account_file_purge_call();
drop function if exists private.run_quarantine_photos_call();
drop function if exists private.call_edge_function(text);

commit;
