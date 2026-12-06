-- Rolls back 20261205120000_report_autohide.sql.
-- Does not delete photos or reports.
-- photos_select_active (and any other policy or routine still calling
-- viewer_is_admin) is removed before the function. Postgres refuses
-- to drop a function while a policy depends on it.
begin;

drop trigger if exists reports_after_insert on public.reports;
drop function if exists public.reports_after_insert();
drop function if exists public.hide_photo_for_reports(uuid);
drop function if exists public.restore_hidden_photo(uuid);

do $$
declare
  dependent record;
begin
  for dependent in
    select
      n.nspname as schema_name,
      c.relname as table_name,
      p.polname as policy_name
    from pg_policy as p
    join pg_class as c on c.oid = p.polrelid
    join pg_namespace as n on n.oid = c.relnamespace
    where coalesce(pg_get_expr(p.polqual, p.polrelid), '') ilike '%viewer_is_admin%'
       or coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') ilike '%viewer_is_admin%'
  loop
    execute format(
      'drop policy %I on %I.%I',
      dependent.policy_name,
      dependent.schema_name,
      dependent.table_name
    );
  end loop;

  for dependent in
    select
      n.nspname as schema_name,
      p.proname as function_name,
      pg_get_function_identity_arguments(p.oid) as args,
      p.oid as function_id
    from pg_proc as p
    join pg_namespace as n on n.oid = p.pronamespace
    join pg_language as l on l.oid = p.prolang
    where n.nspname = 'public'
      and p.prokind = 'f'
      and p.proname <> 'viewer_is_admin'
      and l.lanname in ('sql', 'plpgsql')
  loop
    if pg_get_functiondef(dependent.function_id) ilike '%viewer_is_admin%' then
      execute format(
        'drop function if exists %I.%I(%s)',
        dependent.schema_name,
        dependent.function_name,
        dependent.args
      );
    end if;
  end loop;
end;
$$;

drop policy if exists photos_select_active on public.photos;
create policy photos_select_active
  on public.photos
  for select
  to anon, authenticated
  using (deleted_at is null);

drop function if exists public.viewer_is_admin();

drop policy if exists owner_notices_select_own on public.owner_notices;
drop table if exists public.owner_notices;

alter table public.photos drop column if exists grace_remaining;
alter table public.photos drop column if exists timer_remaining;
alter table public.photos drop column if exists hidden_at;

commit;
