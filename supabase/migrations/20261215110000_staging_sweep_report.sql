-- v7.5.3 M-11: report-only sweep for old files in the private upload-staging bucket. Not applied by the app.
-- Rollback: supabase/rollback/20261215110000_staging_sweep_report.down.sql.
--
-- upload-staging holds uploads that have not been published yet (the client uploads there, strip-photo-exif
-- publishes and removes them). A staged file that stays for a long time is abandoned. This migration only
-- adds a LIST function: public.old_upload_staging_objects(older_than, max_rows). It removes nothing, there is
-- no delete in it, and scripts/report-staging-sweep.mjs refuses --apply. Removing staged files is not built
-- and needs Dolev's approval. Service context only (I-3).

begin;

create or replace function public.old_upload_staging_objects(
  older_than interval default interval '24 hours',
  max_rows integer default 200
)
returns table (name text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_job_context();
  if older_than is null or older_than < interval '1 hour' then
    raise exception 'staging_threshold_too_small: older_than must be at least 1 hour';
  end if;
  return query
  select object.name, object.created_at
  from storage.objects as object
  where object.bucket_id = 'upload-staging'
    and object.created_at < now() - older_than
  order by object.created_at
  limit least(greatest(coalesce(max_rows, 200), 1), 1000);
end;
$$;

revoke all on function public.old_upload_staging_objects(interval, integer) from public, anon, authenticated;
grant execute on function public.old_upload_staging_objects(interval, integer) to service_role;

commit;
