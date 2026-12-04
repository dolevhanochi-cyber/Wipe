-- Decision 16a. Anon and another signed-in user can read likes.
-- They cannot read wipe-downs, the grace deadline, or another person's vote.
-- The owner can read the private fields. A voter can read their own vote.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/photo_counts_rls.sql

begin;

insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at)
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
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'photos'
      and column_name = 'likes_count'
  ) then
    raise exception 'likes_count must stay on photos';
  end if;

  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'photos'
      and column_name in ('downs_count', 'grace_until')
  ) then
    raise exception 'photos still exposes a wipe-down or grace field';
  end if;
end;
$$;

set local role anon;

do $$
declare
  likes integer;
begin
  select likes_count into likes
  from public.photos
  where storage_path = '11111111-1111-4111-8111-111111111111/counts.jpg';
  if likes is null then
    raise exception 'anon could not read the public like count';
  end if;

  begin
    perform downs_count from public.photo_private;
    raise exception 'anon read wipe-down counts';
  exception
    when insufficient_privilege then
      null;
  end;

  begin
    perform grace_until from public.photo_private;
    raise exception 'anon read the grace deadline';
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
  likes integer;
  found integer;
begin
  select likes_count into likes
  from public.photos
  where storage_path = '11111111-1111-4111-8111-111111111111/counts.jpg';
  if likes is null then
    raise exception 'another user could not read likes';
  end if;

  select count(*) into found from public.photo_private;
  if found <> 0 then
    raise exception 'another user read % private rows', found;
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
  downs integer;
  votes integer;
begin
  select downs_count into downs from public.photo_private;
  if downs is distinct from 1 then
    raise exception 'owner wipe-down count was %, expected 1', downs;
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

  select count(*) into found from public.photo_private;
  if found <> 0 then
    raise exception 'voter read private wipe-down fields';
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

insert into public.photos (owner_id, storage_path)
values (
  '11111111-1111-4111-8111-111111111111',
  '11111111-1111-4111-8111-111111111111/gold.jpg'
);

reset role;

update public.photos
set stage = 'gold'
where storage_path = '11111111-1111-4111-8111-111111111111/gold.jpg';

select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"22222222-2222-4222-8222-222222222222"}',
  true
);
set local role authenticated;

do $$
begin
  begin
    insert into public.votes (photo_id, user_id, value)
    select id, '22222222-2222-4222-8222-222222222222', 'down'
    from public.photos
    where storage_path = '11111111-1111-4111-8111-111111111111/gold.jpg';
    raise exception 'a wipe down on gold was accepted';
  exception
    when others then
      if sqlerrm not like '%vote_down_closed%' then
        raise;
      end if;
  end;
end;
$$;

rollback;
