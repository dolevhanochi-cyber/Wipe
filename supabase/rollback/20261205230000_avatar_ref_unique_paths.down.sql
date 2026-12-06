-- Restores public.avatar_ref_allowed from 20261205170000_avatar_ref.sql.
-- Does not rewrite profile rows or delete avatar files.
-- Aborts if a profile still stores {id}/<uuid>.jpg, .png, or .webp. Narrowing
-- the check while that row exists would reject later profile updates, including
-- account deletion.

begin;

do $$
begin
  if exists (
    select 1
    from public.profiles
    where avatar_url ~ (
      '^'
      || id::text
      || '/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\.(jpg|png|webp)$'
    )
  ) then
    raise exception 'avatar_uuid_paths_remain: a profile stores {id}/<uuid>.jpg, .png, or .webp. Remove that path before narrowing the check, or profile update and account deletion will fail.';
  end if;
end
$$;

create or replace function public.avatar_ref_allowed(profile_id uuid, value text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select value is null
    or value = profile_id::text || '/avatar'
    or value ~ (
      '^https://zzrmqcyciiucdwgyehfn\.supabase\.co/storage/v1/object/public/avatars/'
      || profile_id::text
      || '/avatar(\?v=[0-9]+)?$'
    );
$$;

revoke all on function public.avatar_ref_allowed(uuid, text) from public;

commit;
