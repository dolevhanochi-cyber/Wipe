-- Rolls back 20261215140000_queue_row_retention.sql (I-8): drops the cleanup function and the retention
-- column. It deletes no queue row. Not applied by the app.

begin;

drop function if exists public.account_file_purge_queue_cleanup();
alter table public.product_config drop constraint if exists product_config_queue_retention_sane;
alter table public.product_config drop column if exists account_file_purge_queue_retention_days;

create or replace function public.product_rules()
returns public.product_config
language sql
stable
security definer
set search_path = ''
as $$
  select * from public.product_config where id;
$$;
revoke all on function public.product_rules() from public, anon;
grant execute on function public.product_rules() to authenticated;

commit;
