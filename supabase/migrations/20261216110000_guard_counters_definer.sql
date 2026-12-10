-- v7.5.4 מגן I-11: public.photos_guard_counters() becomes SECURITY DEFINER. Not applied by the app.
-- Rollback: supabase/rollback/20261216110000_guard_counters_definer.down.sql.
--
-- Why: the function calls private.job_context(). As SECURITY INVOKER it runs with the caller's rights, so it
-- depended on the caller having USAGE on schema private (and execute on job_context). I-9
-- (20261215150000) revoked USAGE from anon and authenticated. Checked: nothing reaches the trigger as a client today
-- (clients have no UPDATE privilege on these columns, and the wow / reaction / bin writers are SECURITY DEFINER
-- functions), so nothing broke, but a future grant would have failed with "permission denied for schema private"
-- instead of the intended "photo_counters_protected". As SECURITY DEFINER with search_path '' the guard no longer
-- depends on the caller's schema rights. Same body as 20261212130000_stage_job.sql otherwise.
--
-- Found while testing this (tests/guard-counters.mjs): inside a SECURITY DEFINER function current_user is the
-- owner, so the "current_user not in (anon, authenticated)" part of private.job_context() is always true there.
-- A request without JWT claims (role anon, no sub) would then have passed the guard. The same is true for every
-- definer RPC that starts with private.require_job_context() (they are also revoked from clients, so unreachable,
-- but the guard should not rely on that). So this migration ALSO adds to private.job_context() a check of the
-- request role GUC (current_setting('role'): PostgREST runs SET LOCAL ROLE anon / authenticated, and the GUC
-- survives a SECURITY DEFINER call). 'none' (migrations, pg_cron, the owner connection) and service_role still
-- pass. The rollback restores the previous job_context().

begin;

create or replace function private.job_context()
returns boolean
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  claims jsonb;
  claim_role text;
  claim_sub text;
begin
  begin
    claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  exception when others then
    claims := null;
  end;
  claim_role := coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), claims ->> 'role');
  claim_sub := coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), claims ->> 'sub');
  return claim_sub is null
     and coalesce(claim_role, '') not in ('anon', 'authenticated')
     and session_user not in ('anon', 'authenticated')
     and current_user not in ('anon', 'authenticated')
     -- I-11: current_user is the function owner inside a SECURITY DEFINER caller, so also look at the role the
     -- request was set to (PostgREST does SET LOCAL ROLE; the GUC survives a SECURITY DEFINER call).
     and coalesce(nullif(current_setting('role', true), 'none'), '') not in ('anon', 'authenticated');
end;
$$;
revoke all on function private.job_context() from public, anon, authenticated;

create or replace function public.photos_guard_counters()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(current_setting('wipe.counters_writer', true), '') = 'on' then
    return new;
  end if;
  -- No JWT of any user or anon: migrations and service jobs (I-3).
  if private.job_context() then
    return new;
  end if;
  if new.wow_count is distinct from old.wow_count
     or new.reaction_counts is distinct from old.reaction_counts
     or new.bin_entered_at is distinct from old.bin_entered_at
     or new.bin_ends_at is distinct from old.bin_ends_at then
    raise exception 'photo_counters_protected';
  end if;
  return new;
end;
$$;
revoke all on function public.photos_guard_counters() from public, anon, authenticated;

commit;
