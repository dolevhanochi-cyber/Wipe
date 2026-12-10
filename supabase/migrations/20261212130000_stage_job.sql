-- The stage job (feature 4; decision 23, 25, 37, 50; spec section 3 and the recycle-bin README).
-- Not applied by the app. Rollback: supabase/rollback/20261212130000_stage_job.down.sql.
-- Depends on 20261212110000_v73_security_fixes.sql and 20261212120000_adjustable_thresholds.sql.
--
-- NOTHING IN THIS FILE DELETES A PHOTO, A ROW OR A FILE. A photo that fails a check is only
-- queued: photo_private.expire_reason and expire_due_at are set, and the job leaves it alone after
-- that. Carrying out the queue is 20261212140000_stage_expiry.sql, behind its own flag (off).
--
-- Every 5 minutes (pg_cron), private.run_stage_job():
--   promotions   new → silver at S (24 more hours from that moment), silver → gold at gold
--                (kept forever, no more wipe down), gold → star at star. Likes + capped wow points
--                against the locked threshold (wow_points(T) = min(wows × 5, floor(0.5 × T))).
--   danger rule  new and silver, not in the bin: downs > likes + wows × 5 (uncapped,
--                wow_danger_uses_share_cap = false) and downs ≥ M (locked) → 2 hours
--                (grace_until, owner notice danger_started). Back below → saved. Still above
--                after 2 hours → queued 'danger'.
--   12-hour bar  new, once per round, at 12 hours (follows paused clocks): likes + capped wows < B →
--                the bin (bin_entered_at, bin_ends_at = +48h, bin_trips + 1, likes_at_bin_entry,
--                bin_return_goal = R, notice bin_entered). Already returned once (bin_trips ≥ 1) →
--                queued 'bar_miss'. Danger running at that moment → no bin, the normal path.
--   24 hours     new and not at S → queued 'silver_miss' (bin_on_24h_miss = false).
--   silver       24 hours from reaching S and not at gold → queued 'gold_miss'.
--   bin          new likes in the bin + min(bin wows × 1, floor(0.5 × R)) ≥ R → back home: stage
--                new, a fresh 24 hours, downs reset to 0, bin_trips stays, notices bin_returned
--                (owner, with the number of rescuers) and bin_returned_rescuer (in-app, at most
--                one a day per rescuer). 6 hours before the end → notice bin_6h (once).
--                48 hours without R → queued 'bin_timeout'.
--   hidden photos (reports) keep their paused clocks; only the bin timer keeps running.
-- The job is off until product_config.stage_job_enabled is set to true (decided by Wipe/Dolev
-- together with the client flags), so applying this file changes no photo by itself.
-- Weekly: private.tune_silver_factor() (silver_factor_tune = false, so it only reports).
-- No push is sent (push is not built); notices are the in-app rows in owner_notices.

begin;

do $$
begin
  if to_regprocedure('private.photo_thresholds(uuid)') is null
     or to_regprocedure('private.counters_write(boolean)') is null then
    raise exception 'apply 20261212110000 and 20261212120000 before 20261212130000_stage_job.sql';
  end if;
end;
$$;

alter table public.product_config add column if not exists stage_job_enabled boolean not null default false;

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

alter table public.photo_private add column if not exists bar_checked_at timestamptz;
alter table public.photo_private add column if not exists bar_outcome text;
alter table public.photo_private add column if not exists silver_reached_at timestamptz;
alter table public.photo_private add column if not exists bin_warned_at timestamptz;
alter table public.photo_private add column if not exists expire_reason text;
alter table public.photo_private add column if not exists expire_due_at timestamptz;
alter table public.photo_private drop constraint if exists photo_private_stage_job_values;
alter table public.photo_private add constraint photo_private_stage_job_values check (
  (bar_outcome is null or bar_outcome in ('pass', 'bin', 'danger', 'expire'))
  and (expire_reason is null or expire_reason in ('danger', 'bar_miss', 'silver_miss', 'gold_miss', 'bin_timeout'))
  and ((expire_reason is null) = (expire_due_at is null))
);
create index if not exists photo_private_expire_due_idx on public.photo_private (expire_due_at) where expire_reason is not null;

