-- v7.8a item 3: a short bio on the profile (decision 68, spec 11.35, handoff-bio-1212.md section 8).
-- Not applied by the app; the client flag PRODUCT_CONFIG.bioEnabled stays false until it is.
-- Rollback: supabase/rollback/20261218130000_profile_bio.down.sql.
--
--   profiles.bio text null.
--   Cleaned on every insert/update of bio (trigger, section 4): \r\n and \r -> \n, control characters
--   other than \n removed, 3+ newlines -> 2, edge whitespace trimmed, empty -> NULL.
--   Then refused with 'bio_too_long' over 150 graphemes or over 3 lines. The trigger runs on every write
--   path (the RPC and a direct PATCH under profiles_update_own), so the client cannot skip the check.
--   Safety-net checks: char_length(bio) <= 1500 code points (open contradiction c: the database checks code
--   points, the server limit is 150 graphemes), no edge whitespace, no 3 newlines in a row, never ''.
--   public.set_bio(value): security invoker, writes only the caller's own row (auth.uid() = id, on top of
--   profiles_update_own). The client saves through it and never writes bio directly.
--
-- Graphemes in SQL: private.bio_grapheme_count() follows UAX #29 for what a bio holds: combining marks
-- (incl. Hebrew niqqud and cantillation), variation selectors, skin tones, tag sequences, keycaps, ZWJ
-- sequences and regional-indicator pairs (flags) count as one. The client counts with Intl.Segmenter;
-- jest checks both give the same numbers on the handoff's samples.

begin;

alter table public.profiles add column if not exists bio text;

create or replace function private.bio_is_extend(cp integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select cp between 768 and 879          -- U+0300..036F combining diacritics
      or cp between 1155 and 1161        -- U+0483..0489
      or cp between 1425 and 1469        -- U+0591..05BD Hebrew cantillation and points
      or cp = 1471 or cp in (1473, 1474, 1476, 1477, 1479) -- U+05BF, 05C1, 05C2, 05C4, 05C5, 05C7
      or cp between 1552 and 1562        -- U+0610..061A
      or cp between 1611 and 1631        -- U+064B..065F
      or cp = 1648                       -- U+0670
      or cp between 1750 and 1756 or cp between 1759 and 1764 or cp in (1767, 1768) or cp between 1770 and 1773
      or cp between 6832 and 6911        -- U+1AB0..1AFF
      or cp between 7616 and 7679        -- U+1DC0..1DFF
      or cp = 8204                       -- U+200C ZWNJ
      or cp between 8400 and 8447        -- U+20D0..20FF (incl. keycap U+20E3)
      or cp between 65024 and 65039      -- U+FE00..FE0F variation selectors
      or cp between 65056 and 65071      -- U+FE20..FE2F
      or cp between 127995 and 127999    -- U+1F3FB..1F3FF skin tones
      or cp between 917536 and 917631    -- U+E0020..E007F tags
      or cp between 917760 and 917999;   -- U+E0100..E01EF
$$;

create or replace function private.bio_grapheme_count(value text)
returns integer
language plpgsql
immutable
set search_path = ''
as $$
declare
  n integer := 0;
  cp integer;
  joined boolean := false;
  flag_open boolean := false;
  i integer;
begin
  if value is null then
    return 0;
  end if;
  for i in 1 .. char_length(value) loop
    cp := pg_catalog.ascii(substr(value, i, 1));
    if cp = 8205 then            -- ZWJ: the next character joins this cluster
      joined := n > 0;
      continue;
    end if;
    if private.bio_is_extend(cp) and n > 0 then
      continue;
    end if;
    if joined then
      joined := false;
      flag_open := false;
      continue;
    end if;
    if cp between 127462 and 127487 then  -- regional indicators pair into one flag
      if flag_open then
        flag_open := false;
        continue;
      end if;
      flag_open := true;
      n := n + 1;
      continue;
    end if;
    flag_open := false;
    n := n + 1;
  end loop;
  return n;
end;
$$;

create or replace function private.clean_bio(value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(
    regexp_replace(
      regexp_replace(
        regexp_replace(
          replace(replace(value, E'\r\n', E'\n'), E'\r', E'\n'),
          '[\x01-\x09\x0b-\x1f\x7f-\x9f]', '', 'g'),
        '\n{3,}', E'\n\n', 'g'),
      '^\s+|\s+$', '', 'g'),
    '');
$$;

revoke all on function private.bio_is_extend(integer) from public, anon, authenticated;
revoke all on function private.bio_grapheme_count(text) from public, anon, authenticated;
revoke all on function private.clean_bio(text) from public, anon, authenticated;

create or replace function public.profiles_clean_bio()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.bio is not distinct from old.bio then
    return new;
  end if;
  new.bio := private.clean_bio(new.bio);
  if new.bio is not null
     and (private.bio_grapheme_count(new.bio) > 150
          or char_length(new.bio) - char_length(replace(new.bio, E'\n', '')) > 2) then
    raise exception 'bio_too_long' using errcode = '22001';
  end if;
  return new;
end;
$$;
revoke all on function public.profiles_clean_bio() from public, anon, authenticated;

drop trigger if exists profiles_clean_bio on public.profiles;
create trigger profiles_clean_bio
  before insert or update of bio on public.profiles
  for each row execute function public.profiles_clean_bio();

alter table public.profiles drop constraint if exists profiles_bio_length;
alter table public.profiles add constraint profiles_bio_length check (bio is null or char_length(bio) <= 1500);
alter table public.profiles drop constraint if exists profiles_bio_clean;
alter table public.profiles add constraint profiles_bio_clean check (
  bio is null or (bio <> '' and bio !~ '^\s' and bio !~ '\s$' and position(E'\n\n\n' in bio) = 0)
);

create or replace function public.set_bio(value text)
returns text
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  saved text;
begin
  if me is null then
    raise exception 'not_signed_in';
  end if;
  update public.profiles
     set bio = value
   where id = me
  returning bio into saved;
  if not found then
    raise exception 'profile_not_found';
  end if;
  return saved;
end;
$$;
revoke all on function public.set_bio(text) from public, anon;
grant execute on function public.set_bio(text) to authenticated;

commit;
