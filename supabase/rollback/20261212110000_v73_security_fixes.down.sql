-- Rolls back 20261212110000_v73_security_fixes.sql.
-- Restores the v7.3 lock and unlock triggers, give_wow, set_reaction and wows_given_today,
-- and drops the counter guard, the delete triggers and private.wow_spent (its rows are a
-- short-lived daily-limit log; losing them only gives a giver back wows on deleted photos today).
-- Not applied by the app.

begin;

drop trigger if exists reactions_after_delete on public.reactions;
drop function if exists private.reactions_after_delete();
drop trigger if exists wows_after_delete on public.wows;
drop function if exists private.wows_after_delete();

create or replace function private.wows_given_today(giver uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from public.wows
  where giver_id = giver
    and created_at >= private.wow_day_start((select rules.wow_timezone from public.product_config as rules where rules.id));
$$;
revoke all on function private.wows_given_today(uuid) from public, anon, authenticated;

drop table if exists private.wow_spent;

do $unwrap$
declare
  body text;
begin
  body := pg_catalog.pg_get_functiondef('public.give_wow(uuid)'::regprocedure);
  body := replace(body, E'  perform private.counters_write(true);\n', '');
  body := replace(body, E'  perform private.counters_write(false);\n', '');
  execute body;
  body := pg_catalog.pg_get_functiondef('public.set_reaction(uuid, smallint)'::regprocedure);
  body := replace(body, E'  perform private.counters_write(true);\n', '');
  body := replace(body, E'\n  perform private.counters_write(false);', '');
  execute body;
end;
$unwrap$;
revoke all on function public.give_wow(uuid) from public, anon;
grant execute on function public.give_wow(uuid) to authenticated;
revoke all on function public.set_reaction(uuid, smallint) from public, anon;
grant execute on function public.set_reaction(uuid, smallint) to authenticated;

drop trigger if exists photos_guard_counters on public.photos;
drop function if exists public.photos_guard_counters();
drop function if exists private.counters_write(boolean);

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
    update public.profiles
    set wow_unlocked_at = now()
    where id = new.owner_id
      and wow_unlocked_at is null;
    get diagnostics changed = row_count;
    if changed > 0 then
      insert into public.owner_notices (owner_id, photo_id, kind)
      values (new.owner_id, new.id, 'wow_unlocked');
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.photos_unlock_wow() from public, anon, authenticated;

create or replace function public.profiles_lock_wow_unlock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null then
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

commit;
