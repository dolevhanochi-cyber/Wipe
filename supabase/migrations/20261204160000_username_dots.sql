-- Allow Instagram-style dots in usernames.
-- No leading dot, no trailing dot, no two dots in a row.
-- Postgres has no lookahead or lookbehind, so this walks the string.
-- CREATE OR REPLACE keeps the existing grants; they are repeated so a
-- fresh database still lets the check constraint run.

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

grant execute on function public.username_is_valid(text) to anon, authenticated;

-- username_available only compares lower(btrim(candidate)). Dots need no
-- change there. handle_new_user already calls username_is_valid.
