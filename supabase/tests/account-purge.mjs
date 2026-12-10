// מגן M-10 (database side): the purge queue, the flags and the service-only RPCs.
// Nothing here touches a real Supabase project.
import { setup } from './social-harness.mjs';

const { db, check, query, as, su, user, done } = await setup();

const claims = (sub, role) =>
  db.exec(
    `reset role; select set_config('request.jwt.claim.sub', '${sub ?? ''}', false),
       set_config('request.jwt.claim.role', '', false),
       set_config('request.jwt.claims', '${JSON.stringify({ ...(sub ? { sub } : {}), ...(role ? { role } : {}) })}', false)`,
  );
const clearClaims = () =>
  db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false), set_config('request.jwt.claims', '', false)`);
const asService = async (sql, params) => {
  await claims(null, 'service_role');
  await db.exec('set role service_role');
  const out = await query(sql, params);
  await clearClaims();
  return out;
};
const asJob = async (sql, params) => {
  await clearClaims();
  return query(sql, params);
};

const backdate = async (id) => {
  // the profile guard only lets the deletion columns change inside the account-deletion functions
  await db.exec(`reset role; select set_config('wipe.account_deletion', '1', false)`);
  const out = await query(`update public.profiles set deletion_requested_at = now() - interval '400 days' where id = $1`, [id]);
  await db.exec(`select set_config('wipe.account_deletion', '', false)`);
  if (out.error) throw new Error(out.error);
};

// --- defaults and constraints ---
const cfg = (await su(`select account_purge_enabled as p, account_file_purge_enabled as f, quarantine_retention_days as q from public.product_config`)).rows[0];
check('purge, file purge are off and retention is unset (null = keep) by default', cfg.p === false && cfg.f === false && cfg.q === null, JSON.stringify(cfg));
const purgeAlone = await su(`update public.product_config set account_purge_enabled = true`);
check('account_purge_enabled cannot be on without account_file_purge_enabled (CHECK)', (purgeAlone.error || '').includes('product_config_purge_needs_file_purge'), purgeAlone.error || 'updated');
const badRetention = await su(`update public.product_config set quarantine_retention_days = 0`);
check('retention 0 is refused', (badRetention.error || '').includes('product_config_quarantine_retention_sane'), badRetention.error || 'updated');
const fileAlone = await su(`update public.product_config set account_file_purge_enabled = true`);
check('the file purge flag alone is accepted (it only matters together with the purge)', !fileAlone.error, fileAlone.error || '');
await su(`update public.product_config set account_file_purge_enabled = false`);

// --- flag off: nothing is purged, nothing is queued, nothing is handed out ---
const gone = await user('purge_gone');
const stays = await user('purge_stays');
const recent = await user('purge_recent');
await as(gone, `select public.request_account_deletion()`);
await as(recent, `select public.request_account_deletion()`);
await backdate(gone);
const off = await asJob(`select public.purge_expired_accounts() as n`);
check('flag off: purge_expired_accounts removes nothing', off.rows?.[0]?.n === 0, JSON.stringify(off));
check('flag off: the account is still there and nothing is queued', (await su(`select (select count(*)::int from auth.users where id = $1) as u, (select count(*)::int from private.account_file_purge_queue) as q`, [gone])).rows[0].u === 1);
const claimOff = await asService(`select * from public.account_file_purge_claim(10)`);
check('flag off: claim hands out nothing', (claimOff.rows?.length ?? 0) === 0 && !claimOff.error, JSON.stringify(claimOff));
const enabledOff = await asService(`select public.account_file_purge_enabled() as e`);
check('flag off: account_file_purge_enabled() is false', enabledOff.rows?.[0]?.e === false, JSON.stringify(enabledOff));
await su(`update public.product_config set account_file_purge_enabled = true`);
const half = await asJob(`select public.purge_expired_accounts() as n`);
check('only the file flag on: still no purge (needs both)', half.rows?.[0]?.n === 0, JSON.stringify(half));

// --- both on: the account is deleted and queued in the same statement ---
const both = await su(`update public.product_config set account_purge_enabled = true`);
check('both flags on is accepted', !both.error, both.error || '');
const first = await asJob(`select public.purge_expired_accounts() as n`);
check('purge removes only the account past the grace period', first.rows?.[0]?.n === 1, JSON.stringify(first));
const left = (await su(`select id from auth.users where id in ($1, $2, $3)`, [gone, stays, recent])).rows.map((r) => r.id).sort();
check('the others stay', left.length === 2 && !left.includes(gone), JSON.stringify(left));
const queued = (await su(`select user_id, attempts, done_at from private.account_file_purge_queue`)).rows;
check('exactly the purged id is queued', queued.length === 1 && queued[0].user_id === gone && queued[0].attempts === 0 && queued[0].done_at === null, JSON.stringify(queued));
const again = await asJob(`select public.purge_expired_accounts() as n`);
check('a second run purges and queues nothing new', again.rows?.[0]?.n === 0 && (await su(`select count(*)::int as n from private.account_file_purge_queue`)).rows[0].n === 1);

// --- claim / lease / done / failed ---
const c1 = await asService(`select * from public.account_file_purge_claim(10)`);
check('claim hands out the queued id and counts the attempt', c1.rows?.length === 1 && c1.rows[0].user_id === gone && c1.rows[0].attempts === 1, JSON.stringify(c1));
const c2 = await asService(`select * from public.account_file_purge_claim(10)`);
check('a claimed row is leased: a second run gets nothing', (c2.rows?.length ?? 0) === 0, JSON.stringify(c2));
const failed = await asService(`select public.account_file_purge_failed($1, $2) as ok`, [gone, 'photos_incomplete']);
check('failed releases the lease and keeps the row open', failed.rows?.[0]?.ok === true);
const c3 = await asService(`select * from public.account_file_purge_claim(10)`);
check('after a failure the row is handed out again (attempts 2)', c3.rows?.length === 1 && c3.rows[0].attempts === 2, JSON.stringify(c3));
await su(`update private.account_file_purge_queue set claimed_at = now() - interval '16 minutes'`);
const c4 = await asService(`select * from public.account_file_purge_claim(10)`);
check('a lease older than 15 minutes is reclaimed (crashed run)', c4.rows?.length === 1 && c4.rows[0].attempts === 3, JSON.stringify(c4));
await su(`update private.account_file_purge_queue set attempts = 10, claimed_at = null`);
const c5 = await asService(`select * from public.account_file_purge_claim(10)`);
const st = await asService(`select public.account_file_purge_status() as s`);
check('10 failures: the row is left for a human', (c5.rows?.length ?? 0) === 0 && st.rows?.[0]?.s?.stuck === 1 && st.rows[0].s.pending === 0, JSON.stringify(st));
await su(`update private.account_file_purge_queue set attempts = 1`);
const flagOffAgain = await su(`update public.product_config set account_purge_enabled = false`);
check('the purge flag can be turned off again', !flagOffAgain.error, flagOffAgain.error || '');
const cOffAgain = await asService(`select * from public.account_file_purge_claim(10)`);
check('L-32: account purge off but file purge on: the open row is still handed out', cOffAgain.rows?.length === 1, JSON.stringify(cOffAgain));
await su(`update private.account_file_purge_queue set claimed_at = null, attempts = 0`);
await su(`update public.product_config set account_file_purge_enabled = false`);
const cFileOff = await asService(`select * from public.account_file_purge_claim(10)`);
check('file purge flag off: nothing is handed out even with an open row', (cFileOff.rows?.length ?? 0) === 0);
await su(`update public.product_config set account_file_purge_enabled = true`);
await su(`update public.product_config set account_purge_enabled = true`);
const doneOk = await asService(`select public.account_file_purge_done($1, $2::jsonb) as ok`, [gone, JSON.stringify({ photos: { removed: 2 } })]);
check('done marks the row', doneOk.rows?.[0]?.ok === true);
const doneTwice = await asService(`select public.account_file_purge_done($1, null) as ok`, [gone]);
check('done twice is harmless (false, no error)', doneTwice.rows?.[0]?.ok === false && !doneTwice.error, JSON.stringify(doneTwice));
const c6 = await asService(`select * from public.account_file_purge_claim(10)`);
check('a finished row is never handed out again', (c6.rows?.length ?? 0) === 0);
const counts = (await su(`select counts from private.account_file_purge_queue`)).rows[0].counts;
check('done keeps the counts (no file names)', counts?.photos?.removed === 2, JSON.stringify(counts));

// --- who may call what (I-3) ---
for (const fn of [
  `public.account_file_purge_enabled()`,
  `public.account_file_purge_claim(5)`,
  `public.account_file_purge_done('${gone}', null)`,
  `public.account_file_purge_failed('${gone}', 'x')`,
  `public.account_file_purge_status()`,
]) {
  const asUser = await as(stays, `select * from ${fn}`);
  check(`authenticated cannot call ${fn.split('(')[0]}`, Boolean(asUser.error), asUser.error || 'ran');
  const asAnon = await as(null, `select * from ${fn}`);
  check(`anon cannot call ${fn.split('(')[0]}`, Boolean(asAnon.error), asAnon.error || 'ran');
}
const direct = await as(stays, `select * from private.account_file_purge_queue`);
check('a user cannot read the queue', Boolean(direct.error) || (direct.rows?.length ?? 0) === 0, JSON.stringify(direct));
const purgeAsUser = await as(stays, `select public.purge_expired_accounts()`);
check('a user cannot call purge_expired_accounts', Boolean(purgeAsUser.error), purgeAsUser.error || 'ran');
// a user JWT must not pass the job guard even inside a service-role-looking session
await claims(stays, 'authenticated');
const mixed = await query(`select public.account_file_purge_status() as s`);
await clearClaims();
check('a JWT with a sub is refused by the job-context guard', (mixed.error || '').length > 0, JSON.stringify(mixed));

// --- a second account purged later is queued too ---
await su(`update private.account_file_purge_queue set queued_at = now() - interval '1 day'`);
await db.exec(`reset role`);
const again2 = await user('purge_again');
await as(again2, `select public.request_account_deletion()`);
await backdate(again2);
await asJob(`select public.purge_expired_accounts()`);
await su(`insert into auth.users (id, email) values ($1, 'back@x.co') on conflict do nothing`, [again2]);
const cnt = (await su(`select count(*)::int as n from private.account_file_purge_queue where done_at is null`)).rows[0].n;
check('a newly purged account is queued open', cnt === 1, String(cnt));

done('ACCOUNT PURGE OK');
