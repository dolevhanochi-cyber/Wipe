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
  create function auth.uid() returns uuid
  language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant usage on schema auth to anon, authenticated, service_role;
  create schema storage;
  create table storage.buckets (
    id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name text,
    owner uuid,
    unique (bucket_id, name)
  );
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[]
  language plpgsql as $$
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

for (const name of fs.readdirSync(path.join(root, 'migrations')).filter((n) => n.endsWith('.sql')).sort()) {
  await db.exec(fs.readFileSync(path.join(root, 'migrations', name), 'utf8'));
}

async function asRole(role, uid, sql, params) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ''}', false); set role ${role}`);
  try {
    const result = await db.query(sql, params);
    await db.exec('reset role');
    return { rows: result.rows };
  } catch (error) {
    await db.exec('reset role');
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

async function user(email, username) {
  const inserted = await db.query(
    `insert into auth.users (email, raw_user_meta_data, email_confirmed_at)
     values ($1, $2::jsonb, now()) returning id`,
    [email, JSON.stringify({ username, age_confirmed_16: 'true' })],
  );
  return inserted.rows[0].id;
}

const ownerA = await user('owner-a@x.co', 'owner_a');
const ownerB = await user('owner-b@x.co', 'owner_b');
const reporterId = await user('rep@x.co', 'reporter_a');

const photos = [];
for (const [ownerId, count] of [
  [ownerA, 3],
  [ownerB, 3],
]) {
  for (let i = 1; i <= count; i += 1) {
    const inserted = await asRole(
      'authenticated',
      ownerId,
      `insert into public.photos (owner_id, storage_path) values ($1, $2) returning id`,
      [ownerId, `${ownerId}/p${i}.jpg`],
    );
    if (inserted.error) {
      console.error('photo', inserted.error);
      process.exit(1);
    }
    photos.push(inserted.rows[0].id);
  }
}

async function report(photoId) {
  return asRole(
    'authenticated',
    reporterId,
    `insert into public.reports (reporter_id, photo_id, reason) values ($1, $2, 'spam')`,
    [reporterId, photoId],
  );
}

const first = await report(photos[0]);
check('first report is accepted', !first.error, first.error || '');
const duplicate = await report(photos[0]);
check(
  'a second report of the same photo is rejected',
  Boolean(duplicate.error) && /reports_one_per_photo|duplicate key/i.test(duplicate.error),
  duplicate.error || 'inserted',
);
for (let i = 1; i <= 4; i += 1) {
  const next = await report(photos[i]);
  check(`report ${i + 1} is inside the hourly quota`, !next.error, next.error || '');
}
const limited = await report(photos[5]);
check(
  'the sixth report in an hour is rejected',
  Boolean(limited.error) && limited.error.includes('report_hourly_limit'),
  limited.error || 'inserted',
);

if (fails) {
  console.error('FAILS', fails);
  process.exit(1);
}
console.log('REPORT HOURLY OK');
await db.close();
