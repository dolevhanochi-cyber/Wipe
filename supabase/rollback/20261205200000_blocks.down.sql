-- Rolls back 20261205200000_blocks.sql.
-- Restores photo and profile visibility from before user blocks.
-- Does not delete profiles or photos. Admin bans were never stored here.
begin;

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
      and not exists (
        select 1
        from public.profiles as owner
        where owner.id = item.owner_id
          and owner.deletion_requested_at is not null
      )
  ) as ranked
  where ranked.place <= least(greatest(coalesce(limit_count, 20), 1), 50);
$$;

revoke all on function public.weekly_photo_board(integer) from public;
grant execute on function public.weekly_photo_board(integer) to anon, authenticated;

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

  if owner_pending then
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

drop policy if exists photos_select_active on public.photos;
create policy photos_select_active
  on public.photos
  for select
  to anon, authenticated
  using (
    deleted_at is null
    and (
      hidden_at is null
      or owner_id = (select auth.uid())
      or public.viewer_is_admin()
    )
    and (
      owner_id = (select auth.uid())
      or public.viewer_is_admin()
      or not private.owner_is_pending(owner_id)
    )
  );

drop policy if exists profiles_select_public on public.profiles;
create policy profiles_select_public
  on public.profiles
  for select
  to anon, authenticated
  using (
    deletion_requested_at is null
    or id = (select auth.uid())
    or public.viewer_is_admin()
  );

drop trigger if exists blocks_before_insert on public.blocks;
drop function if exists public.blocks_before_insert();
drop function if exists public.my_block_list();
drop function if exists public.block_peer(uuid);
drop function if exists public.is_blocked_pair(uuid, uuid);
drop function if exists private.is_blocked_pair(uuid, uuid);
drop table if exists public.blocks;

alter table public.product_config drop column if exists block_burst_window_minutes;
alter table public.product_config drop column if exists block_burst_limit;
alter table public.product_config drop column if exists block_daily_limit;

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
