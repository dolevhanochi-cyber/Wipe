import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const db = new PGlite();
const { sweep, parseArgs } = await import(path.resolve(root, '..', 'scripts', 'cleanup-orphan-photos.mjs'));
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
    owner uuid,
    created_at timestamptz not null default now()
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


const uid = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';

await db.exec(`
  insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
    ('${uid}', 'a@example.com', '{"username":"owner_a","age_confirmed_16":"true"}'::jsonb, now()),
    ('${other}', 'b@example.com', '{"username":"other_b","age_confirmed_16":"true"}'::jsonb, now());
`);

const fn = await db.query(
  `select p.prosecdef, has_function_privilege('anon', p.oid, 'execute') as anon_exec,
          has_function_privilege('authenticated', p.oid, 'execute') as auth_exec,
          has_function_privilege('service_role', p.oid, 'execute') as service_exec
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'orphan_photo_objects'`,
);
check('the sweep list is security invoker', fn.rows[0]?.prosecdef === false);
check('anon and authenticated cannot run it', fn.rows[0]?.anon_exec === false && fn.rows[0]?.auth_exec === false);
check('service_role can run it', fn.rows[0]?.service_exec === true);

// A saved photo, a soft-deleted photo, an old orphan, a fresh orphan, an avatar-bucket file, a staging file.
await db.exec(`
  set session_replication_role = replica;
  insert into public.photos (owner_id, storage_path) values
    ('${uid}', '${uid}/kept.jpg'),
    ('${uid}', '${uid}/soft-deleted.jpg');
  update public.photos set deleted_at = now() where storage_path = '${uid}/soft-deleted.jpg';
  insert into storage.objects (bucket_id, name, created_at) values
    ('photos', '${uid}/kept.jpg', now() - interval '3 days'),
    ('photos', '${uid}/soft-deleted.jpg', now() - interval '3 days'),
    ('photos', '${uid}/orphan-old.jpg', now() - interval '3 days'),
    ('photos', '${other}/orphan-older.jpg', now() - interval '5 days'),
    ('photos', '${uid}/orphan-fresh.jpg', now() - interval '2 hours'),
    ('avatars', '${uid}/avatar-old.jpg', now() - interval '9 days'),
    ('upload-staging', '${uid}/staged-old.jpg', now() - interval '9 days');
  set session_replication_role = origin;
`);

const listed = await db.query(`select name from public.orphan_photo_objects()`);
check(
  'lists only old photos files with no row, oldest first',
  JSON.stringify(listed.rows.map((r) => r.name)) ===
    JSON.stringify([`${other}/orphan-older.jpg`, `${uid}/orphan-old.jpg`]),
  JSON.stringify(listed.rows),
);
const short = await db.query(`select name from public.orphan_photo_objects(interval '1 hour')`);
check('a shorter threshold also lists the 2 hour file', short.rows.length === 3, String(short.rows.length));
const limited = await db.query(`select name from public.orphan_photo_objects(interval '24 hours', 1)`);
check('max_rows limits the list', limited.rows.length === 1);
let tooSmall = '';
try {
  await db.query(`select * from public.orphan_photo_objects(interval '5 minutes')`);
} catch (error) {
  tooSmall = error instanceof Error ? error.message : String(error);
}
check('a threshold under 1 hour is refused', tooSmall.includes('orphan_threshold_too_small'), tooSmall);

let anonDenied = '';
try {
  await db.exec(`set role authenticated`);
  await db.query(`select * from public.orphan_photo_objects()`);
} catch (error) {
  anonDenied = error instanceof Error ? error.message : String(error);
} finally {
  await db.exec('reset role');
}
check('an authenticated user is denied', anonDenied.includes('permission denied'), anonDenied);

const before = await db.query(`select count(*)::int as n from storage.objects`);
check('listing deleted nothing', before.rows[0].n === 7);

// The script: dry run is the default and removes nothing.
const calls = { rpc: [], removed: [] };
const lateRow = new Set();
const fakeClient = () => ({
  from: (table) => ({
    select: () => ({
      eq: (_column, value) => ({
        limit: async () => {
          if (table !== 'photos') return { data: null, error: { message: 'wrong table' } };
          if (value.includes('orphan-older') && lateRow.has('fail')) throw new Error('offline');
          if (lateRow.has(value)) return { data: [{ id: 'late' }], error: null };
          const result = await db.query('select id from public.photos where storage_path = $1', [value]);
          return { data: result.rows, error: null };
        },
      }),
    }),
  }),
  rpc: async (name, args) => {
    calls.rpc.push([name, args]);
    const result = await db.query(`select name from public.${name}()`);
    return { data: result.rows, error: null };
  },
  storage: {
    from: (bucket) => ({
      remove: async (names) => {
        calls.removed.push([bucket, names]);
        return { data: names.map((name) => ({ name })), error: null };
      },
    }),
  },
});
const env = { SUPABASE_URL: 'http://localhost', SUPABASE_SERVICE_ROLE_KEY: 'test-key-not-real' };
const quiet = () => undefined;
const logDir = fs.mkdtempSync(path.join((await import('node:os')).tmpdir(), 'orphan-log-'));
const logAt = (name) => path.join(logDir, name);

