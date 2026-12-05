-- Photos of a deletion-pending account are hidden from anon and from
-- other users. The old policy asked profiles under RLS, and RLS hides
-- the pending row, so the subquery found nothing and the photo stayed
-- visible. owner_is_pending reads profiles as definer.
--
-- A legacy avatar_url that fails the CHECK blocked every later UPDATE,
-- including account deletion. The CHECK is replaced by a trigger that
-- runs only when avatar_url itself changes. Existing rows are not rewritten.
--
-- Anon can execute the helpers that anon-readable policies call.
-- is_admin() stays revoked from anon.
-- Not applied by the app.
-- owner_is_pending lives in schema private so PostgREST /rpc cannot see it.

create schema if not exists private;
revoke all on schema private from public;
revoke all on schema private from anon, authenticated;
grant usage on schema private to anon, authenticated;

create or replace function private.owner_is_pending(owner uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = owner
      and deletion_requested_at is not null
  );
$$;

revoke all on function private.owner_is_pending(uuid) from public;
revoke all on function private.owner_is_pending(uuid) from anon, authenticated;
grant execute on function private.owner_is_pending(uuid) to anon, authenticated;
drop function if exists public.owner_is_pending(uuid);

revoke all on function public.viewer_is_admin() from public;
grant execute on function public.viewer_is_admin() to anon, authenticated;

drop policy if exists photos_select_active on public.photos;
create policy photos_select_active
  on public.photos
  for select
  to anon, authenticated
  using (
    deleted_at is null
    and (
      hidden_at is null
      or owner_id = (select auth.uid())
      or public.viewer_is_admin()
    )
    and (
      owner_id = (select auth.uid())
      or public.viewer_is_admin()
      or not private.owner_is_pending(owner_id)
    )
  );

create or replace function public.guard_avatar_ref()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.avatar_url is not distinct from old.avatar_url then
    return new;
  end if;

  if not public.avatar_ref_allowed(new.id, new.avatar_url) then
    raise exception 'avatar_ref_invalid';
  end if;

  return new;
end;
$$;

revoke all on function public.guard_avatar_ref() from public, anon, authenticated;

alter table public.profiles drop constraint if exists profiles_avatar_ref;

drop trigger if exists profiles_avatar_ref on public.profiles;
create trigger profiles_avatar_ref
  before insert or update on public.profiles
  for each row execute function public.guard_avatar_ref();
