-- מגן v7.3 findings (GO with low findings, /workspace/wipe-security/REPORT.md section v7.3).
-- Not applied by the app. Rollback: supabase/rollback/20261212110000_v73_security_fixes.down.sql.
-- The reviewed v7.3 migrations are not edited; this file replaces functions on top of them.
--
-- L-17: profiles_lock_wow_unlock let the unlock through only without a JWT. Now it also lets
--       through the one update photos_unlock_wow makes: that trigger sets a transaction-local
--       flag around its update, and the lock trigger checks the flag AND that it runs nested
--       inside another trigger (pg_trigger_depth() > 1). A direct client update is depth 1,
--       and PostgREST does not expose set_config, so a client cannot fake either.
-- L-18: deleting wows or reactions (for example the giver's account cascade) now keeps
--       photos.wow_count, photo_private.bin_wows and photos.reaction_counts in step. A wow whose
--       photo is deleted still counts toward the giver's daily limit (private.wow_spent).
-- I-1:  a BEFORE UPDATE trigger guards wow_count, reaction_counts, bin_entered_at and bin_ends_at.
--       Only the definer functions that own them may change them (transaction-local flag
--       wipe.counters_writer = 'on', set by those functions), plus the database owner
--       without a JWT (migrations, the stage job under pg_cron).
--       The rollbacks of 120000 and 130000 now also stop while wows / reactions rows exist.

begin;

-- L-17 -------------------------------------------------------------------------------
create or replace function public.profiles_lock_wow_unlock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null then
    -- The unlock written by photos_unlock_wow (nested trigger, flag set by it) is kept.
    if tg_op = 'UPDATE'
       and pg_catalog.pg_trigger_depth() > 1
       and coalesce(current_setting('wipe.wow_unlock_writer', true), '') = 'on'
       and old.wow_unlocked_at is null
       and new.wow_unlocked_at is not null then
      return new;
    end if;
    if tg_op = 'INSERT' then
      new.wow_unlocked_at := null;
    else
      new.wow_unlocked_at := old.wow_unlocked_at;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.profiles_lock_wow_unlock() from public, anon, authenticated;

create or replace function public.photos_unlock_wow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed integer;
begin
  if old.stage = 'new' and new.stage in ('silver', 'gold', 'star') then
    perform pg_catalog.set_config('wipe.wow_unlock_writer', 'on', true);
    update public.profiles
    set wow_unlocked_at = now()
    where id = new.owner_id
      and wow_unlocked_at is null;
    get diagnostics changed = row_count;
    perform pg_catalog.set_config('wipe.wow_unlock_writer', 'off', true);
    if changed > 0 and exists (
      select 1 from public.profiles where id = new.owner_id and wow_unlocked_at is not null
    ) then
      insert into public.owner_notices (owner_id, photo_id, kind)
      values (new.owner_id, new.id, 'wow_unlocked');
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.photos_unlock_wow() from public, anon, authenticated;

-- I-1 guard --------------------------------------------------------------------------
-- Writers of the guarded columns wrap their own update in this flag.
create or replace function private.counters_write(enabled boolean)
returns void
language sql
volatile
set search_path = ''
as $$
  select pg_catalog.set_config('wipe.counters_writer', case when enabled then 'on' else 'off' end, true);
$$;
revoke all on function private.counters_write(boolean) from public, anon, authenticated;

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
  -- No JWT: migrations and the stage job running as the database owner.
  if (select auth.uid()) is null and current_user not in ('anon', 'authenticated') then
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

drop trigger if exists photos_guard_counters on public.photos;
create trigger photos_guard_counters
  before update of wow_count, reaction_counts, bin_entered_at, bin_ends_at on public.photos
  for each row execute function public.photos_guard_counters();

-- give_wow and set_reaction (as in 20261211140000) with the writer flag around their own update.
do $wrap$
declare
  body text;
begin
  -- Wrap the existing definitions instead of copying them, so the reviewed rules stay identical.
  body := pg_catalog.pg_get_functiondef('public.give_wow(uuid)'::regprocedure);
  body := replace(
    body,
    E'  update public.photos as photo\n  set wow_count = photo.wow_count + 1',
    E'  perform private.counters_write(true);\n  update public.photos as photo\n  set wow_count = photo.wow_count + 1'
  );
  body := replace(
    body,
    E'  returning photo.wow_count into new_count;\n',
    E'  returning photo.wow_count into new_count;\n  perform private.counters_write(false);\n'
  );
  if position('private.counters_write(true)' in body) = 0 or position('private.counters_write(false)' in body) = 0 then
    raise exception 'give_wow body changed: the counters flag could not be added';
  end if;
  execute body;

  body := pg_catalog.pg_get_functiondef('public.set_reaction(uuid, smallint)'::regprocedure);
  body := replace(
    body,
    E'  update public.photos as photo set reaction_counts = counts where photo.id = target;',
    E'  perform private.counters_write(true);\n  update public.photos as photo set reaction_counts = counts where photo.id = target;\n  perform private.counters_write(false);'
  );
  if position('private.counters_write(true)' in body) = 0 then
    raise exception 'set_reaction body changed: the counters flag could not be added';
  end if;
  execute body;
end;
$wrap$;

revoke all on function public.give_wow(uuid) from public, anon;
grant execute on function public.give_wow(uuid) to authenticated;
revoke all on function public.set_reaction(uuid, smallint) from public, anon;
grant execute on function public.set_reaction(uuid, smallint) to authenticated;

-- L-18 -------------------------------------------------------------------------------
-- Wows whose photo is gone still count toward the giver's daily limit.
create table if not exists private.wow_spent (
  giver_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null
);
create index if not exists wow_spent_giver_idx on private.wow_spent (giver_id, created_at desc);
revoke all on table private.wow_spent from public, anon, authenticated;

create or replace function private.wows_given_today(giver uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  with day_start as (
    select private.wow_day_start((select rules.wow_timezone from public.product_config as rules where rules.id)) as at
  )
  select (
    (select count(*) from public.wows, day_start where giver_id = giver and created_at >= day_start.at)
    + (select count(*) from private.wow_spent, day_start where giver_id = giver and created_at >= day_start.at)
  )::integer;
$$;
revoke all on function private.wows_given_today(uuid) from public, anon, authenticated;

create or replace function private.wows_after_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.photos where id = old.photo_id) then
    perform private.counters_write(true);
    update public.photos
    set wow_count = greatest(wow_count - 1, 0)
    where id = old.photo_id;
    perform private.counters_write(false);
    if old.in_bin then
      update public.photo_private
      set bin_wows = greatest(bin_wows - 1, 0)
      where photo_id = old.photo_id;
    end if;
  elsif exists (select 1 from public.profiles where id = old.giver_id) then
    -- The photo was deleted. The giver used the wow, so it stays in today's count.
    delete from private.wow_spent where giver_id = old.giver_id and created_at < now() - interval '2 days';
    insert into private.wow_spent (giver_id, created_at) values (old.giver_id, old.created_at);
  end if;
  return old;
end;
$$;
revoke all on function private.wows_after_delete() from public, anon, authenticated;

drop trigger if exists wows_after_delete on public.wows;
create trigger wows_after_delete
  after delete on public.wows
  for each row execute function private.wows_after_delete();

create or replace function private.reactions_after_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  counts jsonb;
begin
  if not exists (select 1 from public.photos where id = old.photo_id) then
    return old;
  end if;
  select coalesce(jsonb_object_agg(grouped.face::text, grouped.n), '{}'::jsonb) into counts
  from (
    select reaction.face, count(*)::integer as n
    from public.reactions as reaction
    where reaction.photo_id = old.photo_id
    group by reaction.face
  ) as grouped;
  perform private.counters_write(true);
  update public.photos set reaction_counts = counts where id = old.photo_id;
  perform private.counters_write(false);
  return old;
end;
$$;
revoke all on function private.reactions_after_delete() from public, anon, authenticated;

drop trigger if exists reactions_after_delete on public.reactions;
create trigger reactions_after_delete
  after delete on public.reactions
  for each row execute function private.reactions_after_delete();

commit;
