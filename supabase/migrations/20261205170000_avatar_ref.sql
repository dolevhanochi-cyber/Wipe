-- Avatar values must be this person's own bucket path, or the public URL
-- already stored for that same path. New writes use the path only.
-- NOT VALID: existing rows are not scanned and are not rewritten.
-- Not applied by the app.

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

alter table public.profiles
  drop constraint if exists profiles_avatar_ref;

alter table public.profiles
  add constraint profiles_avatar_ref
  check (public.avatar_ref_allowed(id, avatar_url)) not valid;
