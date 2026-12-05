-- A cleaned avatar is stored at {id}/<uuid>.jpg, .png, or .webp.
-- {id}/avatar and the older public URL for that same path stay valid.
-- 20261205170000_avatar_ref.sql is left as it was. Not applied by the app.

create or replace function public.avatar_ref_allowed(profile_id uuid, value text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select value is null
    or value = profile_id::text || '/avatar'
    or value ~ (
      '^'
      || profile_id::text
      || '/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\.(jpg|png|webp)$'
    )
    or value ~ (
      '^https://zzrmqcyciiucdwgyehfn\.supabase\.co/storage/v1/object/public/avatars/'
      || profile_id::text
      || '/avatar(\?v=[0-9]+)?$'
    );
$$;

revoke all on function public.avatar_ref_allowed(uuid, text) from public;
