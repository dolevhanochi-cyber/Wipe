-- Proves a non-owner cannot read like counts, wipe-down counts, or
-- someone else's vote, and that the photo owner can read both counts.
-- Run after the migrations, in a transaction that rolls back:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/photo_counts_rls.sql

begin;

insert into auth.users (
  id,
  email,
  raw_user_meta_data,
  email_confirmed_at
)
values
  (
    '11111111-1111-4111-8111-111111111111',
    'owner-counts@wipe.test',
    '{"username":"owner_counts"}'::jsonb,
    now()
  ),
  (
    '22222222-2222-4222-8222-222222222222',
    'voter-counts@wipe.test',
    '{"username":"voter_counts"}'::jsonb,
    now()
  ),
  (
    '33333333-3333-4333-8333-333333333333',
    'other-counts@wipe.test',
    '{"username":"other_counts"}'::jsonb,
    now()
  );

select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-4111-8111-111111111111"}',
  true
);
set local role authenticated;

insert into public.photos (owner_id, storage_path)
values (
  '11111111-1111-4111-8111-111111111111',
  '11111111-1111-4111-8111-111111111111/counts.jpg'
);

reset role;
select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"22222222-2222-4222-8222-222222222222"}',
  true
);
set local role authenticated;

insert into public.votes (photo_id, user_id, value)
select id, '22222222-2222-4222-8222-222222222222', 'down'
from public.photos
where storage_path = '11111111-1111-4111-8111-111111111111/counts.jpg';

reset role;

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'photos'
      and column_name in ('likes_count', 'downs_count')
  ) then
    raise exception 'photos still has a vote-count column';
  end if;
end;
$$;

set local role anon;

do $$
begin
  begin
    perform likes_count from public.photo_counts;
    raise exception 'anon read like counts';
  exception
    when insufficient_privilege then
      null;
  end;

  begin
    perform downs_count from public.photo_counts;
    raise exception 'anon read wipe-down counts';
  exception
    when insufficient_privilege then
      null;
  end;

  begin
    perform 1 from public.votes;
    raise exception 'anon read votes';
  exception
    when insufficient_privilege then
      null;
  end;

  begin
    perform public.photo_should_open_grace('11111111-1111-4111-8111-111111111111');
    raise exception 'anon called the grace helper';
  exception
    when insufficient_privilege then
      null;
  end;

  perform id, stage, expires_at, grace_until from public.photos limit 1;
end;
$$;

reset role;
select set_config('request.jwt.claim.sub', '33333333-3333-4333-8333-333333333333', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"33333333-3333-4333-8333-333333333333"}',
  true
);
set local role authenticated;

do $$
declare
  found integer;
begin
  select count(*) into found from public.photo_counts;
  if found <> 0 then
    raise exception 'another user read % count rows', found;
  end if;

  select count(*) into found from public.votes;
  if found <> 0 then
    raise exception 'another user read % vote rows', found;
  end if;
end;
$$;

reset role;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-4111-8111-111111111111"}',
  true
);
set local role authenticated;

do $$
declare
  likes integer;
  downs integer;
  votes integer;
begin
  select likes_count, downs_count into likes, downs from public.photo_counts;
  if likes is distinct from 0 or downs is distinct from 1 then
    raise exception 'owner counts were % / %, expected 0 / 1', likes, downs;
  end if;

  select count(*) into votes from public.votes;
  if votes <> 0 then
    raise exception 'owner read another person''s vote';
  end if;
end;
$$;

reset role;
select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"22222222-2222-4222-8222-222222222222"}',
  true
);
set local role authenticated;

do $$
declare
  found integer;
begin
  select count(*) into found from public.votes;
  if found <> 1 then
    raise exception 'voter could not read their own vote (% rows)', found;
  end if;

  select count(*) into found from public.photo_counts;
  if found <> 0 then
    raise exception 'voter read photo counts';
  end if;
end;
$$;

rollback;
