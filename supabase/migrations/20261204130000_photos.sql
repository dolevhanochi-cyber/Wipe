-- Photos. Stage timing columns are filled so a later job can promote or delete
-- them. This migration does not run that job.
-- new: 24 hours to reach 100 likes, then silver.
-- silver: 24 hours from stage_reached_at to reach 300 likes, then gold (kept).
-- star: 1000 likes.
-- wipe down (new and silver only): if downs > likes and downs >= 20, grace_until
-- is a 2 hour window. The job that sets grace_until is not in this migration.

create type public.photo_stage as enum ('new', 'silver', 'gold', 'star');

create table public.photos (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  storage_path text not null,
  caption text,
  stage public.photo_stage not null default 'new',
  likes_count integer not null default 0,
  downs_count integer not null default 0,
  stage_reached_at timestamptz not null default now(),
  expires_at timestamptz,
  grace_until timestamptz,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint photos_counts_nonnegative check (likes_count >= 0 and downs_count >= 0),
  constraint photos_caption_length check (caption is null or char_length(caption) <= 200),
  constraint photos_storage_path_unique unique (storage_path)
);

create index photos_feed_created_idx
  on public.photos (created_at desc)
  where deleted_at is null;

create index photos_owner_idx on public.photos (owner_id);

create or replace function public.photos_before_insert()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.owner_id is distinct from auth.uid() then
    raise exception 'photo_owner_mismatch';
  end if;

  if new.storage_path is null
     or new.storage_path !~ ('^' || auth.uid()::text || '/[A-Za-z0-9_-]+\.jpe?g$') then
    raise exception 'photo_path_invalid';
  end if;

  new.stage := 'new';
  new.likes_count := 0;
  new.downs_count := 0;
  new.stage_reached_at := now();
  new.expires_at := now() + interval '24 hours';
  new.grace_until := null;
  new.deleted_at := null;
  if new.created_at is null then
    new.created_at := now();
  end if;

  if new.caption is not null then
    new.caption := nullif(btrim(new.caption), '');
    if new.caption is not null and char_length(new.caption) > 200 then
      raise exception 'caption_too_long';
    end if;
  end if;

  return new;
end;
$$;

create trigger photos_before_insert
  before insert on public.photos
  for each row execute function public.photos_before_insert();

alter table public.photos enable row level security;

create policy photos_select_active
  on public.photos
  for select
  to anon, authenticated
  using (deleted_at is null);

create policy photos_insert_own
  on public.photos
  for insert
  to authenticated
  with check (
    owner_id = auth.uid()
    and storage_path like auth.uid()::text || '/%'
  );

revoke all on table public.photos from public, anon, authenticated;
grant select on table public.photos to anon, authenticated;
grant insert on table public.photos to authenticated;

revoke all on function public.photos_before_insert() from public, anon, authenticated;

comment on column public.photos.expires_at is
  'Deadline for the current limited stage. New photos: 24h from insert. Silver: 24h from stage_reached_at. Null for gold and star.';
comment on column public.photos.grace_until is
  '2h window when downs exceed likes and downs are at least 20. New and silver only. Set by a later job.';
comment on column public.photos.stage_reached_at is
  'When the current stage started. Silver''s 24h window starts here.';