const dry = await sweep({ argv: ['--log', logAt('dry.log')], env, createClient: fakeClient, log: quiet });
check('a dry run writes its log file', fs.readFileSync(logAt('dry.log'), 'utf8').includes('Dry run'));
check('the script defaults to a dry run', dry.listed === 2 && dry.removed === 0 && calls.removed.length === 0);
check('the script asks for 24 hours and 200 rows by default', calls.rpc[0][1].older_than === '24 hours' && calls.rpc[0][1].max_rows === 200);
// L-16: a row that appears after the list was read is kept, and so is one whose re-check fails.
lateRow.add(`${uid}/orphan-old.jpg`);
lateRow.add('fail');
const guarded = await sweep({ argv: ['--apply', '--log', logAt('guard.log')], env, createClient: fakeClient, log: quiet });
const guardLog = fs.readFileSync(logAt('guard.log'), 'utf8');
check(
  'a candidate that gained a row or failed its re-check is not removed',
  guarded.removed === 0 && guarded.kept === 2 && calls.removed.length === 0,
  JSON.stringify(guarded),
);
check('the log names what was kept and why', guardLog.includes('KEEP') && guardLog.includes('a row points at it now') && guardLog.includes('the re-check failed'));
lateRow.clear();
const applied = await sweep({ argv: ['--apply', '--log', logAt('apply.log')], env, createClient: fakeClient, log: quiet });
check('the apply log lists each removed file', (fs.readFileSync(logAt('apply.log'), 'utf8').match(/REMOVED /g) ?? []).length === 2);
check(
  'the script removes only the listed names, from photos, with --apply',
  applied.removed === 2 && calls.removed.length === 1 && calls.removed[0][0] === 'photos' && calls.removed[0][1].length === 2,
);
// M-9: --bucket quarantine lists files with no 'quarantine/<name>' row and removes only from that bucket.
await db.exec(`
  set session_replication_role = replica;
  insert into public.photos (owner_id, storage_path, deleted_at) values ('${uid}', 'quarantine/${uid}/q-kept.jpg', now());
  insert into storage.objects (bucket_id, name, created_at) values
    ('quarantine', '${uid}/q-kept.jpg', now() - interval '3 days'),
    ('quarantine', '${uid}/q-orphan.jpg', now() - interval '3 days');
  set session_replication_role = origin;
`);
calls.removed.length = 0;
calls.rpc.length = 0;
const qDry = await sweep({ argv: ['--bucket', 'quarantine', '--log', logAt('q-dry.log')], env, createClient: fakeClient, log: quiet });
check('quarantine sweep: dry run lists only the file without a row', qDry.listed === 1 && qDry.removed === 0 && calls.rpc[0][0] === 'orphan_quarantine_objects', JSON.stringify(qDry));
const qApply = await sweep({ argv: ['--bucket', 'quarantine', '--apply', '--log', logAt('q-apply.log')], env, createClient: fakeClient, log: quiet });
check(
  'quarantine sweep --apply removes only that file, from the quarantine bucket',
  qApply.removed === 1 && calls.removed.length === 1 && calls.removed[0][0] === 'quarantine' && calls.removed[0][1][0] === `${uid}/q-orphan.jpg`,
  JSON.stringify(calls.removed),
);
check('the default bucket is still photos', parseArgs([]).bucket === 'photos');
let missingEnv = '';
try {
  await sweep({ argv: ['--log', logAt('env.log')], env: {}, createClient: fakeClient, log: quiet });
} catch (error) {
  missingEnv = error.message;
}
check('the script needs the environment, not a file', missingEnv.includes('SUPABASE_SERVICE_ROLE_KEY'));
for (const bad of [['--older-than-hours', '0'], ['--limit', '5000'], ['--delete'], ['--log'], ['--bucket', 'avatars']]) {
  let message = '';
  try {
    parseArgs(bad);
  } catch (error) {
    message = error.message;
  }
  check(`the script refuses ${bad.join(' ')}`, message.length > 0, message);
}

if (fails) {
  console.error('FAILS', fails);
  process.exit(1);
}
fs.rmSync(logDir, { recursive: true, force: true });
console.log('ORPHAN PHOTOS OK');
await db.close();
