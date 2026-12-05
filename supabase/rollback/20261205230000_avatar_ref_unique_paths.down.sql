-- Restores public.avatar_ref_allowed from 20261205170000_avatar_ref.sql.
-- Does not rewrite profile rows or delete avatar files.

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
