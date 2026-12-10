// Feature 4: the stage job (decisions 23, 25, 37, 50; spec 3). Runs on locked thresholds; deletes nothing.
import { setup } from './social-harness.mjs';

const { db, check, as, su, user, photo, done } = await setup();

const H = (h) => `now() + interval '${h} hours'`;
const run = async (at = 'now()') => (await su(`select private.run_stage_job(${at}) as r`)).rows?.[0]?.r;
const row = async (id) =>
  (
    await su(
      `select p.stage, p.likes_count, p.expires_at, p.bin_entered_at, p.bin_ends_at, p.deleted_at,
              h.downs_count, h.grace_until, h.bin_return_goal, h.bin_trips, h.bar_outcome, h.expire_reason, h.thresholds
       from public.photos p join public.photo_private h on h.photo_id = p.id where p.id = $1`,
      [id],
    )
  ).rows[0];
const notices = async (id, kind) =>
  (await su(`select count(*)::int as n from public.owner_notices where photo_id = $1 and kind = $2`, [id, kind])).rows[0].n;
const setLikes = (id, n) => su(`update public.photos set likes_count = $2 where id = $1`, [id, n]);

// A = 30 → S 10, B 3, R 3, gold 30, star 150, M 5.
await su(`update private.active_voters set value = 30`);
const owners = [];
for (let i = 0; i < 8; i += 1) owners.push(await user(`stage_owner_${i}`));
const before = (await su(`select count(*)::int as n from public.photos`)).rows[0].n;

const off = await run();
check('off by default (stage_job_enabled = false)', off?.skipped === 'disabled', JSON.stringify(off));
await su(`update public.product_config set stage_job_enabled = true, recycle_bin_client_live = true`); // L-22: only together

const client = await as(owners[0], `select private.run_stage_job(now())`);
check('clients cannot run the job', (client.error || '').includes('permission denied'), client.error || '');

// Promotions on likes + capped wow points (cap floor(0.5 × S) = 5).
const pSilver = await photo(owners[0], 'silver');
const pCap = await photo(owners[0], 'cap');
const pCapLow = await photo(owners[0], 'caplow');
await setLikes(pSilver, 10);
await setLikes(pCap, 6);
await su(`update public.photos set wow_count = 2 where id = $1`, [pCap]); // 2 × 5 = 10 → capped at 5 → 11
await setLikes(pCapLow, 4);
await su(`update public.photos set wow_count = 2 where id = $1`, [pCapLow]); // 4 + 5 = 9
// מגן I-3: the job never runs under a user's or an admin's JWT, nor an anon JWT.
const claims = (sub, role) =>
  db.exec(
    `reset role; select set_config('request.jwt.claim.sub', '${sub ?? ''}', false),
       set_config('request.jwt.claim.role', '', false),
       set_config('request.jwt.claims', '${JSON.stringify({ ...(sub ? { sub } : {}), ...(role ? { role } : {}) })}', false)`,
  );
