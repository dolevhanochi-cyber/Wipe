// v7.5.4 I-10: public.admin_ops_alerts() is read-only and answers only for a signed-in admin.
// PGlite, harness users only (no real project, no real user).
import { setup } from './social-harness.mjs';

const { db, check, query, as, su, user, done } = await setup();

const admin = await user('ops_admin');
const plain = await user('ops_plain');
await su(`insert into public.admins (user_id) values ($1)`, [admin]);
await su(`select private.raise_ops_alert('pg_net_missing', 'probe detail')`);
await su(`select private.raise_ops_alert('account_file_purge_stuck', 'probe two')`);
await su(`select private.raise_ops_alert('cron_secrets_missing', 'resolved one')`);
await su(`select private.resolve_ops_alert('cron_secrets_missing')`);

// the server check
const asAdmin = await as(admin, `select * from public.admin_ops_alerts()`);
check('an admin reads the OPEN alerts (resolved ones are not listed)', !asAdmin.error && asAdmin.rows.length === 2 && asAdmin.rows.every((r) => r.kind !== 'cron_secrets_missing'), JSON.stringify(asAdmin).slice(0, 300));
check('the admin gets the same five columns as ops_alerts_open', JSON.stringify(Object.keys(asAdmin.rows?.[0] ?? {})) === JSON.stringify(['kind', 'detail', 'first_seen_at', 'last_seen_at', 'seen_count']), JSON.stringify(Object.keys(asAdmin.rows?.[0] ?? {})));

const asPlain = await as(plain, `select * from public.admin_ops_alerts()`);
check('a signed-in non-admin is refused by the server', Boolean(asPlain.error) && /ops_alerts_admin_only/.test(asPlain.error), asPlain.error || 'ran');
const asAnon = await as(null, `select * from public.admin_ops_alerts()`);
check('anon is refused', Boolean(asAnon.error), asAnon.error || 'ran');

// no claims at all, as authenticated: refused by the function itself (no auth.uid())
await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false), set_config('request.jwt.claims', '', false); set role authenticated`);
const noSub = await query(`select * from public.admin_ops_alerts()`);
check('authenticated with no sub is refused', /ops_alerts_admin_only/.test(noSub.error || ''), noSub.error || 'ran');
await db.exec(`reset role`);

// service_role has no execute (it uses ops_alerts_open)
const priv = (await su(`select has_function_privilege('anon','public.admin_ops_alerts()','execute') as anon,
  has_function_privilege('authenticated','public.admin_ops_alerts()','execute') as auth,
  has_function_privilege('service_role','public.admin_ops_alerts()','execute') as service`)).rows[0];
check('execute: authenticated only', priv.anon === false && priv.auth === true && priv.service === false, JSON.stringify(priv));

// the function is definer + empty search_path + stable (read-only)
const meta = (await su(`select prosecdef, provolatile, coalesce(proconfig = array['search_path=""'], false) as sp from pg_proc where oid = 'public.admin_ops_alerts()'::regprocedure`)).rows[0];
check('definer, stable, empty search_path', meta.prosecdef === true && meta.provolatile === 's' && meta.sp === true, JSON.stringify(meta));

// read-only: no client privilege on the table, and an admin cannot change a row
const tbl = (await su(`select has_table_privilege('authenticated','private.ops_alerts','select') as s, has_table_privilege('authenticated','private.ops_alerts','update') as u, has_table_privilege('authenticated','private.ops_alerts','delete') as d`)).rows[0];
check('clients have no privilege on private.ops_alerts', !tbl.s && !tbl.u && !tbl.d, JSON.stringify(tbl));
const adminWrite = await as(admin, `update private.ops_alerts set resolved_at = now()`);
check('an admin cannot update the table directly', Boolean(adminWrite.error), adminWrite.error || 'ran');
const stillOpen = (await su(`select count(*)::int as n from private.ops_alerts where resolved_at is null`)).rows[0].n;
check('the open alerts are unchanged', stillOpen === 2, String(stillOpen));

// the service-only function is still closed to the admin
const adminOnService = await as(admin, `select * from public.ops_alerts_open()`);
check('ops_alerts_open stays service-only (an admin cannot call it)', Boolean(adminOnService.error), adminOnService.error || 'ran');

// the function body only reads
const body = (await su(`select pg_get_functiondef('public.admin_ops_alerts()'::regprocedure) as d`)).rows[0].d;
check('the body has no insert / update / delete', !/\b(insert|update|delete|truncate)\b/i.test(body.replace(/^.*?as \$function\$/s, '')), 'checked');

// rollback drops only the function
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
await db.exec(fs.readFileSync(path.join(here, '..', 'rollback', '20261216130000_ops_alerts_admin.down.sql'), 'utf8'));
const after = (await su(`select to_regprocedure('public.admin_ops_alerts()') as fn, (select count(*)::int from private.ops_alerts) as n`)).rows[0];
check('rollback drops the function and keeps every alert row', after.fn === null && after.n === 3, JSON.stringify(after));

done('OPS ALERTS ADMIN OK');
