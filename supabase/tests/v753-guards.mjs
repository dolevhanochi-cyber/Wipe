// v7.5.3 database side: L-32, L-30, L-33, I-8, I-9, L-34. Nothing here touches a real Supabase project.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { setup } from './social-harness.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

const { db, check, query, as, su, user, done } = await setup();
const claims = (sub, role) =>
  db.exec(`reset role; select set_config('request.jwt.claim.sub', '${sub ?? ''}', false), set_config('request.jwt.claim.role', '', false),
    set_config('request.jwt.claims', '${JSON.stringify({ ...(sub ? { sub } : {}), ...(role ? { role } : {}) })}', false)`);
const clear = () =>
  db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false), set_config('request.jwt.claims', '', false)`);
const asJob = async (sql, params) => {
  await clear();
  return query(sql, params);
};
const asService = async (sql, params) => {
  await claims(null, 'service_role');
  await db.exec('set role service_role');
  const out = await query(sql, params);
  await clear();
  return out;
};

// ---------- L-32 ----------
const flags = async () => (await su(`select account_purge_enabled as p, account_file_purge_enabled as f from public.product_config`)).rows[0];
check('both flags are off by default', JSON.stringify(await flags()) === JSON.stringify({ p: false, f: false }));
const ids = [];
for (let i = 0; i < 3; i += 1) {
  const id = (await su(`select gen_random_uuid() as id`)).rows[0].id;
  ids.push(id);
  await su(`insert into private.account_file_purge_queue (user_id) values ($1)`, [id]);
}
const claimNone = await asService(`select * from public.account_file_purge_claim(10)`);
check('L-32 file flag off: claim hands out nothing', (claimNone.rows?.length ?? 0) === 0 && !claimNone.error, JSON.stringify(claimNone));
await su(`update public.product_config set account_file_purge_enabled = true`);
const claimFile = await asService(`select * from public.account_file_purge_claim(10)`);
check('L-32 file flag on, account purge off: claim hands out the queued rows', claimFile.rows?.length === 3, JSON.stringify(claimFile));
const gate = await asService(`select public.account_file_purge_enabled() as e`);
check('L-32 the gate follows only the file flag', gate.rows?.[0]?.e === true, JSON.stringify(gate));
await su(`update private.account_file_purge_queue set claimed_at = null, attempts = 0`);
await su(`update public.product_config set account_file_purge_enabled = false`);

// ---------- L-30 / L-33 ----------
const openAlerts = async () => (await asService(`select kind, detail, seen_count from public.ops_alerts_open()`)).rows;
// pg_net is not installed in PGlite: a wanted call raises the alert, repeatedly = one open row with a count.
await su(`update public.product_config set account_file_purge_enabled = true`);
await asJob(`select private.run_account_file_purge_call()`);
await asJob(`select private.run_account_file_purge_call()`);
let alerts = await openAlerts();
check('L-30 pg_net missing: one open pg_net_missing alert, seen twice', alerts.length === 1 && alerts[0].kind === 'pg_net_missing' && alerts[0].seen_count === 2, JSON.stringify(alerts));
check('L-30 the migration does not install pg_net', (await su(`select count(*)::int as n from pg_extension where extname = 'pg_net'`)).rows[0].n === 0);
// flags off: the scheduled call does nothing and raises no pg_net alert when there is nothing to do? It still
// checks stuck accounts; with no stuck account nothing new appears.
await su(`update public.product_config set account_file_purge_enabled = false`);

// L-33: a stuck account (10 attempts, not done)
await su(`update private.account_file_purge_queue set attempts = 10 where user_id = $1`, [ids[0]]);
await asJob(`select private.run_account_file_purge_call()`);
alerts = await openAlerts();
check('L-33 stuck account: alert raised', alerts.some((a) => a.kind === 'account_file_purge_stuck' && a.detail.startsWith('1 ')), JSON.stringify(alerts));
await su(`update private.account_file_purge_queue set done_at = now() where user_id = $1`, [ids[0]]);
await asJob(`select private.run_account_file_purge_call()`);
alerts = await openAlerts();
check('L-33 no stuck account any more: alert resolved', !alerts.some((a) => a.kind === 'account_file_purge_stuck'), JSON.stringify(alerts));
for (const who of [null]) {
  const out = await as(who, `select * from public.ops_alerts_open()`);
  check('anon cannot read the alerts', Boolean(out.error), out.error || 'ran');
}
const userAlerts = await as(await user('alert_probe'), `select * from private.ops_alerts`);
check('a user cannot read private.ops_alerts', Boolean(userAlerts.error) || (userAlerts.rows?.length ?? 0) === 0, JSON.stringify(userAlerts).slice(0, 200));

// ---------- I-8 ----------
const ret = (await su(`select account_file_purge_queue_retention_days as d from public.product_config`)).rows[0];
check('I-8 (v7.5.4) the retention is 30 days by default', ret.d === 30, JSON.stringify(ret));
const dflt = (await su(`select column_default as d from information_schema.columns where table_schema='public' and table_name='product_config' and column_name='account_file_purge_queue_retention_days'`)).rows[0];
check('I-8 (v7.5.4) the column default is 30', String(dflt?.d) === '30', JSON.stringify(dflt));
const zero = await su(`update public.product_config set account_file_purge_queue_retention_days = 0`);
check('I-8 retention 0 is refused', (zero.error || '').includes('product_config_queue_retention_sane'), zero.error || 'updated');
// ids[0] is done; make it old. ids[1] open and old.
await su(`update private.account_file_purge_queue set done_at = now() - interval '100 days' where user_id = $1`, [ids[0]]);
await su(`update private.account_file_purge_queue set queued_at = now() - interval '100 days' where user_id = $1`, [ids[1]]);
await su(`update public.product_config set account_file_purge_queue_retention_days = null`);
const none = await asService(`select public.account_file_purge_queue_cleanup() as n`);
check('I-8 retention NULL: cleanup deletes nothing', none.rows?.[0]?.n === 0, JSON.stringify(none));
await su(`update public.product_config set account_file_purge_queue_retention_days = 30`);
const some = await asService(`select public.account_file_purge_queue_cleanup() as n`);
const left = (await su(`select user_id, done_at from private.account_file_purge_queue`)).rows;
check('I-8 retention 30: only the old DONE row is deleted, the old open row stays', some.rows?.[0]?.n === 1 && left.length === 2 && !left.some((r) => r.user_id === ids[0]), JSON.stringify({ some, left }));
// I-8 rollback: back to NULL (keep forever), then forward again.
{
  const here8 = path.dirname(new URL(import.meta.url).pathname);
  const up8 = fs.readFileSync(path.join(here8, '..', 'migrations', '20261216120000_queue_retention_default.sql'), 'utf8');
  const down8 = fs.readFileSync(path.join(here8, '..', 'rollback', '20261216120000_queue_retention_default.down.sql'), 'utf8');
  await su(`update public.product_config set account_file_purge_queue_retention_days = 30`);
  await db.exec(down8);
  const r1 = (await su(`select account_file_purge_queue_retention_days as d from public.product_config`)).rows[0];
  const d1 = (await su(`select column_default as d from information_schema.columns where table_schema='public' and table_name='product_config' and column_name='account_file_purge_queue_retention_days'`)).rows[0];
  check('I-8 rollback: the value and the default are NULL again (keeps more, deletes nothing)', r1.d === null && d1.d === null, JSON.stringify({ r1, d1 }));
  await su(`update public.product_config set account_file_purge_queue_retention_days = 45`);
  await db.exec(down8);
  const r2 = (await su(`select account_file_purge_queue_retention_days as d from public.product_config`)).rows[0];
  check('I-8 rollback leaves a custom value alone', r2.d === 45, JSON.stringify(r2));
  await db.exec(up8);
  await su(`update public.product_config set account_file_purge_queue_retention_days = 30`);
}
const asUser = await as(await user('cleanup_probe'), `select public.account_file_purge_queue_cleanup()`);
check('I-8 a user cannot call the cleanup', Boolean(asUser.error), asUser.error || 'ran');
await su(`update public.product_config set account_file_purge_queue_retention_days = null`);

// ---------- L-34 ----------
const down = fs.readFileSync(path.join(here, '..', 'rollback', '20261214110000_account_file_purge.down.sql'), 'utf8');
const tryDown = async () => {
  try {
    await db.exec(down);
    return 'ok';
  } catch (error) {
    try { await db.exec('rollback'); } catch {}
    return error.message;
  }
};
await su(`update public.product_config set account_file_purge_enabled = true`);
await su(`delete from private.account_file_purge_queue`);
const refused = await tryDown();
check('L-34 rollback refuses while the file purge flag is on', refused.includes('file_purge_flag_on'), refused);
check('L-34 the queue table is still there after the refusal', (await su(`select to_regclass('private.account_file_purge_queue') as t`)).rows[0].t !== null);
// L-35: the L-24 force does NOT bypass the flag check (set in the same transaction, as documented)
const tryDownForced = async () => {
  try {
    await db.exec(`begin; set local wipe.rollback_force = 'on'; ${down}`);
    return 'ok';
  } catch (error) {
    try { await db.exec('rollback'); } catch {}
    return error.message;
  }
};
const forcedFlagOn = await tryDownForced();
check('L-35 the L-24 force does not bypass the flag check', forcedFlagOn.includes('file_purge_flag_on'), forcedFlagOn);
await su(`update public.product_config set account_purge_enabled = false, account_file_purge_enabled = true`);
const forcedFileFlag = await tryDownForced();
check('L-35 force does not bypass with only the file flag on either', forcedFileFlag.includes('file_purge_flag_on'), forcedFileFlag);
check('L-35 the purge function still has the queue-aware version after refusals', (await su(`select prosrc like '%account_file_purge_queue%' as q from pg_proc where proname = 'purge_expired_accounts'`)).rows[0].q === true);
await su(`update public.product_config set account_file_purge_enabled = false`);
await su(`delete from private.account_file_purge_queue`);
const ok = await tryDown();
check('L-34 rollback runs when the flags are off and the queue is empty', ok === 'ok', ok);

done('V753 GUARDS OK');
