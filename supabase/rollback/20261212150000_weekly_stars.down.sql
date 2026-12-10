-- Rolls back 20261212150000_weekly_stars.sql.
-- Unschedules wipe-weekly-stars, drops the weekly stars functions, the archive tables, the
-- votes index and the two config columns. No vote or photo is touched.
-- Aborts while closed weeks are archived (their crowns would be lost), unless in the same transaction (L-24, never at session level):
--   begin;
--   set local wipe.rollback_force = 'on';
--   -- then this file (its own begin only warns; its commit ends the transaction)
-- Not applied by the app.

begin;

do $$
begin
  if coalesce(current_setting('wipe.rollback_force', true), '') <> 'on'
     and to_regclass('private.weekly_closed') is not null then
    if exists (select 1 from private.weekly_closed) then
      raise exception 'weekly_results_remain: archived weeks exist. Use set local wipe.rollback_force = on to roll back anyway.';
    end if;
  end if;
end;
$$;

do $cron$
begin
  if to_regnamespace('cron') is not null then
    if exists (select 1 from cron.job where jobname = 'wipe-weekly-stars') then
      perform cron.unschedule('wipe-weekly-stars');
    end if;
  end if;
end;
$cron$;

drop function if exists public.star_weeks(uuid);
drop function if exists public.weekly_stars_me();
drop function if exists public.weekly_stars_creators(integer);
drop function if exists public.weekly_stars_photos(integer);
drop function if exists private.close_weekly_stars(timestamptz);
drop table if exists private.weekly_results;
drop table if exists private.weekly_closed;
drop function if exists private.weekly_creator_ranks(uuid, timestamptz, timestamptz);
drop function if exists private.weekly_photo_ranks(uuid, timestamptz, timestamptz);
drop function if exists private.weekly_photo_likes(uuid, timestamptz, timestamptz);
drop function if exists private.week_end(timestamptz);
drop function if exists private.week_start(timestamptz);
drop index if exists public.votes_like_updated_idx;

alter table public.product_config drop constraint if exists product_config_weekly_top_n_valid;
alter table public.product_config drop constraint if exists product_config_weekly_reset_dow_valid;
alter table public.product_config drop column if exists weekly_top_n;
alter table public.product_config drop column if exists weekly_reset_dow;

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

-- L-24: never leave the force on in the session, even if it was set without LOCAL.
select set_config('wipe.rollback_force', 'off', false);

commit;
