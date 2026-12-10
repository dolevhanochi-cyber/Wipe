-- Rolls back 20261216120000_queue_retention_default.sql (I-8): the default goes back to NULL
-- (= keep forever) and a retention of exactly 30 goes back to NULL. NULL is the side that keeps more
-- rows, so this can never cause a deletion. A custom value (not 30) is left alone. Deletes no queue row.
-- Not applied by the app.

begin;

alter table public.product_config
  alter column account_file_purge_queue_retention_days drop default;

update public.product_config
set account_file_purge_queue_retention_days = null
where account_file_purge_queue_retention_days = 30;

commit;
