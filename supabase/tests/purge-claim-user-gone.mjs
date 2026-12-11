// v7.7 בודק r24 (1): account_file_purge_claim() hands out only accounts that no longer exist in auth.users.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { setup } from './social-harness.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const { db, check, query, su, user, done } = await setup();
const asService = async (sql) => {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false), set_config('request.jwt.claims', '{"role":"service_role"}', false); set role service_role`);
  const out = await query(sql);
  await db.exec(`reset role; select set_config('request.jwt.claims', '', false)`);
  return out;
};

const alive = await user('still_here');
const gone = (await su(`select gen_random_uuid() as id`)).rows[0].id;
await su(`insert into private.account_file_purge_queue (user_id) values ($1), ($2)`, [alive, gone]);
await su(`update public.product_config set account_file_purge_enabled = true`);

const claim = await asService(`select * from public.account_file_purge_claim(10)`);
const ids = (claim.rows ?? []).map((r) => r.user_id);
check('the deleted account is handed out', ids.includes(gone), JSON.stringify(claim));
check('an account that still exists is never handed out', !ids.includes(alive), JSON.stringify(ids));
const row = (await su(`select claimed_at, attempts from private.account_file_purge_queue where user_id = $1`, [alive])).rows[0];
check('its row stays queued, unclaimed and with no attempt counted', row.claimed_at === null && row.attempts === 0, JSON.stringify(row));

// once that user is really deleted, the row becomes claimable
await su(`delete from auth.users where id = $1`, [alive]);
const later = await asService(`select * from public.account_file_purge_claim(10)`);
check('after the user is deleted the row is handed out', (later.rows ?? []).some((r) => r.user_id === alive), JSON.stringify(later));

// rollback restores the old body (no auth.users check); re-apply
await db.exec(fs.readFileSync(path.join(here, '..', 'rollback', '20261217110000_purge_claim_user_gone.down.sql'), 'utf8'));
const oldBody = (await su(`select pg_get_functiondef('public.account_file_purge_claim(integer)'::regprocedure) as d`)).rows[0].d;
check('rollback removes the auth.users check', !oldBody.includes('auth.users'));
await db.exec(fs.readFileSync(path.join(here, '..', 'migrations', '20261217110000_purge_claim_user_gone.sql'), 'utf8'));
const meta = (await su(`select prosecdef, coalesce(proconfig = array['search_path=""'], false) as sp,
  has_function_privilege('authenticated', oid, 'execute') as auth, has_function_privilege('service_role', oid, 'execute') as svc
  from pg_proc where oid = 'public.account_file_purge_claim(integer)'::regprocedure`)).rows[0];
check('re-applied: definer, empty search_path, service only', meta.prosecdef && meta.sp && !meta.auth && meta.svc, JSON.stringify(meta));
await su(`update public.product_config set account_file_purge_enabled = false`);
check('flag back off', (await su(`select account_file_purge_enabled as f from public.product_config`)).rows[0].f === false);

done('PURGE CLAIM USER GONE OK');
