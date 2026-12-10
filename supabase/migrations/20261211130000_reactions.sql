-- Reactions with the roll faces (decision 27, spec 11.18). Not applied by the app.
-- One reaction per photo per user, switch or remove. Faces 1-6 and 8 (7 is the wow).
-- Social only: never part of likes, wows, downs, stages, danger, A, or the bin.
-- Public: photos.reaction_counts ({"face": n}). Nobody, the owner included, can read who reacted.
-- 30 changes a minute per user. No push. One in-app notice per photo per Israel day, no names.

begin;

alter table public.product_config add column if not exists reactions_enabled boolean not null default true;
alter table public.product_config add column if not exists reaction_faces smallint[] not null default '{1,2,3,4,5,6,8}';
alter table public.product_config add column if not exists reaction_own_photo boolean not null default false;
alter table public.product_config add column if not exists reaction_allowed_in_bin boolean not null default false;
alter table public.product_config add column if not exists reaction_rate_limit_per_min integer not null default 30;

create or replace function public.product_rules()
returns public.product_config
language sql
stable
security definer
set search_path = ''
as $$
  select * from public.product_config where id;
$$;

revoke all on function public.product_rules() from public, anon;
grant execute on function public.product_rules() to authenticated;

alter table public.photos add column if not exists reaction_counts jsonb not null default '{}'::jsonb;

-- A new photo starts with no wows and no reactions, whatever the client sends.
create or replace function public.photos_social_defaults()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.wow_count := 0;
  new.reaction_counts := '{}'::jsonb;
  return new;
end;
$$;

revoke all on function public.photos_social_defaults() from public, anon, authenticated;

create table if not exists public.reactions (
  photo_id uuid not null references public.photos (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  face smallint not null check (face between 1 and 8 and face <> 7),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (photo_id, user_id)
);

alter table public.reactions enable row level security;
alter table public.reactions force row level security;
revoke all on table public.reactions from public, anon, authenticated;
grant select on table public.reactions to authenticated;

-- A user sees only their own choice (the gold ring). No list of who reacted, for anyone.
drop policy if exists reactions_select_own on public.reactions;
create policy reactions_select_own
  on public.reactions
  for select
  to authenticated
  using (user_id = (select auth.uid()));

-- One row per change, for the per-minute limit. No client access.
create table if not exists private.reaction_events (
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists reaction_events_user_created_idx on private.reaction_events (user_id, created_at desc);
revoke all on table private.reaction_events from public, anon, authenticated;

alter table public.owner_notices drop constraint if exists owner_notices_kind_known;
alter table public.owner_notices add constraint owner_notices_kind_known
  check (kind in ('photo_hidden', 'photo_restored', 'wow_received', 'wow_unlocked', 'reaction_digest'));

-- face null removes the caller's reaction. Same face again also removes it (the client sends null).
create or replace function public.set_reaction(target uuid, chosen smallint)
returns table (reaction_counts jsonb, my_face smallint)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  rules public.product_config;
  item public.photos;
  owner_pending boolean;
  previous smallint;
  counts jsonb;
  digest uuid;
begin
  if uid is null then
    raise exception 'not_signed_in';
  end if;
  select * into rules from public.product_config where id;
  if not rules.reactions_enabled then
    raise exception 'reactions_off';
  end if;
  if not public.email_is_verified(uid) then
    raise exception 'email_unverified';
  end if;
  if chosen is not null and not (chosen = any (rules.reaction_faces)) then
    raise exception 'reaction_face_invalid';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('wipe-reaction-' || uid::text));
  if (
    select count(*) from private.reaction_events as event
    where event.user_id = uid and event.created_at > now() - interval '1 minute'
  ) >= rules.reaction_rate_limit_per_min then
    raise exception 'reaction_rate_limit';
  end if;

  select * into item from public.photos as photo where photo.id = target for update;
  if item.id is null or item.deleted_at is not null or item.hidden_at is not null then
    raise exception 'photo_unavailable';
  end if;
  select profile.deletion_requested_at is not null into owner_pending
  from public.profiles as profile where profile.id = item.owner_id;
  if owner_pending or private.is_blocked_pair(uid, item.owner_id) then
    raise exception 'photo_unavailable';
  end if;
  if item.owner_id = uid and not rules.reaction_own_photo then
    raise exception 'reaction_own_photo';
  end if;

  select reaction.face into previous
  from public.reactions as reaction
  where reaction.photo_id = target and reaction.user_id = uid;

  if chosen is null then
    delete from public.reactions as reaction where reaction.photo_id = target and reaction.user_id = uid;
  elsif previous is null then
    insert into public.reactions (photo_id, user_id, face) values (target, uid, chosen);
  elsif previous <> chosen then
    update public.reactions as reaction
    set face = chosen, updated_at = now()
    where reaction.photo_id = target and reaction.user_id = uid;
  end if;

  -- Only the last minute matters, so older rows of this user are dropped to keep the log small.
  delete from private.reaction_events as event
  where event.user_id = uid and event.created_at <= now() - interval '1 minute';
  insert into private.reaction_events (user_id) values (uid);

  select coalesce(jsonb_object_agg(grouped.face::text, grouped.n), '{}'::jsonb) into counts
  from (
    select reaction.face, count(*)::integer as n
    from public.reactions as reaction
    where reaction.photo_id = target
    group by reaction.face
  ) as grouped;

  update public.photos as photo set reaction_counts = counts where photo.id = target;

  -- A first reaction from this person adds to today's digest for the photo. No names are kept.
  if chosen is not null and previous is null and item.owner_id <> uid then
    select notice.id into digest
    from public.owner_notices as notice
    where notice.photo_id = target
      and notice.kind = 'reaction_digest'
      and notice.created_at >= private.wow_day_start(rules.wow_timezone)
    limit 1
    for update;
    if digest is null then
      insert into public.owner_notices (owner_id, photo_id, kind) values (item.owner_id, target, 'reaction_digest');
    else
      update public.owner_notices set group_count = group_count + 1, updated_at = now() where id = digest;
    end if;
  end if;

  return query select counts, chosen;
end;
$$;

revoke all on function public.set_reaction(uuid, smallint) from public, anon;
grant execute on function public.set_reaction(uuid, smallint) to authenticated;

commit;
