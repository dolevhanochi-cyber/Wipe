-- Rolls back 20261205180000_pending_photos.sql.
-- Restores the deletion-pending photo policy from 20261205130000
-- and the NOT VALID avatar check from 20261205170000.
-- Does not delete profiles or photos.
begin;

drop trigger if exists profiles_avatar_ref on public.profiles;
drop function if exists public.guard_avatar_ref();

alter table public.profiles drop constraint if exists profiles_avatar_ref;
alter table public.profiles
  add constraint profiles_avatar_ref
  check (public.avatar_ref_allowed(id, avatar_url)) not valid;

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
      or not exists (
        select 1
        from public.profiles as owner
        where owner.id = photos.owner_id
          and owner.deletion_requested_at is not null
      )
    )
  );

drop function if exists public.owner_is_pending(uuid);
drop function if exists private.owner_is_pending(uuid);

-- Drop private only when nothing remains in it. RESTRICT would abort this
-- whole down if a later migration still keeps a function there.
do $$
begin
  if to_regnamespace('private') is not null
     and not exists (
       select 1
       from pg_proc as fn
       join pg_namespace as ns on ns.oid = fn.pronamespace
       where ns.nspname = 'private'
     )
     and not exists (
       select 1
       from pg_class as rel
       join pg_namespace as ns on ns.oid = rel.relnamespace
       where ns.nspname = 'private'
     )
  then
    drop schema private restrict;
  end if;
end
$$;

commit;
