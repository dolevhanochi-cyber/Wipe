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
    bucket_id text references storage.buckets (id),
    name text, owner uuid, unique (bucket_id, name)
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

async function asUser(id, sql, params) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${id}', false); set role authenticated`);
  try {
    await db.query(sql, params);
    await db.exec('reset role');
    return { error: null };
  } catch (error) {
    await db.exec('reset role');
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

const inserted = await db.query(
  `insert into auth.users (email, raw_user_meta_data, email_confirmed_at)
   values ('ava@x.co', '{"username":"ava_one","age_confirmed_16":"true"}'::jsonb, now())
   returning id`,
);
const uid = inserted.rows[0].id;
const other = '22222222-2222-4222-8222-222222222222';
const fileId = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

async function setAvatar(value) {
  return asUser(uid, `update public.profiles set avatar_url = $1 where id = $2`, [value, uid]);
}

const legacy = await setAvatar(`${uid}/avatar`);
check('the legacy avatar path still saves', !legacy.error, legacy.error || '');
for (const ext of ['jpg', 'png', 'webp']) {
  const saved = await setAvatar(`${uid}/${fileId}.${ext}`);
  check(`a flag-on ${ext} path saves`, !saved.error, saved.error || '');
}
const foreign = await setAvatar(`${other}/${fileId}.jpg`);
check('another user id is rejected', Boolean(foreign.error) && foreign.error.includes('avatar_ref_invalid'), foreign.error || 'saved');
const gif = await setAvatar(`${uid}/${fileId}.gif`);
check('a bad extension is rejected', Boolean(gif.error) && gif.error.includes('avatar_ref_invalid'), gif.error || 'saved');
const plain = await setAvatar(`${uid}/not-a-uuid.jpg`);
check('a path that is not a uuid file is rejected', Boolean(plain.error) && plain.error.includes('avatar_ref_invalid'), plain.error || 'saved');

const downSql = fs.readFileSync(
  path.join(root, 'rollback', '20261205230000_avatar_ref_unique_paths.down.sql'),
  'utf8',
);
let blockedDown = '';
try {
  await db.exec('reset role');
  await db.exec(downSql);
} catch (error) {
  blockedDown = error instanceof Error ? error.message : String(error);
  await db.exec('rollback');
}
check(
  'the down fails while a uuid avatar is stored',
  blockedDown.includes('avatar_uuid_paths_remain'),
  blockedDown || 'applied',
);
const stillAllowed = await setAvatar(`${uid}/${fileId}.jpg`);
check('the wide check remains after the refused down', !stillAllowed.error, stillAllowed.error || '');
const legacyAgain = await setAvatar(`${uid}/avatar`);
check('a legacy avatar is stored before the down', !legacyAgain.error, legacyAgain.error || '');
let narrowed = '';
try {
  await db.exec('reset role');
  await db.exec(downSql);
} catch (error) {
  narrowed = error instanceof Error ? error.message : String(error);
}
check('the down succeeds when no uuid avatar remains', narrowed === '', narrowed);
const afterDown = await setAvatar(`${uid}/${fileId}.jpg`);
check(
  'a uuid avatar is rejected after the down',
  Boolean(afterDown.error) && afterDown.error.includes('avatar_ref_invalid'),
  afterDown.error || 'saved',
);

if (fails) {
  console.error('FAILS', fails);
  process.exit(1);
}
console.log('AVATAR REF OK');
await db.close();
