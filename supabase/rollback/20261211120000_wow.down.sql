-- Rolls back 20261211120000_wow.sql.
-- Drops the wows table, wow_count and wow_unlocked_at (their data is lost, as with
-- the other column rollbacks). Does not delete photos or profiles.
-- Aborts if a wow notice exists, because the older kind check would reject it.
-- Remove those notices first, only with approval.

begin;

do $$
begin
  -- I-1 (מגן v7.3): stop while public.wows has rows, not only while its notices exist.
  if to_regclass('public.wows') is not null and exists (select 1 from public.wows) then
    raise exception 'wows_remain: public.wows has rows. Remove them (with approval) before this rollback.';
  end if;
  if exists (select 1 from public.owner_notices where kind in ('wow_received', 'wow_unlocked')) then
    raise exception 'wow_notices_remain: owner_notices has wow_received or wow_unlocked rows. Remove them (with approval) before this rollback.';
  end if;
end;
$$;

drop function if exists public.effective_likes(integer, integer, integer);
drop function if exists public.wow_points(integer, integer);
drop trigger if exists photos_unlock_wow on public.photos;
drop function if exists public.photos_unlock_wow();
drop function if exists public.give_wow(uuid);
drop function if exists public.wow_status();
drop function if exists private.wows_given_today(uuid);
drop function if exists private.wow_day_start(text);

alter table public.owner_notices drop constraint if exists owner_notices_kind_known;
alter table public.owner_notices add constraint owner_notices_kind_known
  check (kind in ('photo_hidden', 'photo_restored'));
alter table public.owner_notices drop column if exists updated_at;
alter table public.owner_notices drop column if exists group_count;
alter table public.owner_notices drop column if exists actor_id;

drop table if exists public.wows;

drop trigger if exists photos_social_defaults on public.photos;
drop function if exists public.photos_social_defaults();
drop trigger if exists profiles_lock_wow_unlock on public.profiles;
drop function if exists public.profiles_lock_wow_unlock();

alter table public.photos drop constraint if exists photos_wow_count_nonnegative;
alter table public.photos drop column if exists wow_count;
alter table public.profiles drop column if exists wow_unlocked_at;

alter table public.product_config drop column if exists wow_longpress_slop_px;
alter table public.product_config drop column if exists wow_longpress_ms;
alter table public.product_config drop column if exists wow_unlock_on;
alter table public.product_config drop column if exists wow_timezone;
alter table public.product_config drop column if exists wow_daily_limit;
alter table public.product_config drop column if exists wow_value;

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
