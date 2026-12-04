-- Admins are a separate table so a user cannot grant the role to themselves.
-- No seed row: this repository is public. Insert the owner from the dashboard.
-- RLS is on and there are no policies, so anon and authenticated cannot read
-- or write the table. The service role bypasses RLS. is_admin() is the only
-- supported check, for later policies (reports, photo removal).

create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.admins enable row level security;

revoke all on table public.admins from public, anon, authenticated;

create or replace function public.is_admin(uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.admins
    where user_id = uid
  );
$$;

revoke all on function public.is_admin(uuid) from public, anon;
grant execute on function public.is_admin(uuid) to authenticated;
