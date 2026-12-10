// Decision 23 (spec 3): adjustable thresholds, locked at upload, all from product_config.
import { setup } from './social-harness.mjs';

const { check, as, su, user, photo, done } = await setup();

const t = async (a) => (await su(`select private.thresholds_for($1::numeric) as t`, [a])).rows[0].t;
const pick = (x) => [x.s, x.b, x.r, x.gold, x.star];

// The spec table: A = 30 / 100 / 250 / 500+.
check('A=30 → 10/3/3/30/150', JSON.stringify(pick(await t(30))) === '[10,3,3,30,150]', JSON.stringify(await t(30)));
check('A=100 → 20/6/3/60/200', JSON.stringify(pick(await t(100))) === '[20,6,3,60,200]', JSON.stringify(await t(100)));
check('A=250 → 50/15/8/150/500', JSON.stringify(pick(await t(250))) === '[50,15,8,150,500]', JSON.stringify(await t(250)));
check('A=500 → 100/30/15/300/1000', JSON.stringify(pick(await t(500))) === '[100,30,15,300,1000]');
check('A=5000 is clamped to the maxima', JSON.stringify(pick(await t(5000))) === '[100,30,15,300,1000]');
check('A=0 is clamped to the minima', JSON.stringify(pick(await t(0))) === '[10,3,3,30,150]');

// 0.5 rounds up, then clamp. A=62.5 → 0.2*62.5 = 12.5 → 13. B = 3.9 → 4. R = 2 → 3 (min).
const half = await t(62.5);
check('0.5 rounds up (S 12.5 → 13)', half.s === 13 && half.b === 4 && half.r === 3, JSON.stringify(half));
const r75 = await t(250);
check('R 7.5 rounds up to 8', r75.r === 8);
// M = clamp(round(0.2 * S), 5, 20) (decision 37): S=50 → 10, S=10 → 5, S=100 → 20, S=13 → 2.6 → 5.
check('M follows S, 5..20', (await t(250)).m === 10 && (await t(30)).m === 5 && (await t(500)).m === 20 && half.m === 5);
const m28 = await t(140); // S = 28, 0.2*28 = 5.6 → 6
check('M rounds half up too (S 28 → 6)', m28.s === 28 && m28.m === 6, JSON.stringify(m28));

// Config only: change a factor, no code change.
await su(`update public.product_config set silver_factor = 0.25`);
check('silver_factor 0.25 moves S (A=100 → 25)', (await t(100)).s === 25);
await su(`update public.product_config set silver_factor = 0.2`);

await su(`update public.product_config set launch_mode = false`);
const off = await t(30);
check('launch_mode off → every threshold at its maximum', JSON.stringify(pick(off)) === '[100,30,15,300,1000]' && off.m === 20, JSON.stringify(off));
await su(`update public.product_config set launch_mode = true`);

const bad = await su(`update public.product_config set silver_min = 200`);
check('config sanity check rejects min > max', (bad.error || '').includes('product_config_thresholds_sane'), bad.error || '');

// A: distinct voters per Israel day, mean of the last 7 full days.
const owner = await user('owner_t');
const v1 = await user('voter_1');
const v2 = await user('voter_2');
const other = await user('other_t');
await su(`delete from private.voter_days`);
await su(`insert into private.voter_days (user_id, day)
  select u, d from unnest(array[$1::uuid, $2::uuid]) as u, generate_series(date '2026-12-03', date '2026-12-09', interval '1 day') as g(d0), lateral (select g.d0::date as d) x`, [v1, v2]);
// 2 voters on each of the 7 days before 10.12 → A = 2.
const early = await su(`select private.refresh_active_voters(false, '2026-12-10 01:00:00+00') as a`); // 03:00 Israel
check('before 04:00 Israel the first non-forced run waits', early.rows[0].a === null, JSON.stringify(early.rows));
const four = await su(`select private.refresh_active_voters(false, '2026-12-10 02:05:00+00') as a`); // 04:05 Israel
check('at 04:00 Israel A is the 7-day mean', Number(four.rows[0].a) === 2, JSON.stringify(four.rows));
await su(`insert into private.voter_days (user_id, day) values ($1, date '2026-12-09')`, [owner]);
const again = await su(`select private.refresh_active_voters(false, '2026-12-10 08:00:00+00') as a`);
check('only once per Israel day', Number(again.rows[0].a) === 2);
const forced = await su(`select private.refresh_active_voters(true, '2026-12-10 08:00:00+00') as a`);
check('forced refresh recomputes (15 voter-days / 7)', Number(forced.rows[0].a) === 2.14, JSON.stringify(forced.rows));
const log = await su(`select key, old_value, new_value from private.threshold_log order by id`);
check('A changes are logged', log.rows.length === 2 && log.rows[1].old_value === '2.00' && log.rows[1].new_value === '2.14', JSON.stringify(log.rows));

