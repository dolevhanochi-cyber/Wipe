-- v7.7 (spec 11.23, gap list A4, audit row 27): record which terms version a new account accepted.
-- profiles.terms_version / terms_accepted_at are written only by the server:
--   * at sign-up, from auth.users.raw_user_meta_data ->> 'terms_version' (set by the client when the
--     consent box is ticked); any value the client puts on the profiles row itself is ignored;
--   * later re-consent, through public.accept_terms(version).
-- A direct update of either column is refused. Not applied. The client sends terms_version only
-- while PRODUCT_CONFIG.termsConsentEnabled is true (default false).
-- v7.8a (L-36, edited in place: still unapplied): a version is recorded only if it is on the
-- server's allow-list private.terms_versions and not retired. Publishing a new terms version is a
-- row insert by an operator (service role / SQL editor); retiring one sets retired_at.

alter table public.profiles add column if not exists terms_version text;
alter table public.profiles add column if not exists terms_accepted_at timestamptz;

create table if not exists private.terms_versions (
  version text primary key
    check (char_length(version) <= 40 and version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}[a-z0-9-]*$'),
  published_at timestamptz not null default now(),
  retired_at timestamptz
);

revoke all on table private.terms_versions from public, anon, authenticated;

-- The drafts copied to legal/ (src/lib/terms.ts TERMS_VERSION). Keep the two in step.
insert into private.terms_versions (version) values ('2026-12-05-draft')
on conflict (version) do nothing;

create or replace function private.terms_version_ok(candidate text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select candidate is not null
     and char_length(candidate) <= 40
     and candidate ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}[a-z0-9-]*$'
     and exists (
       select 1 from private.terms_versions as allowed
       where allowed.version = candidate and allowed.retired_at is null
     )
$$;

revoke all on function private.terms_version_ok(text) from public, anon, authenticated;

create or replace function public.profiles_record_terms()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  offered text;
begin
  if tg_op = 'INSERT' then
    select account.raw_user_meta_data ->> 'terms_version' into offered
    from auth.users as account
    where account.id = new.id;
    if private.terms_version_ok(offered) then
      new.terms_version := offered;
      new.terms_accepted_at := now();
    else
      new.terms_version := null;
      new.terms_accepted_at := null;
    end if;
    return new;
  end if;

  if (new.terms_version is distinct from old.terms_version
      or new.terms_accepted_at is distinct from old.terms_accepted_at)
     and coalesce(current_setting('wipe.accept_terms', true), '') <> 'on' then
    raise exception 'profile_field_locked';
  end if;
  return new;
end;
$$;

revoke all on function public.profiles_record_terms() from public, anon, authenticated;

drop trigger if exists profiles_record_terms on public.profiles;
create trigger profiles_record_terms
  before insert or update on public.profiles
  for each row execute function public.profiles_record_terms();

create or replace function public.accept_terms(version text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;
  if not private.terms_version_ok(version) then
    raise exception 'terms_version_invalid';
  end if;
  perform pg_catalog.set_config('wipe.accept_terms', 'on', true);
  update public.profiles
     set terms_version = version,
         terms_accepted_at = now()
   where id = uid;
  perform pg_catalog.set_config('wipe.accept_terms', '', true);
end;
$$;

revoke all on function public.accept_terms(text) from public, anon, authenticated;
grant execute on function public.accept_terms(text) to authenticated;
