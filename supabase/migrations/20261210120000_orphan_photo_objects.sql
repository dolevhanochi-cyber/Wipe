-- L-14 orphan sweep, code only. Not applied by the app, not scheduled, not run.
-- Lists files in the public `photos` bucket that no public.photos row points at,
-- older than a threshold. It only lists. Removal is done by
-- scripts/cleanup-orphan-photos.mjs through the Storage API, and only with --apply.
--
-- A file is an orphan when the client uploaded it (or the strip function
-- published it) and the row insert then failed, and the client's own best-effort
-- delete (src/lib/photo-cleanup.ts) also failed, or the response never arrived.
-- A soft-deleted photo keeps its row, so it is not listed.
--
-- The threshold floor is 1 hour so a file that is still being saved is never listed.

create or replace function public.orphan_photo_objects(
  older_than interval default interval '24 hours',
  max_rows integer default 200
)
returns table (name text, created_at timestamptz)
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if older_than is null or older_than < interval '1 hour' then
    raise exception 'orphan_threshold_too_small: older_than must be at least 1 hour';
  end if;

  return query
  select object.name, object.created_at
  from storage.objects as object
  where object.bucket_id = 'photos'
    and object.created_at < now() - older_than
    and not exists (
      select 1
      from public.photos as photo
      where photo.storage_path = object.name
    )
  order by object.created_at
  limit least(greatest(coalesce(max_rows, 200), 1), 1000);
end
$$;

revoke all on function public.orphan_photo_objects(interval, integer) from public;
revoke all on function public.orphan_photo_objects(interval, integer) from anon, authenticated;
grant execute on function public.orphan_photo_objects(interval, integer) to service_role;
