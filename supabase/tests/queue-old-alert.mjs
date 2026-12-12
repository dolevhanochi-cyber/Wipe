// v7.8a I-15: an ops alert for any account file purge queue row open for more than 7 days.
// PGlite, harness users only (no real project, no real user).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { setup } from './social-harness.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const { db, check, as, su, user, done } = await setup();

const alert = async () => (await su(`select kind, detail, seen_count, resolved_at from private.ops_alerts where kind = 'account_file_purge_queue_old' order by id desc limit 1`)).rows[0];
const run = () => su(`select private.check_account_file_purge_alerts() as stuck`);
const a = '00000000-0000-4000-8000-0000000000a1';
const b = '00000000-0000-4000-8000-0000000000b2';
const c = '00000000-0000-4000-8000-0000000000c3';

await su(`insert into private.account_file_purge_queue (user_id, queued_at) values ($1, now() - interval '6 days 23 hours')`, [a]);
await run();
check('a row open for under 7 days raises nothing', !(await alert()));

await su(`insert into private.account_file_purge_queue (user_id, queued_at, done_at) values ($1, now() - interval '30 days', now() - interval '29 days')`, [b]);
await run();
check('a finished old row raises nothing', !(await alert()));

await su(`insert into private.account_file_purge_queue (user_id, queued_at, claimed_at, attempts) values ($1, '2026-01-02 03:04+00', now(), 2)`, [c]);
const first = await run();
const raised = await alert();
check('an open row older than 7 days (waiting or claimed) raises the alert', raised && raised.resolved_at === null && /^1 queue row\(s\) open for more than 7 days; oldest queued 2026-01-02 03:04 UTC$/.test(raised.detail), JSON.stringify(raised));
check('the stuck count it returns is unchanged (L-33)', first.rows[0].stuck === 0, JSON.stringify(first.rows));
await su(`update private.account_file_purge_queue set queued_at = now() - interval '8 days' where user_id = $1`, [a]);
await run();
const twice = await alert();
check('a second check keeps one open alert and counts it', twice.seen_count === 2 && /^2 queue row/.test(twice.detail), JSON.stringify(twice));
check('the stuck alert is separate and stays closed', (await su(`select count(*)::int as n from private.ops_alerts where kind = 'account_file_purge_stuck' and resolved_at is null`)).rows[0].n === 0);

const admin = await user('ops_admin');
await su(`insert into public.admins (user_id) values ($1)`, [admin]);
const seen = await as(admin, `select kind from public.admin_ops_alerts()`);
check('an admin sees it in admin_ops_alerts', !seen.error && seen.rows.some((r) => r.kind === 'account_file_purge_queue_old'), seen.error || JSON.stringify(seen.rows));
const plain = await user('ops_plain');
const call = await as(plain, `select private.check_account_file_purge_alerts()`);
check('a client cannot run the check', Boolean(call.error), call.error);

await su(`update private.account_file_purge_queue set done_at = now() where user_id in ($1, $2)`, [a, c]);
await run();
check('resolved once no open row is older than 7 days', (await alert()).resolved_at !== null);
const queueRows = (await su(`select count(*)::int as n from private.account_file_purge_queue`)).rows[0].n;
check('the check never deletes queue rows', queueRows === 3, String(queueRows));

const jobs = (await su(`select to_regclass('cron.job') is null as none`)).rows[0];
check('nothing is scheduled (no pg_cron objects)', jobs.none === true);

await su(`update private.account_file_purge_queue set done_at = null where user_id = $1`, [c]);
await run();
await db.exec(fs.readFileSync(path.join(here, '..', 'rollback', '20261218140000_queue_open_too_long_alert.down.sql'), 'utf8'));
check('rollback deletes the new kind of alert', (await su(`select count(*)::int as n from private.ops_alerts where kind = 'account_file_purge_queue_old'`)).rows[0].n === 0);
await run();
check('and the old check no longer raises it', !(await alert()));
const bad = await su(`select private.raise_ops_alert('account_file_purge_queue_old', 'x')`);
check('and the old list of kinds is back', Boolean(bad.error), bad.error);
await db.exec(fs.readFileSync(path.join(here, '..', 'migrations', '20261218140000_queue_open_too_long_alert.sql'), 'utf8'));
await run();
check('re-applies cleanly and raises again', (await alert())?.resolved_at === null);

done('QUEUE OLD ALERT OK');
