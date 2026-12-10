-- מגן M-10: deleting an account must also delete its files. Not applied by the app.
-- Rollback: supabase/rollback/20261214110000_account_file_purge.down.sql.
-- Depends on 20261205130000_account_deletion.sql, 20261212130000_stage_job.sql (job context) and
-- 20261213110000_photo_quarantine.sql (the quarantine bucket).
--
-- Until now purge_expired_accounts() deleted the auth.users row (rows cascade, soft-deleted and
-- quarantined ones too) but no file: every file under <uid>/ in the Storage buckets photos, avatars and
-- quarantine stayed behind as an orphan. SQL cannot remove a file, so:
--   1. purge_expired_accounts() now writes each purged user id into private.account_file_purge_queue in
--      the SAME statement that deletes the account (nothing can be purged without being queued).
--   2. The Edge Function supabase/functions/purge-account-files (service role, called with the CRON_SECRET,
--      L-26) claims queued ids through public.account_file_purge_claim(), lists and removes every object
--      under <uid>/ in the three buckets through the Storage API, then calls account_file_purge_done().
--      A failure is recorded (account_file_purge_failed) and retried; a claim lease of 15 minutes and a
--      limit of 10 attempts keep it safe to run twice or after a crash. Removing an already removed file is
--      not an error, so the whole thing is idempotent.
--   3. Nothing runs while the flags are off:
--        product_config.account_purge_enabled       (existing, false) the purge itself
--        product_config.account_file_purge_enabled  (new, false)      the file removal
--      A CHECK refuses account_purge_enabled = true without account_file_purge_enabled, so accounts can
--      never again be purged without their files being queued for removal. The claim RPC returns nothing
--      while either flag is off.
--   4. quarantine_retention_days (new, NULL) is the retention of quarantined files of LIVE accounts.
--      It is configuration only: NO code reads it to delete anything and NULL means "keep forever".
--      Dolev has not decided it. Removing quarantined files after a retention period is not built.
--
-- NOTHING HERE DELETES A FILE. It only records who must have their files deleted and lets the (not
-- deployed) function do it once Dolev approves both the deployment and the flags.

begin;

do $$
begin
  if to_regprocedure('private.require_job_context()') is null
     or to_regprocedure('public.purge_expired_accounts()') is null then
    raise exception 'apply 20261205130000_account_deletion.sql and 20261212130000_stage_job.sql first';
  end if;
  if not exists (select 1 from storage.buckets where id = 'quarantine') then
    raise exception 'apply 20261213110000_photo_quarantine.sql first';
  end if;
end;
$$;

alter table public.product_config add column if not exists account_file_purge_enabled boolean not null default false;
alter table public.product_config add column if not exists quarantine_retention_days integer;

alter table public.product_config drop constraint if exists product_config_quarantine_retention_sane;
alter table public.product_config add constraint product_config_quarantine_retention_sane
  check (quarantine_retention_days is null or quarantine_retention_days >= 1);
alter table public.product_config drop constraint if exists product_config_purge_needs_file_purge;
alter table public.product_config add constraint product_config_purge_needs_file_purge
  check (not account_purge_enabled or account_file_purge_enabled);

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

create schema if not exists private;

create table if not exists private.account_file_purge_queue (
  user_id uuid primary key,
  queued_at timestamptz not null default now(),
  claimed_at timestamptz,
  attempts integer not null default 0,
  last_error text,
  done_at timestamptz,
  counts jsonb,
  constraint account_file_purge_queue_attempts check (attempts >= 0)
);
alter table private.account_file_purge_queue enable row level security;
alter table private.account_file_purge_queue force row level security;
revoke all on table private.account_file_purge_queue from public, anon, authenticated;
create index if not exists account_file_purge_queue_open_idx
  on private.account_file_purge_queue (queued_at) where done_at is null;

-- The purge: same as before (nothing happens while the flag is off), now also queues the files.
create or replace function public.purge_expired_accounts()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  rules public.product_config;
  removed integer := 0;