-- QA round 21 (b): after a forced rollback that kept notices of a newer kind, re-applying this
-- migration must not fail. If a notice of a kind outside this list exists, the check is added
-- NOT VALID (it still rejects new bad kinds; existing rows are kept, nothing is deleted).
alter table public.owner_notices drop constraint if exists owner_notices_kind_known;
do $$
begin
  if exists (select 1 from public.owner_notices where kind not in ('photo_hidden', 'photo_restored', 'wow_received', 'wow_unlocked', 'reaction_digest', 'bin_entered', 'bin_6h', 'bin_returned', 'bin_returned_rescuer', 'danger_started')) then
    alter table public.owner_notices add constraint owner_notices_kind_known check (kind in ('photo_hidden', 'photo_restored', 'wow_received', 'wow_unlocked', 'reaction_digest', 'bin_entered', 'bin_6h', 'bin_returned', 'bin_returned_rescuer', 'danger_started')) not valid;
  else
    alter table public.owner_notices add constraint owner_notices_kind_known check (kind in ('photo_hidden', 'photo_restored', 'wow_received', 'wow_unlocked', 'reaction_digest', 'bin_entered', 'bin_6h', 'bin_returned', 'bin_returned_rescuer', 'danger_started'));
  end if;
end;
$$;

-- מגן I-3: the jobs run only in a service context, never under a user's or an admin's JWT.
-- A service context has no user (no sub claim), no anon/authenticated role claim, and is not
-- running as anon or authenticated: pg_cron, migrations, the SQL editor, service_role.
create or replace function private.job_context()
returns boolean
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  claims jsonb;
  claim_role text;
  claim_sub text;
begin
  begin
    claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  exception when others then
    claims := null;
  end;
  claim_role := coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), claims ->> 'role');
  claim_sub := coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), claims ->> 'sub');
  return claim_sub is null
     and coalesce(claim_role, '') not in ('anon', 'authenticated')
     and session_user not in ('anon', 'authenticated')
     and current_user not in ('anon', 'authenticated');
end;
$$;
revoke all on function private.job_context() from public, anon, authenticated;

create or replace function private.require_job_context()
returns void
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if not private.job_context() then
    raise exception 'job_requires_service_context';
  end if;
end;
$$;
revoke all on function private.require_job_context() from public, anon, authenticated;

-- I-3: the I-1 guard's no-writer-flag pass now needs a full service context too. Before, an anon
-- JWT (no sub) inside a SECURITY DEFINER function also passed. Same body as
-- 20261212110000_v73_security_fixes.sql otherwise; the rollback puts that version back.
create or replace function public.photos_guard_counters()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if coalesce(current_setting('wipe.counters_writer', true), '') = 'on' then
    return new;
  end if;
  -- No JWT of any user or anon: migrations and service jobs (I-3).
  if private.job_context() then
    return new;
  end if;
  if new.wow_count is distinct from old.wow_count
     or new.reaction_counts is distinct from old.reaction_counts
     or new.bin_entered_at is distinct from old.bin_entered_at
     or new.bin_ends_at is distinct from old.bin_ends_at then
    raise exception 'photo_counters_protected';
  end if;
  return new;
end;
$$;
revoke all on function public.photos_guard_counters() from public, anon, authenticated;

create or replace function private.stage_queue_expiry(target uuid, reason text, at timestamptz)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update public.photo_private
  set expire_reason = reason, expire_due_at = at
  where photo_id = target and expire_reason is null;
$$;
revoke all on function private.stage_queue_expiry(uuid, text, timestamptz) from public, anon, authenticated;

create or replace function private.run_stage_job(at timestamptz default now())
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  rules public.product_config;
  clock public.stage_config;
  item record;
  th jsonb;
  s integer;
  b integer;
  r integer;
  gold integer;
  star integer;
  m integer;
  stage public.photo_stage;
  grace timestamptz;
  goal integer;
  danger_likes integer;
  in_danger boolean;
  progress integer;
  rescuers integer;
  bar_due timestamptz;
  day_start timestamptz;
  n_silver integer := 0;
  n_gold integer := 0;
  n_star integer := 0;
  n_bin integer := 0;
  n_home integer := 0;
  n_warn integer := 0;
  n_danger integer := 0;
  n_saved integer := 0;
  n_queued integer := 0;