// A vote records the voter's day.
const p0 = await photo(owner, 'seed');
await as(v1, `insert into public.votes (photo_id, user_id, value) values ($1, $2, 'like')`, [p0, v1]);
const day = await su(`select count(*)::int as n from private.voter_days where user_id = $1 and day = (now() at time zone 'Asia/Jerusalem')::date`, [v1]);
check('a vote marks the voter for today', day.rows[0].n === 1);

// Locked at upload.
await su(`update private.active_voters set value = 250`);
const p1 = await photo(owner, 'p1');
const locked = await su(`select thresholds from public.photo_private where photo_id = $1`, [p1]);
const l1 = locked.rows[0].thresholds;
check('upload locks S/B/R/gold/star/M from A', JSON.stringify(pick(l1)) === '[50,15,8,150,500]' && l1.m === 10, JSON.stringify(l1));
await su(`update private.active_voters set value = 500`);
const still = await su(`select thresholds from public.photo_private where photo_id = $1`, [p1]);
check('a later A does not change a locked photo', still.rows[0].thresholds.s === 50);
const p2 = await photo(owner, 'p2');
const l2 = (await su(`select thresholds from public.photo_private where photo_id = $1`, [p2])).rows[0].thresholds;
check('the next upload locks the new A', l2.s === 100 && l2.m === 20);

const mine = await as(owner, `select thresholds from public.photo_private where photo_id = $1`, [p1]);
check('the owner reads the locked thresholds', mine.rows?.[0]?.thresholds?.b === 15, JSON.stringify(mine));
const theirs = await as(other, `select thresholds from public.photo_private where photo_id = $1`, [p1]);
check('others get no thresholds row', (theirs.rows?.length ?? 0) === 0, JSON.stringify(theirs));
const forge = await as(owner, `update public.photo_private set thresholds = '{"s":1,"b":1,"r":1,"gold":1,"star":1,"m":1}' where photo_id = $1`, [p1]);
const after = await su(`select thresholds from public.photo_private where photo_id = $1`, [p1]);
check('the owner cannot rewrite them', after.rows[0].thresholds.s === 50, forge.error || 'no error, but unchanged');

const up = await as(owner, `select public.upload_thresholds() as t`);
const ut = up.rows?.[0]?.t;
check('upload screen gets S and B for now', ut?.s === 100 && ut?.b === 30 && ut?.new_hours === 24 && ut?.bar_hours === 12, JSON.stringify(up));
check('upload screen does not get R or M', ut && !('r' in ut) && !('m' in ut));
const anon = await as(null, `select public.upload_thresholds() as t`);
check('anon cannot call upload_thresholds', !!anon.error, JSON.stringify(anon));
const priv = await as(owner, `select private.thresholds_for(10) as t`);
check('clients cannot call private threshold functions', (priv.error || '').includes('permission denied'), priv.error || '');
const privA = await as(owner, `select * from private.active_voters`);
check('clients cannot read A storage', (privA.error || '').includes('permission denied'), privA.error || '');

// Legacy photo without locked thresholds reads the maxima.
await su(`update public.photo_private set thresholds = null where photo_id = $1`, [p0]);
const legacy = (await su(`select private.photo_thresholds($1) as t`, [p0])).rows[0].t;
check('a photo from before the migration keeps 100/30/15/300/1000 and M 20', JSON.stringify(pick(legacy)) === '[100,30,15,300,1000]' && legacy.m === 20, JSON.stringify(legacy));

// Danger check uses the locked M (p1: M = 10).
await su(`update public.photo_private set downs_count = 10 where photo_id = $1`, [p1]);
const g1 = await su(`select public.photo_should_open_grace($1) as g`, [p1]);
check('danger opens at the locked M (10 > 0 likes, 10 >= 10)', g1.rows[0].g === true);
await su(`update public.photo_private set downs_count = 9 where photo_id = $1`, [p1]);
const g2 = await su(`select public.photo_should_open_grace($1) as g`, [p1]);
check('and not below it', g2.rows[0].g === false);

const cron = await su(`select count(*)::int as n from pg_catalog.pg_available_extensions where name = 'pg_cron'`);
check('(PGlite has no pg_cron, so the guarded schedule was skipped)', cron.rows[0].n === 0);

done('THRESHOLDS OK');
