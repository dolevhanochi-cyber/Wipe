import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const db = new PGlite();
let fails = 0;

function check(name, cond, detail = '') {
  if (!cond) fails += 1;
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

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
    id text primary key,
    name text,
    public boolean,
    file_size_limit bigint,
    allowed_mime_types text[]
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
  declare
    parts text[];
  begin
    parts := string_to_array(name, '/');
    return parts[1:array_length(parts, 1) - 1];
  end
  $$;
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

const migrations = fs
  .readdirSync(path.join(root, 'migrations'))
  .filter((name) => name.endsWith('.sql'))
  .sort();
for (const name of migrations) {
  await db.exec(fs.readFileSync(path.join(root, 'migrations', name), 'utf8'));
}

async function query(sql, params) {
  try {
    const result = await db.query(sql, params);
    return { rows: result.rows };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

async function asRole(role, uid, sql, params) {
  await db.exec(
    `reset role; select set_config('request.jwt.claim.sub', '${uid ?? ''}', false); set role ${role}`,
  );
  const result = await query(sql, params);
  await db.exec('reset role');
  return result;
}

async function su(sql, params) {
  await db.exec('reset role');
  return query(sql, params);
}

const owner = await su(
  `insert into auth.users (email, raw_user_meta_data, email_confirmed_at)
   values ('owner@x.co', '{"username":"owner_a","age_confirmed_16":"true"}'::jsonb, now())
   returning id`,
);
const other = await su(
  `insert into auth.users (email, raw_user_meta_data, email_confirmed_at)
   values ('other@x.co', '{"username":"other_b","age_confirmed_16":"true"}'::jsonb, now())
   returning id`,
);
if (owner.error || other.error) {
  console.error('user insert', owner.error || other.error);
  process.exit(1);
}
const ownerId = owner.rows[0].id;
const otherId = other.rows[0].id;

const photo = await asRole(
  'authenticated',
  ownerId,
  `insert into public.photos (owner_id, storage_path) values ($1, $2) returning id`,
  [ownerId, `${ownerId}/p1.jpg`],
);
check('owner can upload a photo', !photo.error && photo.rows?.length === 1, photo.error || '');
const photoId = photo.rows?.[0]?.id;

const visible = await asRole('anon', null, `select id from public.photos where id = $1`, [photoId]);
check('anon can read a live photo', !visible.error && visible.rows?.length === 1, visible.error || '');

const profiles = await asRole('anon', null, `select id from public.profiles where id = $1`, [ownerId]);
check('anon can read a public profile', !profiles.error && profiles.rows?.length === 1, profiles.error || '');

const adminExec = await su(
  `select
     has_function_privilege('anon', 'public.viewer_is_admin()', 'execute') as viewer,
     has_function_privilege('anon', 'private.owner_is_pending(uuid)', 'execute') as pending,
     has_function_privilege('anon', 'public.is_admin()', 'execute') as admin`,
);
check(
  'anon may execute the policy helpers and not is_admin()',
  adminExec.rows?.[0]?.viewer === true &&
    adminExec.rows?.[0]?.pending === true &&
    adminExec.rows?.[0]?.admin === false,
  JSON.stringify(adminExec.rows?.[0] || adminExec.error),
);

const requested = await asRole('authenticated', ownerId, `select public.request_account_deletion()`);
check('owner can request deletion', !requested.error, requested.error || '');

const anonPhoto = await asRole('anon', null, `select id from public.photos where id = $1`, [photoId]);
check(
  'anon does not see a pending owner photo',
  !anonPhoto.error && anonPhoto.rows?.length === 0,
  anonPhoto.error || String(anonPhoto.rows?.length),
);
const otherPhoto = await asRole(
  'authenticated',
  otherId,
  `select id from public.photos where id = $1`,
  [photoId],
);
check(
  'another user does not see a pending owner photo',
  !otherPhoto.error && otherPhoto.rows?.length === 0,
  otherPhoto.error || String(otherPhoto.rows?.length),
);
const ownPhoto = await asRole(
  'authenticated',
  ownerId,
  `select id from public.photos where id = $1`,
  [photoId],
);
check(
  'the pending owner still sees their photo',
  !ownPhoto.error && ownPhoto.rows?.length === 1,
  ownPhoto.error || String(ownPhoto.rows?.length),
);

await su(`alter table public.profiles disable trigger profiles_avatar_ref`);
const legacy = await su(`update public.profiles set avatar_url = 'legacy/avatar.jpg?v=1' where id = $1`, [
  ownerId,
]);
await su(`alter table public.profiles enable trigger profiles_avatar_ref`);
check('a legacy avatar row can be stored for the test', !legacy.error, legacy.error || '');

const renamed = await asRole(
  'authenticated',
  ownerId,
  `update public.profiles set display_name = 'Ada' where id = $1 returning display_name`,
  [ownerId],
);
check(
  'a legacy avatar row can still change another column',
  !renamed.error && renamed.rows?.[0]?.display_name === 'Ada',
  renamed.error || JSON.stringify(renamed.rows),
);

const rejected = await asRole(
  'authenticated',
  ownerId,
  `update public.profiles set avatar_url = 'https://evil.example/a' where id = $1`,
  [ownerId],
);
check('a new avatar URL outside the bucket is rejected', Boolean(rejected.error), rejected.error || 'updated');

const accepted = await asRole(
  'authenticated',
  ownerId,
  `update public.profiles set avatar_url = $2 where id = $1 returning avatar_url`,
  [ownerId, `${ownerId}/avatar`],
);
check(
  'a path-only avatar is accepted',
  !accepted.error && accepted.rows?.[0]?.avatar_url === `${ownerId}/avatar`,
  accepted.error || JSON.stringify(accepted.rows),
);

const publicPending = await su(`select to_regprocedure('public.owner_is_pending(uuid)') as fn`);
check('public.owner_is_pending does not exist', publicPending.rows?.[0]?.fn === null, String(publicPending.rows?.[0]?.fn));
const exposedPending = await su(
  `select count(*)::int as n
   from pg_proc p
   join pg_namespace n on n.oid = p.pronamespace
   where p.proname = 'owner_is_pending'
     and n.nspname = any (array['public', 'graphql_public'])`,
);
check(
  'PostgREST exposed schemas cannot reach owner_is_pending',
  exposedPending.rows?.[0]?.n === 0,
  String(exposedPending.rows?.[0]?.n),
);

if (fails > 0) {
  console.error('FAILS', fails);
  process.exit(1);
}
console.log('PENDING PHOTOS OK');
await db.close();