begin
  perform private.require_job_context();
  select * into rules from public.product_config where id;
  if not rules.stage_job_enabled then
    return jsonb_build_object('skipped', 'disabled');
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtext('wipe-stage-job')) then
    return jsonb_build_object('skipped', 'busy');
  end if;
  select * into clock from public.stage_config where id;
  day_start := private.wow_day_start(rules.wow_timezone);

  -- I-1: this job is an allowed writer of bin_* (and the stage columns are not guarded).
  perform private.counters_write(true);

  for item in
    select
      photo.id, photo.owner_id, photo.stage, photo.likes_count, photo.wow_count,
      photo.expires_at, photo.hidden_at, photo.bin_entered_at, photo.bin_ends_at, photo.danger_min_downs,
      hidden.downs_count, hidden.grace_until, hidden.likes_at_bin_entry, hidden.bin_return_goal,
      hidden.bin_wows, hidden.bin_trips, hidden.bar_checked_at, hidden.bin_warned_at, hidden.thresholds
    from public.photos as photo
    join public.photo_private as hidden on hidden.photo_id = photo.id
    where photo.deleted_at is null
      and hidden.expire_reason is null
      and photo.stage <> 'star'
    order by photo.created_at
    for update of photo, hidden skip locked
  loop
    th := coalesce(item.thresholds, private.legacy_thresholds(item.danger_min_downs));
    s := (th ->> 's')::integer;
    b := (th ->> 'b')::integer;
    r := (th ->> 'r')::integer;
    gold := (th ->> 'gold')::integer;
    star := (th ->> 'star')::integer;
    m := (th ->> 'm')::integer;
    stage := item.stage;
    grace := item.grace_until;

    -- Recycle bin.
    if item.bin_entered_at is not null then
      r := coalesce(item.bin_return_goal, r);
      progress := greatest(item.likes_count - coalesce(item.likes_at_bin_entry, item.likes_count), 0)
        + least(
            greatest(item.bin_wows, 0) * rules.wow_value_in_bin,
            case when rules.wow_share_cap_applies_to_bin_r
              then floor(rules.wow_max_share * r)::integer
              else 2147483647 end
          );
      if item.hidden_at is null and progress >= r then
        select count(*)::integer into rescuers
        from (
          select vote.user_id
          from public.votes as vote
          where vote.photo_id = item.id and vote.value = 'like' and vote.updated_at >= item.bin_entered_at
          union
          select wow.giver_id
          from public.wows as wow
          where wow.photo_id = item.id and wow.in_bin and wow.created_at >= item.bin_entered_at
        ) as saved;

        update public.photos
        set bin_entered_at = null,
            bin_ends_at = null,
            stage_reached_at = at,
            expires_at = at + make_interval(hours => rules.bin_return_timer_hours)
        where id = item.id;
        update public.photo_private
        set downs_count = 0, grace_until = null, bar_checked_at = null, bar_outcome = null
        where photo_id = item.id;

        insert into public.owner_notices (owner_id, photo_id, kind, group_count)
        values (item.owner_id, item.id, 'bin_returned', greatest(rescuers, 1));

        insert into public.owner_notices (owner_id, photo_id, kind)
        select saved.user_id, item.id, 'bin_returned_rescuer'
        from (
          select vote.user_id
          from public.votes as vote
          where vote.photo_id = item.id and vote.value = 'like' and vote.updated_at >= item.bin_entered_at
          union
          select wow.giver_id
          from public.wows as wow
          where wow.photo_id = item.id and wow.in_bin and wow.created_at >= item.bin_entered_at
        ) as saved
        where saved.user_id <> item.owner_id
          and not exists (
            select 1 from public.owner_notices as done
            where done.owner_id = saved.user_id
              and done.kind = 'bin_returned_rescuer'
              and done.created_at >= day_start
          );
        n_home := n_home + 1;
      elsif at >= item.bin_ends_at then
        perform private.stage_queue_expiry(item.id, 'bin_timeout', at);
        n_queued := n_queued + 1;
      elsif item.bin_warned_at is null
            and at >= item.bin_ends_at - make_interval(hours => rules.bin_warning_hours) then
        update public.photo_private set bin_warned_at = at where photo_id = item.id;
        insert into public.owner_notices (owner_id, photo_id, kind) values (item.owner_id, item.id, 'bin_6h');
        n_warn := n_warn + 1;
      end if;
      continue;
    end if;

    -- A photo hidden by reports keeps its clocks paused.
    if item.hidden_at is not null then
      continue;
    end if;

    -- Promotions. Likes + capped wow points against the locked threshold.
    if stage = 'new' and item.likes_count + public.wow_points(item.wow_count, s) >= s then
      update public.photos
      set stage = 'silver',
          stage_reached_at = at,
          expires_at = at + make_interval(hours => clock.silver_window_hours)
      where id = item.id;
      update public.photo_private set silver_reached_at = at, grace_until = null where photo_id = item.id;
      stage := 'silver';
      grace := null;
      n_silver := n_silver + 1;
    end if;
    if stage = 'silver' and item.likes_count + public.wow_points(item.wow_count, gold) >= gold then
      update public.photos set stage = 'gold', stage_reached_at = at, expires_at = null where id = item.id;
      update public.photo_private set grace_until = null where photo_id = item.id;
      stage := 'gold';
      grace := null;
      n_gold := n_gold + 1;
    end if;
    if stage = 'gold' and item.likes_count + public.wow_points(item.wow_count, star) >= star then
      update public.photos set stage = 'star', stage_reached_at = at, expires_at = null where id = item.id;
      stage := 'star';
      n_star := n_star + 1;
    end if;
    if stage in ('gold', 'star') then
      continue;
    end if;

    -- Danger rule (new and silver, outside the bin).
    goal := case when stage = 'new' then s else gold end;
    danger_likes := item.likes_count + case
      when rules.wow_danger_uses_share_cap then public.wow_points(item.wow_count, goal)
      else greatest(item.wow_count, 0) * rules.wow_value
    end;
    in_danger := item.downs_count > danger_likes and item.downs_count >= m;
    if grace is null and in_danger then
      grace := at + make_interval(hours => rules.danger_window_hours);
      update public.photo_private set grace_until = grace where photo_id = item.id;
      insert into public.owner_notices (owner_id, photo_id, kind) values (item.owner_id, item.id, 'danger_started');
      n_danger := n_danger + 1;
    elsif grace is not null and not in_danger then
      grace := null;
      update public.photo_private set grace_until = null where photo_id = item.id;
      n_saved := n_saved + 1;
    elsif grace is not null and at >= grace then
      perform private.stage_queue_expiry(item.id, 'danger', at);
      n_queued := n_queued + 1;
      continue;
    end if;

    if stage = 'new' then
      -- 12-hour bar. Measured on the 24-hour clock, so a paused (hidden) clock moves it too.
      bar_due := item.expires_at - make_interval(hours => clock.new_window_hours - rules.bar_hours);
      if item.bar_checked_at is null and item.expires_at is not null and at >= bar_due then
        if grace is not null then
          update public.photo_private set bar_checked_at = at, bar_outcome = 'danger' where photo_id = item.id;
        elsif item.likes_count + public.wow_points(item.wow_count, b) < b then
          if item.bin_trips >= rules.bin_max_trips then
            update public.photo_private set bar_checked_at = at, bar_outcome = 'expire' where photo_id = item.id;
            perform private.stage_queue_expiry(item.id, 'bar_miss', at);
            n_queued := n_queued + 1;
          else
            update public.photos
            set bin_entered_at = at, bin_ends_at = at + make_interval(hours => rules.bin_hours)
            where id = item.id;
            update public.photo_private
            set bar_checked_at = at,
                bar_outcome = 'bin',
                bin_trips = bin_trips + 1,
                likes_at_bin_entry = item.likes_count,
                bin_return_goal = r,
                bin_wows = 0,
                bin_warned_at = null,
                grace_until = null
            where photo_id = item.id;
            insert into public.owner_notices (owner_id, photo_id, kind) values (item.owner_id, item.id, 'bin_entered');
            n_bin := n_bin + 1;
          end if;
          continue;
        else
          update public.photo_private set bar_checked_at = at, bar_outcome = 'pass' where photo_id = item.id;
        end if;
      end if;

      -- 24 hours without S.
      if item.expires_at is not null and at >= item.expires_at then
        if rules.bin_on_24h_miss and item.bin_trips < rules.bin_max_trips and grace is null then
          update public.photos
          set bin_entered_at = at, bin_ends_at = at + make_interval(hours => rules.bin_hours)
          where id = item.id;
          update public.photo_private
          set bin_trips = bin_trips + 1, likes_at_bin_entry = item.likes_count, bin_return_goal = r,
              bin_wows = 0, bin_warned_at = null
          where photo_id = item.id;
          insert into public.owner_notices (owner_id, photo_id, kind) values (item.owner_id, item.id, 'bin_entered');
          n_bin := n_bin + 1;
        else
          perform private.stage_queue_expiry(item.id, 'silver_miss', at);
          n_queued := n_queued + 1;
        end if;
      end if;
    elsif stage = 'silver' then
      if item.expires_at is not null and at >= item.expires_at and item.stage = 'silver' then
        perform private.stage_queue_expiry(item.id, 'gold_miss', at);
        n_queued := n_queued + 1;
      end if;
    end if;
  end loop;

  perform private.counters_write(false);
  return jsonb_build_object(
    'silver', n_silver, 'gold', n_gold, 'star', n_star, 'bin', n_bin, 'home', n_home,
    'bin_6h', n_warn, 'danger', n_danger, 'saved', n_saved, 'queued', n_queued
  );
