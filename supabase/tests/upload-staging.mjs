import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const db = new PGlite();
let fails = 0;
const check = (name, cond, detail = '') => {
  if (!cond) fails += 1;
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
};

await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text,
    raw_user_meta_data jsonb,
    email_confirmed_at timestamptz
  );
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant usage on schema auth to anon, authenticated, service_role;
  create schema storage;
  create table storage.buckets (
    id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text,
    name text,
    owner uuid
  );
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language plpgsql as $$
  declare parts text[];
  begin
    parts := string_to_array(name, '/');
    return parts[1:array_length(parts, 1) - 1];
  end $$;
  grant usage on schema storage to anon, authenticated, service_role;
  grant all on storage.objects to anon, authenticated, service_role;
  grant usage on schema public to anon, authenticated, service_role;
  create function storage.protect_delete()
  returns trigger
  language plpgsql
  as $$
  begin
    raise exception 'protect_buckets_delete';
  end
  $$;
  create trigger protect_buckets_delete
    before delete on storage.buckets
    for each statement
    execute function storage.protect_delete();
`);

for (const name of fs.readdirSync(path.join(root, 'migrations')).filter((entry) => entry.endsWith('.sql')).sort()) {
  await db.exec(fs.readFileSync(path.join(root, 'migrations', name), 'utf8'));
}

const bucket = await db.query(
  `select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'upload-staging'`,
);
check(
  'upload-staging is private, 5MB, and jpeg/png/webp',
  bucket.rows[0]?.public === false &&
    Number(bucket.rows[0]?.file_size_limit) === 5242880 &&
    (bucket.rows[0]?.allowed_mime_types ?? []).includes('image/jpeg') &&
    (bucket.rows[0]?.allowed_mime_types ?? []).includes('image/png') &&
    (bucket.rows[0]?.allowed_mime_types ?? []).includes('image/webp'),
  JSON.stringify(bucket.rows[0]),
);

const names = await db.query(
  `select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects'`,
);
const policies = new Set(names.rows.map((row) => row.policyname));
for (const kept of [
  'upload_staging_insert_own',
  'upload_staging_select_own',
  'upload_staging_delete_own',
  'photos_storage_delete_own',
  'avatars_delete_own',
  'photos_select_own',
  'avatars_select_own',
]) {
  check(`keeps ${kept}`, policies.has(kept));
}
for (const dropped of [
  'photos_storage_insert_own',
  'photos_storage_update_own',
  'avatars_insert_own',
  'avatars_update_own',
]) {
  check(`drops ${dropped}`, !policies.has(dropped));
}

const uid = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';

async function asUser(id, sql) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${id}', false); set role authenticated`);
  try {
    await db.exec(sql);
    await db.exec('reset role');
    return { error: null };
  } catch (error) {
    await db.exec('reset role');
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

const ownStaging = await asUser(
  uid,
  `insert into storage.objects (bucket_id, name) values ('upload-staging', '${uid}/a.jpg')`,
);
check('the owner can stage their own file', !ownStaging.error, ownStaging.error || '');
const otherStaging = await asUser(
  uid,
  `insert into storage.objects (bucket_id, name) values ('upload-staging', '${other}/a.jpg')`,
);
check('the owner cannot stage into another folder', Boolean(otherStaging.error), otherStaging.error || 'inserted');
const publicInsert = await asUser(
  uid,
  `insert into storage.objects (bucket_id, name) values ('photos', '${uid}/a.jpg')`,
);
check('the owner cannot insert into the public photos bucket', Boolean(publicInsert.error), publicInsert.error || 'inserted');
let serviceError = '';
try {
  await db.exec('reset role');
  await db.exec('set role service_role');
  await db.exec(
    `insert into storage.objects (bucket_id, name) values ('photos', '${uid}/published.jpg')`,
  );
} catch (error) {
  serviceError = error instanceof Error ? error.message : String(error);
}
check('service_role can still write the public bucket', serviceError === '', serviceError);

await db.exec('reset role');
await db.exec(fs.readFileSync(path.join(root, 'rollback', '20261205220000_upload_staging.down.sql'), 'utf8'));
const stillThere = await db.query(`select id from storage.buckets where id = 'upload-staging'`);
check('the down leaves the staging bucket in place', stillThere.rows.length === 1, String(stillThere.rows.length));
const restored = await db.query(
  `select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects'`,
);
const restoredNames = new Set(restored.rows.map((row) => row.policyname));
check('the down restores client inserts', restoredNames.has('photos_storage_insert_own') && restoredNames.has('avatars_insert_own'));
check('the down drops the staging policies', !restoredNames.has('upload_staging_insert_own'));
await db.exec(fs.readFileSync(path.join(root, 'migrations', '20261205220000_upload_staging.sql'), 'utf8'));
const again = await db.query(
  `select public, file_size_limit from storage.buckets where id = 'upload-staging'`,
);
const againPolicies = await db.query(
  `select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects'`,
);
const againNames = new Set(againPolicies.rows.map((row) => row.policyname));
check(
  'applying the migration again after the down keeps the private bucket',
  again.rows.length === 1 && again.rows[0].public === false && Number(again.rows[0].file_size_limit) === 5242880,
  JSON.stringify(again.rows[0]),
);
check(
  'applying the migration again restores the staging policies',
  againNames.has('upload_staging_insert_own') &&
    againNames.has('upload_staging_select_own') &&
    againNames.has('upload_staging_delete_own') &&
    !againNames.has('photos_storage_insert_own') &&
    !againNames.has('avatars_insert_own'),
);
let deleteBlocked = '';
try {
  await db.exec(`delete from storage.buckets where id = 'upload-staging'`);
} catch (error) {
  deleteBlocked = error instanceof Error ? error.message : String(error);
}
check('a bucket delete is blocked', deleteBlocked.includes('protect_buckets_delete'), deleteBlocked || 'deleted');

if (fails) {
  console.error('FAILS', fails);
  process.exit(1);
}
console.log('UPLOAD STAGING OK');
await db.close();
