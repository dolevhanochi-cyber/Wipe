-- Rolls back 20261211140000_recycle_bin.sql.
-- Restores the earlier vote, board, wow, reaction and default functions, then drops the bin
-- columns (their values are lost). Aborts while any photo is in the bin, so a live bin
-- photo cannot silently rejoin the public feed. Clear the bin (with approval) first.

begin;

do $$
begin
  if exists (select 1 from public.photos where bin_entered_at is not null) then
    raise exception 'bin_photos_remain: photos are in the bin. Clear them (with approval) before this rollback.';
  end if;
end;
$$;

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

create or replace function public.vote_counters()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.photos
    set likes_count = likes_count + (new.value = 'like')::integer
    where id = new.photo_id;

    update public.photo_private
    set downs_count = downs_count + (new.value = 'down')::integer
    where photo_id = new.photo_id;
  elsif tg_op = 'UPDATE' and new.value is distinct from old.value then
    update public.photos
    set likes_count = greatest(
      likes_count - (old.value = 'like')::integer + (new.value = 'like')::integer,
      0
    )
    where id = new.photo_id;

    update public.photo_private
    set downs_count = greatest(
      downs_count - (old.value = 'down')::integer + (new.value = 'down')::integer,
      0
    )
    where photo_id = new.photo_id;
  elsif tg_op = 'DELETE' then
    update public.photos
    set likes_count = greatest(likes_count - (old.value = 'like')::integer, 0)
    where id = old.photo_id;

    update public.photo_private
    set downs_count = greatest(downs_count - (old.value = 'down')::integer, 0)
    where photo_id = old.photo_id;
    return old;
  end if;

  return new;
end;
$$;

revoke all on function public.vote_counters() from public, anon, authenticated;

create or replace function public.apply_vote()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  photo_owner uuid;
  photo_stage public.photo_stage;
  photo_deleted timestamptz;
  photo_hidden timestamptz;
  owner_pending boolean;
begin
  if tg_op = 'UPDATE' then
    if new.user_id is distinct from old.user_id or new.photo_id is distinct from old.photo_id then
      raise exception 'vote_immutable';
    end if;
  end if;

  if new.user_id is distinct from auth.uid() then
    raise exception 'vote_forbidden';
  end if;

  if not public.email_is_verified(new.user_id) then
    raise exception 'email_unverified';
  end if;

  select p.owner_id, p.stage, p.deleted_at, p.hidden_at
    into photo_owner, photo_stage, photo_deleted, photo_hidden
  from public.photos p
  where p.id = new.photo_id;

  if photo_owner is null or photo_deleted is not null or photo_hidden is not null then
    raise exception 'photo_unavailable';
  end if;

  select deletion_requested_at is not null
    into owner_pending
  from public.profiles
  where id = photo_owner;

  if owner_pending or private.is_blocked_pair(new.user_id, photo_owner) then
    raise exception 'photo_unavailable';
  end if;

  if photo_owner = new.user_id then
    raise exception 'vote_own_photo';
  end if;

  if new.value = 'down' and photo_stage::text in ('gold', 'star') then
    raise exception 'vote_down_closed';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.apply_vote() from public, anon, authenticated;

create or replace function public.weekly_photo_board(limit_count integer default 20)
returns table (
  photo_id uuid,
  "rank" integer,
  stage public.photo_stage,
  likes_count integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select ranked.id, ranked.place::integer, ranked.stage, ranked.likes_count
  from (
    select
      item.id,
      item.stage,
      item.likes_count,
      row_number() over (
        order by item.likes_count desc, item.created_at desc
      ) as place
    from public.photos as item
    where item.deleted_at is null
      and item.hidden_at is null
      and item.created_at >= now() - interval '7 days'
      and not private.owner_is_pending(item.owner_id)
      and not private.is_blocked_pair((select auth.uid()), item.owner_id)
  ) as ranked
  where ranked.place <= least(greatest(coalesce(limit_count, 20), 1), 50);
$$;

revoke all on function public.weekly_photo_board(integer) from public;
grant execute on function public.weekly_photo_board(integer) to anon, authenticated;

create or replace function public.give_wow(target uuid)
returns table (wow_count integer, left_today integer)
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
  unlocked_at timestamptz;
  given integer;
  grouped uuid;
  new_count integer;
begin
  if uid is null then
    raise exception 'not_signed_in';
  end if;
  if not public.email_is_verified(uid) then
    raise exception 'email_unverified';
  end if;

  -- One wow transaction per giver at a time, so two parallel calls cannot both pass the count.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('wipe-wow-' || uid::text));

  select * into rules from public.product_config where id;

  select profile.wow_unlocked_at into unlocked_at from public.profiles as profile where profile.id = uid;
  if unlocked_at is null then
    raise exception 'wow_locked';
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

  if item.owner_id = uid then
    raise exception 'wow_own_photo';
  end if;

  if exists (select 1 from public.wows as wow where wow.photo_id = target and wow.giver_id = uid) then
    raise exception 'wow_already';
  end if;

  given := private.wows_given_today(uid);
  if given >= rules.wow_daily_limit then
    raise exception 'wow_daily_limit';
  end if;

  insert into public.wows (photo_id, giver_id) values (target, uid);

  update public.photos as photo
  set wow_count = photo.wow_count + 1
  where photo.id = target
  returning photo.wow_count into new_count;

  -- Owner notice, grouped per photo inside wow_notify_group_minutes. A grouped notice has no single name.
  select notice.id into grouped
  from public.owner_notices as notice
  where notice.photo_id = target
    and notice.kind = 'wow_received'
    and notice.created_at >= now() - make_interval(mins => rules.wow_notify_group_minutes)
  order by notice.created_at desc
  limit 1
  for update;

  if grouped is null then
    insert into public.owner_notices (owner_id, photo_id, kind, actor_id)
    values (item.owner_id, target, 'wow_received', uid);
  else
    update public.owner_notices
    set group_count = group_count + 1, actor_id = null, updated_at = now()
    where id = grouped;
  end if;

  return query select new_count, greatest(rules.wow_daily_limit - given - 1, 0);
end;
$$;

revoke all on function public.give_wow(uuid) from public, anon;
grant execute on function public.give_wow(uuid) to authenticated;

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

drop index if exists public.photos_bin_ends_idx;
alter table public.photos drop constraint if exists photos_bin_window;
alter table public.photos drop column if exists bin_ends_at;
alter table public.photos drop column if exists bin_entered_at;
alter table public.photo_private drop column if exists bin_trips;
alter table public.photo_private drop column if exists bin_wows;
alter table public.photo_private drop column if exists bin_return_goal;
alter table public.photo_private drop column if exists likes_at_bin_entry;

alter table public.product_config drop column if exists bin_return_timer_hours;
alter table public.product_config drop column if exists bin_on_24h_miss;
alter table public.product_config drop column if exists bin_max_trips;
alter table public.product_config drop column if exists bin_return_max;
alter table public.product_config drop column if exists bin_return_min;
alter table public.product_config drop column if exists bin_return_factor;
alter table public.product_config drop column if exists bin_warning_hours;
alter table public.product_config drop column if exists bin_hours;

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

commit;