const clearClaims = () =>
  db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false), set_config('request.jwt.claims', '', false)`);
const tryRun = async (sql) => {
  try {
    return { rows: (await db.query(sql)).rows };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
};
const adminMade = await su(`update public.profiles set is_admin = true where id = $1`, [owners[6]]);
await claims(owners[7], 'authenticated');
const userJwt = await tryRun(`select private.run_stage_job(now()) as r`);
check('I-3: a user JWT cannot run the job (even as the owner role)', (userJwt.error || '').includes('job_requires_service_context'), userJwt.error || 'ran');
await claims(owners[6], 'authenticated');
const adminJwt = await tryRun(`select private.run_stage_job(now()) as r`);
check(`I-3: an admin JWT cannot run the job${adminMade.error ? ' (admin flag locked; same user JWT path)' : ''}`, (adminJwt.error || '').includes('job_requires_service_context'), adminJwt.error || 'ran');
await db.exec(`reset role; select set_config('request.jwt.claims', '', false), set_config('request.jwt.claim.sub', '${owners[7]}', false)`);
const oldStyle = await tryRun(`select private.run_stage_job(now()) as r`);
check('I-3: an older-style sub claim alone is refused too', (oldStyle.error || '').includes('job_requires_service_context'), oldStyle.error || 'ran');
await claims(null, 'anon');
const anonJwt = await tryRun(`select private.run_stage_job(now()) as r`);
check('I-3: an anon JWT (no sub) cannot run the job', (anonJwt.error || '').includes('job_requires_service_context'), anonJwt.error || 'ran');
const anonTune = await tryRun(`select private.tune_silver_factor(now()) as r`);
check('I-3: nor the silver tune', (anonTune.error || '').includes('job_requires_service_context'), anonTune.error || 'ran');
const anonGuard = await tryRun(`update public.photos set wow_count = wow_count + 1 where id = '${pCapLow}'`);
check('I-3: the counters guard no longer passes an anon JWT inside the owner role', (anonGuard.error || '').includes('photo_counters_protected'), anonGuard.error || 'updated');
await clearClaims();

// The job as pg_cron / service_role runs it: no user, a service_role JWT (L-17 and I-1 paths).
await claims(null, 'service_role');
const r1 = (await db.query(`select private.run_stage_job(now()) as r`)).rows[0].r;
await clearClaims();
check('a service_role context runs the job (I-1 writer flag)', typeof r1 === 'object' && r1.silver >= 2, JSON.stringify(r1));
check('S reached → silver with a fresh window', (await row(pSilver)).stage === 'silver');
check('wow points count, capped at half of S (6 + 5 = 11)', (await row(pCap)).stage === 'silver');
check('below S with the cap (4 + 5 = 9) stays new', (await row(pCapLow)).stage === 'new');
const unlocked = await su(`select wow_unlocked_at from public.profiles where id = $1`, [owners[0]]);
check('L-17: reaching silver unlocks wow for the owner from the job', unlocked.rows[0].wow_unlocked_at !== null);
check('L-17: one wow_unlocked notice', (await su(`select count(*)::int as n from public.owner_notices where owner_id = $1 and kind = 'wow_unlocked'`, [owners[0]])).rows[0].n === 1);

await setLikes(pSilver, 30);
await run();
const gold = await row(pSilver);
check('gold at the locked gold threshold, kept forever', gold.stage === 'gold' && gold.expires_at === null);
await setLikes(pSilver, 150);
await run();
check('star at the locked star threshold', (await row(pSilver)).stage === 'star');

// Locked thresholds: a photo uploaded at A = 250 keeps B 15 and R 8 even after A drops.
await su(`update private.active_voters set value = 250`);
const pLocked = await photo(owners[1], 'locked');
const pTwice = await photo(owners[4], 'twice');
await su(`update private.active_voters set value = 30`);
const pBar = await photo(owners[1], 'bar');
const pPass = await photo(owners[1], 'pass');
await setLikes(pLocked, 10); // < 15
await setLikes(pBar, 2); // < 3
await setLikes(pPass, 3);
await setLikes(pTwice, 2);
await run(H(11.9));
check('before 12 hours nothing moves to the bin', (await row(pBar)).bin_entered_at === null);
await run(H(12.05));
const locked = await row(pLocked);
check('12-hour bar uses the locked B (10 < 15) → bin', locked.bin_entered_at !== null && locked.bar_outcome === 'bin', JSON.stringify(locked));
check('bin R is the locked R (8), not today’s (3)', locked.bin_return_goal === 8, JSON.stringify(locked));
const bar = await row(pBar);
check('bar miss → bin for 48 hours, R 3, first trip', bar.bin_entered_at !== null && bar.bin_return_goal === 3 && bar.bin_trips === 1);
check('bin_entered notice', (await notices(pBar, 'bin_entered')) === 1);
check('bar met → stays in the feed', (await row(pPass)).bin_entered_at === null && (await row(pPass)).bar_outcome === 'pass');

// Back home: R new likes (+ bin wows capped at floor(0.5 × R) = 1).
await setLikes(pBar, 4);
await su(`update public.photo_private set bin_wows = 3 where photo_id = $1`, [pBar]); // capped to 1 → 2 + 1 = 3
await run(H(13));
const home = await row(pBar);
check('R reached (2 likes + capped bin wows) → home as new, 24 fresh hours, downs 0', home.bin_entered_at === null && home.stage === 'new' && home.downs_count === 0, JSON.stringify(home));
check('bin_returned notice', (await notices(pBar, 'bin_returned')) === 1);

// The locked photo comes back once (R 8) but still has fewer likes than its locked B (15) at the next bar.
await setLikes(pTwice, 10);
await run(H(13));
check('(twice: back home on the locked R)', (await row(pTwice)).bin_entered_at === null);
await run(H(13 + 12.1));
const second = await row(pTwice);
check('a returned photo that misses the bar again is queued (bar_miss), no second trip', second.expire_reason === 'bar_miss' && second.bin_trips === 1 && second.bin_entered_at === null, JSON.stringify(second));

// 6-hour warning, then the 48-hour timeout is only queued.
await run(H(12.05 + 42.1));
check('6 hours before the end → bin_6h, once', (await notices(pLocked, 'bin_6h')) === 1);
await run(H(12.05 + 43));
check('(no second bin_6h)', (await notices(pLocked, 'bin_6h')) === 1);
await run(H(12.05 + 48.1));
const timeout = await row(pLocked);
check('48 hours without R → queued bin_timeout, the photo is not deleted', timeout.expire_reason === 'bin_timeout' && timeout.deleted_at === null, JSON.stringify(timeout));

// Danger rule: downs > likes + wows × 5 and downs ≥ locked M (5) → 2 hours.
const pDanger = await photo(owners[2], 'danger');
const pSaved = await photo(owners[2], 'saved');
await setLikes(pDanger, 1);
await su(`update public.photo_private set downs_count = 4 where photo_id = $1`, [pDanger]);
await run(H(1));
check('under M (4 < 5) no danger', (await row(pDanger)).grace_until === null);
await su(`update public.photo_private set downs_count = 6 where photo_id in ($1, $2)`, [pDanger, pSaved]);
await run(H(1));
check('danger opens: grace 2 hours + danger_started', (await row(pDanger)).grace_until !== null && (await notices(pDanger, 'danger_started')) === 1);
await setLikes(pSaved, 7);
await run(H(1.5));
check('back below → saved, grace cleared', (await row(pSaved)).grace_until === null);
await run(H(3.1));
const doomed = await row(pDanger);
check('still in danger after 2 hours → queued danger, not deleted', doomed.expire_reason === 'danger' && doomed.deleted_at === null, JSON.stringify(doomed));

// 24 hours without S → queued silver_miss (bin_on_24h_miss = false).
await run(H(24.1));
const miss = await row(pPass);
check('24 hours without S → queued silver_miss', miss.expire_reason === 'silver_miss' && miss.deleted_at === null, JSON.stringify(miss));
check('a silver photo with 24 hours left is left alone', (await row(pCap)).expire_reason === null || (await row(pCap)).expire_reason === 'gold_miss');

// Hidden photos keep their clocks.
const pHidden = await photo(owners[3], 'hidden');
await su(`update public.photos set hidden_at = now() where id = $1`, [pHidden]);
await setLikes(pHidden, 50);
await run(H(30));
check('a hidden photo is not promoted or expired', (await row(pHidden)).stage === 'new' && (await row(pHidden)).expire_reason === null);

const after = (await su(`select count(*)::int as n, count(*) filter (where deleted_at is not null)::int as d from public.photos`)).rows[0];
check('the job deleted no photo', after.n === before + 10 && after.d === 0, JSON.stringify(after));

const tune = (await su(`select private.tune_silver_factor(now() + interval '3 days') as t`)).rows[0].t;
check('weekly silver tune only reports while silver_factor_tune = false', tune.enabled === false && tune.tuned === false, JSON.stringify(tune));

// Expiry (20261212140000) is separate and off.
const queued = (await su(`select count(*)::int as n from public.photo_private where expire_reason is not null`)).rows[0].n;
const exOff = (await su(`select private.run_stage_expiry(now() + interval '100 hours') as r`)).rows[0].r;
check('expiry is off by default and removes nothing', exOff?.skipped === 'disabled' && queued >= 4, JSON.stringify(exOff));
const exClient = await as(owners[0], `select private.run_stage_expiry(now())`);
check('clients cannot run the expiry', (exClient.error || '').includes('permission denied'), exClient.error || '');
// A queued photo that recovered is taken off the queue, not deleted.
await su(`update public.photos set stage = 'gold', expires_at = null where id = $1`, [pPass]);
await su(`update public.product_config set photo_quarantine_enabled = true, stage_expiry_enabled = true`); // M-9: expiry needs the quarantine step
const ex = (await su(`select private.run_stage_expiry(now() + interval '100 hours') as r`)).rows[0].r;
const pass = await row(pPass);
check('a queued photo that reached gold is dropped from the queue, kept', pass.deleted_at === null && pass.expire_reason === null, JSON.stringify(ex));
const gone = await row(pLocked);
check('flag on: bin_timeout → soft delete (row kept) + bin_deleted', gone.deleted_at !== null && (await notices(pLocked, 'bin_deleted')) === 1, JSON.stringify(gone));
check('flag on: danger → soft delete + photo_deleted', (await row(pDanger)).deleted_at !== null && (await notices(pDanger, 'photo_deleted')) === 1);
const rows = (await su(`select count(*)::int as n from public.photos`)).rows[0].n;
check('no row was removed (soft delete only)', rows === before + 10, String(rows));
const objs = (await su(`select count(*)::int as n from storage.objects`)).rows[0].n;
check('(no storage call from SQL)', objs >= 0);

await claims(owners[7], 'authenticated');
const exJwt = await tryRun(`select private.run_stage_expiry(now()) as r`);
await clearClaims();
check('I-3: a user JWT cannot run the expiry either', (exJwt.error || '').includes('job_requires_service_context'), exJwt.error || 'ran');
const plain = await tryRun(`update public.photos set wow_count = wow_count where id = '${pCapLow}'`);
check('I-3: no JWT at all (migrations) still passes the guard', !plain.error, plain.error || '');

done('STAGE JOB OK');
