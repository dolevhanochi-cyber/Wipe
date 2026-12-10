-- מגן L-22: the stage job and the client recycle bin turn on only together.
-- Not applied by the app. Rollback: supabase/rollback/20261213120000_bin_job_together.down.sql.
-- Depends on 20261212130000_stage_job.sql.
--
-- The stage job (product_config.stage_job_enabled) is what fills the recycle bin. The bin screen is
-- the client flag recycleBinEnabled in src/lib/product-config.ts (a build-time constant the
-- database cannot read). recycle_bin_client_live is the database's record that the client build with
-- recycleBinEnabled = true is deployed. A CHECK constraint keeps the two equal, so neither can be on
-- without the other: turn both on in ONE statement, both off in one statement.
--   update public.product_config set recycle_bin_client_live = true, stage_job_enabled = true;

begin;

do $$
begin
  if to_regclass('public.product_config') is null
     or not exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'product_config' and column_name = 'stage_job_enabled'
     ) then
    raise exception 'apply 20261212130000_stage_job.sql before 20261213120000_bin_job_together.sql';
  end if;
end;
$$;

alter table public.product_config add column if not exists recycle_bin_client_live boolean not null default false;

alter table public.product_config drop constraint if exists product_config_bin_and_job_together;
alter table public.product_config add constraint product_config_bin_and_job_together
  check (recycle_bin_client_live = stage_job_enabled);

commit;