begin
  perform private.require_job_context();
  select * into rules from public.product_config where id;
  if rules.account_purge_enabled is not true or rules.account_file_purge_enabled is not true then
    return 0;
  end if;

  with gone as (
    delete from auth.users as account
    using public.profiles as person
    where person.id = account.id
      and person.deletion_requested_at is not null
      and person.deletion_requested_at < now() - make_interval(days => rules.account_delete_grace_days)
    returning account.id
  ), queued as (
    insert into private.account_file_purge_queue (user_id)
    select id from gone
    on conflict (user_id) do update
      set queued_at = now(), claimed_at = null, attempts = 0, last_error = null, done_at = null, counts = null
    returning 1
  )
  select count(*)::integer into removed from gone;
  return removed;
end;
$$;
revoke all on function public.purge_expired_accounts() from public, anon, authenticated;

-- Is the file removal allowed right now? Both flags.
create or replace function public.account_file_purge_enabled()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  rules public.product_config;
begin
  perform private.require_job_context();
  select * into rules from public.product_config where id;
  return rules.account_purge_enabled is true and rules.account_file_purge_enabled is true;
end;
$$;

-- Hands out up to max_rows purged accounts whose files still have to be removed. Nothing while a flag is
-- off. A row claimed less than 15 minutes ago is skipped (another run is on it); a row that failed 10
-- times is left for a human (see account_file_purge_status).
create or replace function public.account_file_purge_claim(max_rows integer default 20)
returns table (user_id uuid, attempts integer)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  rules public.product_config;
begin
  perform private.require_job_context();
  select * into rules from public.product_config where id;
  if rules.account_purge_enabled is not true or rules.account_file_purge_enabled is not true then
    return;
  end if;
  return query
  update private.account_file_purge_queue as item
  set claimed_at = now(), attempts = item.attempts + 1
  where item.user_id in (
    select open.user_id
    from private.account_file_purge_queue as open
    where open.done_at is null
      and open.attempts < 10
      and (open.claimed_at is null or open.claimed_at < now() - interval '15 minutes')
    order by open.queued_at
    limit least(greatest(coalesce(max_rows, 20), 1), 100)
    for update skip locked
  )
  returning item.user_id, item.attempts;
end;
$$;

create or replace function public.account_file_purge_done(target uuid, removed_counts jsonb default null)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.require_job_context();
  update private.account_file_purge_queue
  set done_at = now(), claimed_at = null, last_error = null, counts = removed_counts
  where user_id = target and done_at is null;
  return found;
end;
$$;

create or replace function public.account_file_purge_failed(target uuid, reason text default null)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.require_job_context();
  update private.account_file_purge_queue
  set claimed_at = null, last_error = left(coalesce(reason, 'failed'), 200)
  where user_id = target and done_at is null;
  return found;
end;
$$;

-- Counts only (no ids), for a human or a dashboard.
create or replace function public.account_file_purge_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_job_context();
  return (
    select jsonb_build_object(
      'pending', count(*) filter (where done_at is null and attempts < 10),
      'stuck', count(*) filter (where done_at is null and attempts >= 10),
      'done', count(*) filter (where done_at is not null)
    )
    from private.account_file_purge_queue
  );
end;
$$;

revoke all on function public.account_file_purge_enabled() from public, anon, authenticated;
revoke all on function public.account_file_purge_claim(integer) from public, anon, authenticated;
revoke all on function public.account_file_purge_done(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.account_file_purge_failed(uuid, text) from public, anon, authenticated;
revoke all on function public.account_file_purge_status() from public, anon, authenticated;
grant execute on function public.account_file_purge_enabled() to service_role;
grant execute on function public.account_file_purge_claim(integer) to service_role;
grant execute on function public.account_file_purge_done(uuid, jsonb) to service_role;
grant execute on function public.account_file_purge_failed(uuid, text) to service_role;
grant execute on function public.account_file_purge_status() to service_role;

commit;
