-- Rolls back 20261213120000_bin_job_together.sql (מגן L-22): drops the constraint and the
-- recycle_bin_client_live column. Refuses while the flag is on (turn the stage job and the client bin
-- off together first); with the force set in the same transaction it goes ahead (L-24):
--   begin;
--   set local wipe.rollback_force = 'on';
--   -- then this file
-- Run it FIRST in the chain (newest first), before 20261213110000_photo_quarantine.down.sql.
-- Not applied by the app.

begin;

do $$
begin
  if coalesce(current_setting('wipe.rollback_force', true), '') <> 'on'
     and exists (select 1 from public.product_config where recycle_bin_client_live) then
    raise exception 'bin_client_live_on: turn stage_job_enabled and recycle_bin_client_live off together first. Use set local wipe.rollback_force = on to roll back anyway.';
  end if;
end;
$$;

alter table public.product_config drop constraint if exists product_config_bin_and_job_together;
alter table public.product_config drop column if exists recycle_bin_client_live;

-- L-24: never leave the force on in the session.
select set_config('wipe.rollback_force', 'off', false);

commit;
