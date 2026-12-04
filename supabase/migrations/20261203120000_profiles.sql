-- Profiles linked to auth.users.
-- Usernames are unique case-insensitively (lower(username)), matching
-- the client helper `normalizeUsername` / `usernamesEqual`.
-- Apply this file before 20261203120100_avatars_bucket.sql.
-- Do not put API keys in this file.

create or replace function public.username_is_valid(value text)
returns boolean
language plpgsql
immutable
as $$
declare
  i integer;
  character text;
  code integer;
begin
  if value is null or char_length(value) < 3 or char_length(value) > 20 then
    return false;
  end if;

  for i in 1..char_length(value) loop
    character := substr(value, i, 1);
    if character ~ '^[A-Za-z0-9_]$' then
      continue;
    end if;
    -- Hebrew letters alef (U+05D0 / 1488) through tav (U+05EA / 1514),
    -- including final forms. Niqqud is outside this range.
    code := ascii(character);
    if code between 1488 and 1514 then
      continue;
    end if;
    return false;
  end loop;

  return true;
end;
$$;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_username_valid check (public.username_is_valid(username))
);

create unique index profiles_username_lower_uidx
  on public.profiles (lower(username));

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  desired text;
begin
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

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;

create policy profiles_select_public
  on public.profiles
  for select
  to anon, authenticated
  using (true);

create policy profiles_insert_own
  on public.profiles
  for insert
  to authenticated
  with check (auth.uid() = id);

create policy profiles_update_own
  on public.profiles
  for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

revoke all on table public.profiles from public, anon, authenticated;
grant select on table public.profiles to anon, authenticated;
grant insert, update on table public.profiles to authenticated;

revoke all on function public.username_is_valid(text) from public, anon, authenticated;
revoke all on function public.set_updated_at() from public, anon, authenticated;

create or replace function public.username_available(candidate text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (
    select 1
    from public.profiles
    where lower(username) = lower(btrim(coalesce(candidate, '')))
  );
$$;

revoke all on function public.username_available(text) from public, anon, authenticated;
grant execute on function public.username_available(text) to anon, authenticated;

comment on table public.profiles is
  'Public profile for each auth user. Usernames are unique case-insensitively.';
