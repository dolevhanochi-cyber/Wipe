-- Rolls back 20261216110000_guard_counters_definer.sql (I-11): public.photos_guard_counters() is SECURITY
-- INVOKER again and private.job_context() loses the role-GUC check, both as in 20261212130000_stage_job.sql. Not applied by the app.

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
     and current_user not in ('anon', 'authenticated');
end;
$$;
revoke all on function private.job_context() from public, anon, authenticated;

create or replace function public.photos_guard_counters()
returns trigger
language plpgsql
security invoker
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
