// v7.7 A4 (spec 11.23, audit row 27): the accepted terms version is recorded by the server only.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { setup } from './social-harness.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const { db, check, as, su, done } = await setup();

async function signUp(name, meta) {
  const made = await su(
    `insert into auth.users (email, raw_user_meta_data, email_confirmed_at) values ($1, $2::jsonb, now()) returning id`,
    [`${name}@x.co`, JSON.stringify({ username: name, age_confirmed_16: 'true', ...meta })],
  );
  if (made.error) throw new Error(made.error);
  return made.rows[0].id;
}
const row = async (id) => (await su(`select terms_version, terms_accepted_at from public.profiles where id = $1`, [id])).rows[0];

const ada = await signUp('ada', { terms_version: '2026-12-05-draft' });
const r1 = await row(ada);
check('the version ticked at sign-up is recorded with a time', r1.terms_version === '2026-12-05-draft' && r1.terms_accepted_at !== null, JSON.stringify(r1));
const bea = await signUp('bea', {});
check('no box ticked: nothing recorded', (await row(bea)).terms_version === null);
const cat = await signUp('cat', { terms_version: "x'; drop table public.profiles; --" });
check('a malformed version is not recorded', (await row(cat)).terms_version === null);

const forged = await signUp('dan', { terms_version: '2099-01-01' });
check('L-36: a well-formed version that is not on the allow-list is not recorded', (await row(forged)).terms_version === null);
const listed = await su(`select version from private.terms_versions where retired_at is null`);
check('L-36: the allow-list holds the shipped draft', listed.rows.map((r) => r.version).join() === '2026-12-05-draft', JSON.stringify(listed.rows));
const peek = await as(bea, `select count(*) from private.terms_versions`);
check('L-36: a signed-in user cannot read or touch the allow-list', Boolean(peek.error), peek.error);
const sneak = await as(bea, `insert into private.terms_versions (version) values ('2099-01-01')`);
check('L-36: nor add to it', Boolean(sneak.error), sneak.error);

const direct = await as(bea, `update public.profiles set terms_version = '2030-01-01' where id = $1`, [bea]);
check('the client cannot write the version directly', /profile_field_locked/.test(direct.error ?? '') && (await row(bea)).terms_version === null, direct.error);
const stamp = await as(ada, `update public.profiles set terms_accepted_at = now() - interval '1 year' where id = $1`, [ada]);
check('nor move the time', Boolean(stamp.error), stamp.error);
const other = await as(ada, `update public.profiles set avatar_url = null where id = $1`, [ada]);
check('other profile updates still work', !other.error, other.error);

const unlisted = await as(bea, `select public.accept_terms('2026-12-20')`);
check('L-36: accept_terms refuses a version that is not published', /terms_version_invalid/.test(unlisted.error ?? '') && (await row(bea)).terms_version === null, unlisted.error);
await su(`insert into private.terms_versions (version) values ('2026-12-20')`);
const rpc = await as(bea, `select public.accept_terms('2026-12-20')`);
check('accept_terms records a later consent for the caller', !rpc.error && (await row(bea)).terms_version === '2026-12-20', rpc.error);
const bad = await as(bea, `select public.accept_terms('latest')`);
check('accept_terms refuses a malformed version', /terms_version_invalid/.test(bad.error ?? ''), bad.error);
await su(`update private.terms_versions set retired_at = now() where version = '2026-12-05-draft'`);
const eve = await signUp('eve', { terms_version: '2026-12-05-draft' });
check('L-36: a retired version is no longer recorded at sign-up', (await row(eve)).terms_version === null);
const anon = await as(null, `select public.accept_terms('2026-12-20')`);
check('anon cannot call it', Boolean(anon.error), anon.error);
const after = await as(bea, `update public.profiles set terms_version = '2031-01-01' where id = $1`, [bea]);
check('the RPC switch does not leak to the next statement', Boolean(after.error), after.error);

await db.exec(fs.readFileSync(path.join(here, '..', 'rollback', '20261217140000_terms_consent.down.sql'), 'utf8'));
const cols = await su(`select column_name from information_schema.columns where table_schema='public' and table_name='profiles' and column_name like 'terms_%'`);
check('rollback drops both columns', cols.rows.length === 0, JSON.stringify(cols.rows));
check('rollback drops the allow-list', (await su(`select to_regclass('private.terms_versions') is null as gone`)).rows[0].gone);
await db.exec(fs.readFileSync(path.join(here, '..', 'migrations', '20261217140000_terms_consent.sql'), 'utf8'));
check('re-applies cleanly', (await su(`select to_regprocedure('public.accept_terms(text)') is not null as ok`)).rows[0].ok);
check('re-apply seeds the allow-list again', (await su(`select count(*)::int as n from private.terms_versions`)).rows[0].n === 1);

done('TERMS CONSENT OK');
