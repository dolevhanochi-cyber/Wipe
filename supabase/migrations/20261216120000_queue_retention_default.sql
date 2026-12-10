-- v7.5.4 (I-8): the default retention of FINISHED rows in private.account_file_purge_queue is 30 days
-- instead of NULL (= keep forever).
--
-- What this changes, and what it does not:
--   * It changes the column default, and sets the one existing config row to 30 when it is still NULL.
--   * It deletes nothing. public.account_file_purge_queue_cleanup() is manual (not scheduled) and
--     service-only, and it only ever deletes rows that are DONE and older than the retention.
--     Open or stuck rows are never deleted, at any setting.
--   * Setting the value back to NULL still means "keep forever". The CHECK (>= 1) stays.

begin;

alter table public.product_config
  alter column account_file_purge_queue_retention_days set default 30;

update public.product_config
set account_file_purge_queue_retention_days = 30
where account_file_purge_queue_retention_days is null;

commit;
