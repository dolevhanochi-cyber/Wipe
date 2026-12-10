// I-9: USAGE on schema private is revoked from anon and authenticated by 20261215150000_private_schema_usage.sql.
// Checks that the RLS policies that call private helpers still work and that a direct call is refused.
import { setup } from './social-harness.mjs';
const { su, as, user, check, done } = await setup();
const aclNow = async () => (await su(`select coalesce(nspacl::text, '') as acl from pg_namespace where nspname = 'private'`)).rows[0].acl;
const hasUsage = (acl) => /(^|[{,\s])(anon|authenticated)=U/.test(acl);
check('I-9 after all migrations: anon and authenticated have no USAGE on schema private', !hasUsage(await aclNow()), await aclNow());

const u = await user('priv_probe');
const other = await user('priv_other');
await as(u, `insert into public.photos (owner_id, storage_path) values ($1, $2)`, [u, `${u}/a.jpg`]);
const snapshot = async () => {
  const out = {};
  for (const [who, id] of [['authenticated', u], ['anon', null]]) {
    for (const table of ['photos', 'profiles', 'photo_private']) {
      const r = await as(id, `select count(*)::int as n from public.${table}`);
      out[`${who} ${table}`] = r.error ? `error: ${r.error}` : r.rows[0].n;
    }
  }
  return out;
};
// Simulate the state before the migration: grant it back, read, then revoke again.
await su(`grant usage on schema private to anon, authenticated`);
const before = await snapshot();
const directBefore = await as(u, `select private.is_blocked_pair($1, $2)`, [u, other]);
await su(`revoke usage on schema private from anon, authenticated`);
const after = await snapshot();
const directAfter = await as(u, `select private.is_blocked_pair($1, $2)`, [u, other]);
check('I-9 RLS reads of photos, profiles and photo_private are the same before and after the revoke', JSON.stringify(before) === JSON.stringify(after), JSON.stringify({ before, after }));
check('I-9 the reads succeed (no permission error) after the revoke', Object.values(after).filter((v) => String(v).startsWith('error')).length === 1 && String(after['anon photo_private']).startsWith('error'), JSON.stringify(after));
check('I-9 a direct call of a private helper by authenticated worked before', !directBefore.error, directBefore.error || 'ok');
check('I-9 a direct call of a private helper by authenticated is refused after', (directAfter.error || '').includes('permission denied for schema private'), directAfter.error || 'ran');
done('PRIVATE SCHEMA OK');
