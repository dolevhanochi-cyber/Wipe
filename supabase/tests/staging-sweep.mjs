// v7.5.3 M-11: the report-only upload-staging sweep (database side).
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { setup } from './social-harness.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const { parseArgs, report } = await import(path.resolve(here, '..', '..', 'scripts', 'report-staging-sweep.mjs'));

const { db, check, query, as, su, user, done } = await setup();
const claims = (sub, role) =>
  db.exec(`reset role; select set_config('request.jwt.claim.sub', '${sub ?? ''}', false), set_config('request.jwt.claim.role', '', false),
    set_config('request.jwt.claims', '${JSON.stringify({ ...(sub ? { sub } : {}), ...(role ? { role } : {}) })}', false)`);
const asService = async (sql, params) => {
  await claims(null, 'service_role');
  await db.exec('set role service_role');
  const out = await query(sql, params);
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false), set_config('request.jwt.claims', '', false)`);
  return out;
};

const u = await user('stage_owner');
await su(`insert into storage.buckets (id, name, public) values ('upload-staging', 'upload-staging', false) on conflict (id) do nothing`);
await su(`insert into storage.objects (bucket_id, name, created_at) values
  ('upload-staging', $1, now() - interval '3 days'),
  ('upload-staging', $2, now() - interval '2 hours'),
  ('photos', $3, now() - interval '3 days')`, [`${u}/old.jpg`, `${u}/fresh.jpg`, `${u}/photo.jpg`]);

const old = await asService(`select name from public.old_upload_staging_objects()`);
check('lists staged files older than 24 hours only', old.rows?.length === 1 && old.rows[0].name === `${u}/old.jpg`, JSON.stringify(old));
const h1 = await asService(`select name from public.old_upload_staging_objects(interval '1 hour')`);
check('a 1 hour threshold lists both staged files, never a photos file', h1.rows?.length === 2 && h1.rows.every((r) => !r.name.endsWith('photo.jpg')), JSON.stringify(h1));
const small = await asService(`select * from public.old_upload_staging_objects(interval '10 minutes')`);
check('a threshold under 1 hour is refused', (small.error || '').includes('staging_threshold_too_small'), small.error || 'ran');
for (const who of [u, null]) {
  const out = await as(who, `select * from public.old_upload_staging_objects()`);
  check(`${who ? 'authenticated' : 'anon'} cannot call it`, Boolean(out.error), out.error || 'ran');
}
const n = (await su(`select count(*)::int as n from storage.objects`)).rows[0].n;
check('nothing was removed (3 objects still there)', n === 3, String(n));

// script side
const throws = (fn) => {
  try {
    fn();
    return '';
  } catch (error) {
    return error.message;
  }
};
check('--apply is refused', throws(() => parseArgs(['--apply'])).includes('report-only'));
check('unknown argument is refused', throws(() => parseArgs(['--delete'])).includes('Unknown argument'));
check('threshold under 1 hour is refused', throws(() => parseArgs(['--older-than-hours', '0.5'])).includes('at least 1'));
const calls = [];
const fake = {
  rpc: async (name, args) => {
    calls.push([name, args]);
    return { data: [{ name: 'u/old.jpg' }], error: null };
  },
  storage: { from: () => ({ remove: async () => { throw new Error('must not remove'); } }) },
};
const lines = [];
const out = await report({ argv: [], env: { SUPABASE_URL: 'http://x', SUPABASE_SERVICE_ROLE_KEY: 'k' }, createClient: () => fake, log: (l) => lines.push(l) });
check('the script lists through the RPC and removes nothing', out.listed === 1 && calls[0][0] === 'old_upload_staging_objects' && lines.join('\n').includes('Nothing is removed'), JSON.stringify(out));

done('STAGING SWEEP OK');
