-- v7.5.4 (I-10): a read-only view of the open operational alerts for signed-in ADMINS only.
-- Not applied by the app. Rollback: supabase/rollback/20261216130000_ops_alerts_admin.down.sql.
--
-- public.ops_alerts_open() stays service-only (it needs the job context). This adds a second,
-- separate function for the admin screen:
--   * the check is on the SERVER: public.is_admin() (the caller's own id from the JWT, looked up in
--     public.admins). A non-admin, a signed-out caller and a request with no claims get the error
--     'ops_alerts_admin_only' (SQLSTATE 42501). Hiding the button in the app is not the control.
--   * execute is granted to `authenticated` only (revoked from public and anon); service_role has no
--     business here, it uses ops_alerts_open().
--   * it is read-only: a STABLE function that reads private.ops_alerts and returns the same five
--     columns as ops_alerts_open(). There is no resolve / delete / update RPC and the table stays
--     closed to clients (RLS forced, no grants).
-- No admin or other user is created, no flag is changed, nothing is scheduled.

begin;

create or replace function public.admin_ops_alerts()
returns table (kind text, detail text, first_seen_at timestamptz, last_seen_at timestamptz, seen_count integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not public.is_admin() then
    raise exception 'ops_alerts_admin_only' using errcode = '42501';
  end if;
  return query
  select a.kind, a.detail, a.first_seen_at, a.last_seen_at, a.seen_count
  from private.ops_alerts as a
  where a.resolved_at is null
  order by a.first_seen_at;
end;
$$;

revoke all on function public.admin_ops_alerts() from public, anon, authenticated, service_role;
grant execute on function public.admin_ops_alerts() to authenticated;

commit;
