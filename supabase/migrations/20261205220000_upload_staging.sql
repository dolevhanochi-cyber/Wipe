-- Private staging bucket. The client can write only its own folder.
-- Direct inserts and updates on the public photos and avatars buckets stop.
-- Public read stays (the buckets remain public). Owner DELETE stays, so a
-- person can still remove their own file. Account deletion does not delete
-- storage objects, so keeping owner DELETE does not change that flow.
-- Not applied by the app.

begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'upload-staging',
  'upload-staging',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy upload_staging_insert_own
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'upload-staging'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy upload_staging_select_own
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'upload-staging'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy upload_staging_delete_own
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'upload-staging'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists photos_storage_insert_own on storage.objects;
drop policy if exists photos_storage_update_own on storage.objects;
drop policy if exists avatars_insert_own on storage.objects;
drop policy if exists avatars_update_own on storage.objects;

commit;