end;
$$;
revoke all on function private.run_stage_job(timestamptz) from public, anon, authenticated;

-- Weekly silver_factor tuning (spec 3). silver_factor_tune = false: it only reports, nothing changes.
-- On: among photos whose 24 hours closed in the last week, under 25% at silver → silver_factor_low
-- (0.15), over 60% → silver_factor_high (0.25). Logged in private.threshold_log.
create or replace function private.tune_silver_factor(at timestamptz default now())
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  rules public.product_config;
  total integer;
  reached integer;
  rate numeric;
  next_factor numeric;
begin
  perform private.require_job_context();
  select * into rules from public.product_config where id;
  select count(*)::integer,
         count(*) filter (where hidden.silver_reached_at is not null or photo.stage in ('silver', 'gold', 'star'))::integer
    into total, reached
  from public.photos as photo
  join public.photo_private as hidden on hidden.photo_id = photo.id
  where photo.created_at >= at - interval '8 days'
    and photo.created_at < at - interval '1 day';
  if total = 0 then
    return jsonb_build_object('tuned', false, 'reason', 'no_photos', 'enabled', rules.silver_factor_tune);
  end if;
  rate := round(reached::numeric / total, 4);
  next_factor := case
    when rate < rules.tune_low_rate then rules.silver_factor_low
    when rate > rules.tune_high_rate then rules.silver_factor_high
    else rules.silver_factor
  end;
  if not rules.silver_factor_tune then
    return jsonb_build_object('tuned', false, 'reason', 'disabled', 'enabled', false, 'rate', rate,
      'would_set', next_factor, 'silver_factor', rules.silver_factor);
  end if;
  if next_factor is distinct from rules.silver_factor then
    update public.product_config set silver_factor = next_factor where id;
    insert into private.threshold_log (changed_at, key, old_value, new_value, reason)
    values (at, 'silver_factor', rules.silver_factor::text, next_factor::text,
      format('weekly tune: %s of %s new photos reached silver (%s)', reached, total, rate));
  end if;
  return jsonb_build_object('tuned', next_factor is distinct from rules.silver_factor, 'enabled', true,
    'rate', rate, 'silver_factor', next_factor);
end;
$$;
revoke all on function private.tune_silver_factor(timestamptz) from public, anon, authenticated;

commit;

-- pg_cron (free). Active only once this file is applied where pg_cron exists, and the job itself
-- does nothing while stage_job_enabled is false. Sunday 02:30 UTC is 04:30 Israel in winter.
do $cron$
begin
  if exists (select 1 from pg_catalog.pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('wipe-stage-job', '*/5 * * * *', $job$select private.run_stage_job(now())$job$);
    perform cron.schedule('wipe-silver-tune', '30 2 * * 0', $job$select private.tune_silver_factor(now())$job$);
  else
    raise notice 'pg_cron is not available here: wipe-stage-job and wipe-silver-tune were not scheduled';
  end if;
end;
$cron$;
