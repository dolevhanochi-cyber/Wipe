-- Rolls back 20261211130000_reactions.sql.
-- Drops reactions, the rate log and photos.reaction_counts (their data is lost).
-- Aborts if a reaction_digest notice exists, because the older kind check would reject it.

begin;

do $$
begin
  -- I-1 (מגן v7.3): stop while public.reactions has rows, not only while its notices exist.
  if to_regclass('public.reactions') is not null and exists (select 1 from public.reactions) then
    raise exception 'reactions_remain: public.reactions has rows. Remove them (with approval) before this rollback.';
  end if;
  if exists (select 1 from public.owner_notices where kind = 'reaction_digest') then
    raise exception 'reaction_notices_remain: owner_notices has reaction_digest rows. Remove them (with approval) before this rollback.';
  end if;
end;
$$;

drop function if exists public.set_reaction(uuid, smallint);

alter table public.owner_notices drop constraint if exists owner_notices_kind_known;
alter table public.owner_notices add constraint owner_notices_kind_known
  check (kind in ('photo_hidden', 'photo_restored', 'wow_received', 'wow_unlocked'));

drop table if exists private.reaction_events;
drop table if exists public.reactions;

create or replace function public.photos_social_defaults()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.wow_count := 0;
  return new;
end;
$$;

revoke all on function public.photos_social_defaults() from public, anon, authenticated;

alter table public.photos drop column if exists reaction_counts;

alter table public.product_config drop column if exists reaction_rate_limit_per_min;
alter table public.product_config drop column if exists reaction_allowed_in_bin;
alter table public.product_config drop column if exists reaction_own_photo;
alter table public.product_config drop column if exists reaction_faces;
alter table public.product_config drop column if exists reactions_enabled;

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
