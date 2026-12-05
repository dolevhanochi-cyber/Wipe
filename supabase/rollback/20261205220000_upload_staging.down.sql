-- Restores the storage policies from 20261204130100_photos_bucket.sql
-- and 20261203120100_avatars_bucket.sql. Does not delete photo or avatar files.

begin;

-- Do not delete storage.buckets here. protect_buckets_delete rejects that
-- delete and rolls this whole script back, so the policies would stay gone.
-- Remove the upload-staging bucket separately through the Storage API, and
-- only with approval. This file only restores the client write policies.

drop policy if exists upload_staging_insert_own on storage.objects;
drop policy if exists upload_staging_select_own on storage.objects;
drop policy if exists upload_staging_delete_own on storage.objects;

create policy photos_storage_insert_own
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy photos_storage_update_own
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy avatars_insert_own
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy avatars_update_own
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

commit;
