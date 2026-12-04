-- Usernames keep the case they were typed in. Uniqueness is case-insensitive.
--
-- The live table already has a mixed-case row. Lowercasing every row would
-- rename it, so this migration does not update existing usernames.
-- Client and database both store btrim(username) and both treat
-- lower(username) as the identity: DLVHAWK and dlvhawk are one name.
-- The unique index profiles_username_lower_uidx already enforces that.
--
-- search_path is empty. Grants match the previous functions:
-- username_is_valid and username_available stay executable by anon and
-- authenticated, because the check constraint and the sign-up screen call them.
-- handle_new_user stays revoked from those roles. The trigger runs it.

create unique index if not exists profiles_username_lower_uidx
  on public.profiles (lower(username));

create or replace function public.username_is_valid(value text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  index integer;
  character text;
  code integer;
begin
  if value is null or char_length(value) < 3 or char_length(value) > 20 then
    return false;
  end if;

  if substr(value, 1, 1) = '.' or substr(value, char_length(value), 1) = '.' then
    return false;
  end if;

  if position('..' in value) > 0 then
    return false;
  end if;

  for index in 1..char_length(value) loop
    character := substr(value, index, 1);
    if character = '.' then
      continue;
    end if;
    -- Upper and lower case are both valid. The stored value keeps that case.
    if character ~ '^[A-Za-z0-9_]$' then
      continue;
    end if;
    -- Hebrew letters alef (1488) through tav (1514), including final forms.
    code := ascii(character);
    if code between 1488 and 1514 then
      continue;
    end if;
    return false;
  end loop;

  return true;
end;
$$;

revoke all on function public.username_is_valid(text) from public;
grant execute on function public.username_is_valid(text) to anon, authenticated;

create or replace function public.username_available(candidate text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1
    from public.profiles
    where lower(username) = lower(btrim(coalesce(candidate, '')))
  );
$$;

revoke all on function public.username_available(text) from public;
grant execute on function public.username_available(text) to anon, authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  desired text;
begin
  -- Trim only. Do not lowercase: the profile shows the typed case.
  desired := btrim(coalesce(new.raw_user_meta_data ->> 'username', ''));

  if desired = '' then
    raise exception 'username_required';
  end if;

  if not public.username_is_valid(desired) then
    raise exception 'username_invalid';
  end if;

  insert into public.profiles (id, username)
  values (new.id, desired);

  return new;
exception
  when unique_violation then
    raise exception 'username_taken';
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

comment on column public.profiles.username is
  'Stored as typed (trimmed). Case-insensitive uniqueness is profiles_username_lower_uidx.';
