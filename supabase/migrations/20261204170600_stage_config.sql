-- One row holds the stage clock. Client copy: src/lib/stage-config.ts.
-- Not applied by the app. photos_before_insert and the grace check read
-- public.stage_rules() instead of their own literals.

create table if not exists public.stage_config (
  id boolean primary key default true check (id),
  new_like_goal integer not null,
  silver_like_goal integer not null,
  star_like_goal integer not null,
  new_window_hours integer not null,
  silver_window_hours integer not null,
  grace_hours integer not null,
  grace_min_downs integer not null,
  photo_max_edge integer not null,
  photo_max_bytes integer not null,
  caption_max integer not null
);

insert into public.stage_config (
  id,
  new_like_goal,
  silver_like_goal,
  star_like_goal,
  new_window_hours,
  silver_window_hours,
  grace_hours,
  grace_min_downs,
  photo_max_edge,
  photo_max_bytes,
  caption_max
) values (
  true, 100, 300, 1000, 24, 24, 2, 20, 1600, 5242880, 200
)
on conflict (id) do nothing;

alter table public.stage_config enable row level security;
alter table public.stage_config force row level security;
revoke all on table public.stage_config from public, anon, authenticated;

create or replace function public.stage_rules()
returns public.stage_config
language sql
stable
security definer
set search_path = ''
as $$
  select * from public.stage_config where id;
$$;

revoke all on function public.stage_rules() from public, anon;
grant execute on function public.stage_rules() to authenticated;

create or replace function public.photos_before_insert()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  rules public.stage_config;
begin
  if new.owner_id is distinct from auth.uid() then
    raise exception 'photo_owner_mismatch';
  end if;

  if new.storage_path is null
     or new.storage_path !~ ('^' || auth.uid()::text || '/[A-Za-z0-9_-]+\.jpe?g$') then
    raise exception 'photo_path_invalid';
  end if;

  select * into rules from public.stage_rules();

  new.stage := 'new';
  new.likes_count := 0;
  new.stage_reached_at := now();
  new.expires_at := now() + make_interval(hours => rules.new_window_hours);
  new.deleted_at := null;
  if new.created_at is null then
    new.created_at := now();
  end if;

  if new.caption is not null then
    new.caption := nullif(btrim(new.caption), '');
    if new.caption is not null and char_length(new.caption) > rules.caption_max then
      raise exception 'caption_too_long';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.photos_before_insert() from public, anon, authenticated;

create or replace function public.photo_should_open_grace(photo uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.photos as item
    join public.photo_private as hidden on hidden.photo_id = item.id
    where item.id = photo
      and item.stage in ('new', 'silver')
      and hidden.downs_count > item.likes_count
      and hidden.downs_count >= (select grace_min_downs from public.stage_rules())
  );
$$;

revoke all on function public.photo_should_open_grace(uuid) from public, anon, authenticated;
