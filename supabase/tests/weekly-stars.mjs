// Feature 5: weekly stars on real data (spec 11.4). Likes only, this week only, server ranked.
import { setup } from './social-harness.mjs';

const { db, check, as, su, user, photo, done } = await setup();

const like = async (voter, target) => {
  const made = await as(voter, `insert into public.votes (photo_id, user_id, value) values ($1, $2, 'like')`, [target, voter]);
  if (made.error) throw new Error(`like: ${made.error}`);
};
const down = async (voter, target) => {
  const made = await as(voter, `insert into public.votes (photo_id, user_id, value) values ($1, $2, 'down')`, [target, voter]);
  if (made.error) throw new Error(`down: ${made.error}`);
};
// Moves votes on a photo back in time (no trigger), to put them in an earlier week.
const backdate = (target, sql) =>
  db.exec(
    `reset role; set session_replication_role = replica;
     update public.votes set updated_at = ${sql} where photo_id = '${target}';
     set session_replication_role = origin`,
  );

// Week math, on Israel time with summer time.
const ws = async (at) => (await su(`select to_char(private.week_start($1::timestamptz) at time zone 'Asia/Jerusalem', 'Dy YYYY-MM-DD HH24:MI') as s`, [at])).rows[0].s;
check('a Thursday belongs to the week from Tuesday 00:00 Israel', (await ws('2026-12-10 15:00+02')) === 'Tue 2026-12-08 00:00', await ws('2026-12-10 15:00+02'));
check('Tuesday 00:00 Israel starts a new week', (await ws('2026-12-08 00:00+02')) === 'Tue 2026-12-08 00:00');
check('Monday 23:59 Israel is still the old week', (await ws('2026-12-07 23:59+02')) === 'Tue 2026-12-01 00:00');
check('summer time: 00:00 Israel is 21:00 UTC', (await ws('2026-07-14 00:30+03')) === 'Tue 2026-07-14 00:00');
const utc = (await su(`select to_char(private.week_start('2026-07-15 12:00+03') at time zone 'UTC', 'YYYY-MM-DD HH24:MI') as s`)).rows[0].s;
check('summer week start is 21:00 UTC the day before', utc === '2026-07-13 21:00', utc);
const end = (await su(`select to_char(private.week_end('2026-10-22 12:00+03') at time zone 'Asia/Jerusalem', 'Dy YYYY-MM-DD HH24:MI') as s`)).rows[0].s;
check('the reset across the end of summer time is still 00:00 Israel', end === 'Tue 2026-10-27 00:00', end);
await su(`update public.product_config set weekly_reset_dow = 0`);
check('weekly_reset_dow moves the reset day (0 = Sunday)', (await ws('2026-12-10 15:00+02')) === 'Sun 2026-12-06 00:00');
await su(`update public.product_config set weekly_reset_dow = 2`);
const bad = await su(`update public.product_config set weekly_reset_dow = 7`);
check('weekly_reset_dow outside 0..6 is rejected', Boolean(bad.error));

const people = [];
for (let i = 0; i < 9; i += 1) people.push(await user(`star_${i}`));
const [ana, ben, gil, dan, eli, ...voters] = people;
const pAna1 = await photo(ana, 'a1');
const pAna2 = await photo(ana, 'a2');
const pBen = await photo(ben, 'b1');
const pGil = await photo(gil, 'g1');
const pDan = await photo(dan, 'd1');

for (const v of voters) await like(v, pBen); // 4
for (const v of voters.slice(0, 3)) await like(v, pAna1); // 3
for (const v of voters.slice(0, 2)) await like(v, pAna2); // 2
await like(voters[0], pGil); // 1
for (const v of voters) await down(v, pDan); // downs only
await like(eli, pGil);
await like(eli, pAna1); // Ana1 4, Gil 2

const photos = await as(eli, `select photo_id, "rank", likes_week, username from public.weekly_stars_photos(10)`);
check('the photo board reads', !photos.error, photos.error || '');
const order = (photos.rows || []).map((r) => `${r.username}:${r.likes_week}`);
check('photos ranked by this week’s likes, ties by the newest photo', JSON.stringify(order) === JSON.stringify(['star_1:4', 'star_0:4', 'star_2:2', 'star_0:2']), JSON.stringify(order));
check('wipe downs never count (downs-only photo is off the board)', !(photos.rows || []).some((r) => r.photo_id === pDan));
const cols = Object.keys((photos.rows || [])[0] || {});
check('no owner field leaks (no downs, grace, wows, bin)', !cols.some((c) => /down|grace|wow|bin|expire|threshold/.test(c)), cols.join(','));

const creators = await as(eli, `select owner_id, "rank", likes_week from public.weekly_stars_creators(10)`);
const corder = (creators.rows || []).map((r) => `${r.rank}:${r.likes_week}`);
check('creators summed over all their photos (Ana 6, Ben 4, Gil 2)', JSON.stringify(corder) === '["1:6","2:4","3:2"]', JSON.stringify(corder));
check('creator #1 is Ana', creators.rows?.[0]?.owner_id === ana);

const me = (await as(gil, `select * from public.weekly_stars_me()`)).rows?.[0];
check('my place: best photo and creator rank', me?.photo_rank === 3 && me?.photo_likes === 2 && me?.creator_rank === 3 && me?.creator_likes === 2, JSON.stringify(me));
check('short board → 0 likes to the top', me?.photo_to_top === 0 && me?.top_n === 30, JSON.stringify(me));
const pEli = await photo(eli, 'e1');
await like(voters[0], pEli);
await su(`update public.product_config set weekly_top_n = 3`);
const me3 = (await as(eli, `select * from public.weekly_stars_me()`)).rows?.[0];
check('outside the top N: likes needed = #N likes − mine + 1 (2 − 1 + 1)', me3?.photo_rank === 5 && me3?.photo_to_top === 2 && me3?.creator_rank === 4 && me3?.creator_to_top === 2, JSON.stringify(me3));
const meIn = (await as(gil, `select * from public.weekly_stars_me()`)).rows?.[0];
check('inside the top N → 0 to go', meIn?.photo_to_top === 0 && meIn?.creator_to_top === 0, JSON.stringify(meIn));
await su(`update public.product_config set weekly_top_n = 30`);
const meNone = (await as(dan, `select * from public.weekly_stars_me()`)).rows?.[0];
check('no likes this week → no rank, 0 likes', meNone?.photo_rank === null && meNone?.photo_likes === 0 && meNone?.creator_rank === null, JSON.stringify(meNone));
check('resets_at is the next Tuesday 00:00 Israel', (await su(`select extract(dow from $1::timestamptz at time zone 'Asia/Jerusalem')::int as d, to_char($1::timestamptz at time zone 'Asia/Jerusalem','HH24:MI') as t`, [me?.resets_at])).rows[0].d === 2);

const anon = await as(null, `select * from public.weekly_stars_photos(10)`);
check('anon cannot read the board', Boolean(anon.error), anon.error || 'read');
const direct = await as(eli, `select * from private.weekly_results`);
check('clients cannot read the archive directly', Boolean(direct.error), direct.error || 'read');
const closeClient = await as(eli, `select private.close_weekly_stars(now())`);
check('clients cannot close a week', Boolean(closeClient.error));
await db.exec(`reset role; select set_config('request.jwt.claims', '{"sub":"${eli}","role":"authenticated"}', false)`);
let jwtClose = null;
try {
  await db.query(`select private.close_weekly_stars(now())`);
} catch (error) {
  jwtClose = error instanceof Error ? error.message : String(error);
}
await db.exec(`select set_config('request.jwt.claims', '', false)`);
check('I-3: a user JWT cannot close a week, even as the owner role', (jwtClose || '').includes('job_requires_service_context'), jwtClose || 'ran');

// Last week’s likes do not count this week.
await backdate(pBen, `private.week_start(now()) - interval '1 day'`);
const afterReset = (await as(eli, `select photo_id, likes_week from public.weekly_stars_photos(10)`)).rows || [];
check('likes from last week do not count (Ben off this week)', !afterReset.some((r) => r.photo_id === pBen), JSON.stringify(afterReset));
const total = (await su(`select likes_count from public.photos where id = $1`, [pBen])).rows[0].likes_count;
check('the reset loses no data (Ben keeps 4 likes on the photo)', total === 4, String(total));

// Blocks: a blocked pair never see each other on the board.
await as(gil, `insert into public.blocks (blocker_id, blocked_id) values ($1, $2)`, [gil, ana]);
const gilView = (await as(gil, `select owner_id, "rank" from public.weekly_stars_creators(10)`)).rows || [];
check('a blocked creator is off my board, and ranks close up', !gilView.some((r) => r.owner_id === ana) && gilView[0]?.owner_id === gil && gilView[0]?.rank === 1, JSON.stringify(gilView));
const anaView = (await as(ana, `select owner_id from public.weekly_stars_photos(10)`)).rows || [];
check('the blocker is off the blocked person’s board too', !anaView.some((r) => r.owner_id === gil));
const eliView = (await as(eli, `select owner_id from public.weekly_stars_creators(10)`)).rows || [];
check('third parties still see both', eliView.some((r) => r.owner_id === ana) && eliView.some((r) => r.owner_id === gil));
await su(`delete from public.blocks where blocker_id = $1`, [gil]);

// Hidden, in the bin, deleted, pending owner → out at once.
await su(`update public.photos set hidden_at = now() where id = $1`, [pAna2]);
await su(`update public.photos set bin_entered_at = now(), bin_ends_at = now() + interval '48 hours' where id = $1`, [pGil]);
const outs = (await as(eli, `select photo_id from public.weekly_stars_photos(10)`)).rows || [];
check('hidden and in-the-bin photos leave the board at once', !outs.some((r) => r.photo_id === pAna2 || r.photo_id === pGil), JSON.stringify(outs));
await su(`update public.photos set hidden_at = null where id = $1`, [pAna2]);
await su(`update public.photos set bin_entered_at = null, bin_ends_at = null where id = $1`, [pGil]);
await su(`update public.photos set deleted_at = now() where id = $1`, [pAna2]);
const delView = (await as(eli, `select owner_id, likes_week from public.weekly_stars_creators(10)`)).rows || [];
check('a deleted photo leaves the creator total (Ana 4)', delView.find((r) => r.owner_id === ana)?.likes_week === 4, JSON.stringify(delView));
const pendSet = await as(gil, `select public.request_account_deletion()`);
const pend = (await as(eli, `select owner_id from public.weekly_stars_creators(10)`)).rows || [];
check('an owner pending deletion is off the board', !pend.some((r) => r.owner_id === gil), JSON.stringify(pendSet));
await as(gil, `select public.restore_pending_deletion()`);

// Archive and crowns.
const rows0 = (await su(`select count(*)::int as n from public.votes`)).rows[0].n;
await backdate(pAna1, `private.week_start(now()) - interval '2 days'`);
await backdate(pBen, `private.week_start(now()) - interval '2 days'`);
await backdate(pGil, `private.week_start(now()) - interval '3 days'`);
const closed = (await su(`select private.close_weekly_stars(now()) as n`)).rows[0].n;
check('closing last week archives its photo board', closed === 3, String(closed));
const again = (await su(`select private.close_weekly_stars(now()) as n`)).rows[0].n;
check('a week is closed only once', again === 0);
const last = (await su(`select board, owner_id, likes, place from private.weekly_results where board = 'creator' order by place`)).rows;
check('last week’s creators: Ana 4, Ben 4 by username', last[0]?.owner_id === ana && last[0]?.likes === 4 && last[1]?.owner_id === ben, JSON.stringify(last));
check('star_weeks: Ana ×1', (await as(eli, `select public.star_weeks($1) as n`, [ana])).rows[0].n === 1);
check('star_weeks: Ben ×0', (await as(eli, `select public.star_weeks($1) as n`, [ben])).rows[0].n === 0);
await as(ben, `insert into public.blocks (blocker_id, blocked_id) values ($1, $2)`, [ben, ana]);
check('star_weeks hidden across a block', (await as(ben, `select public.star_weeks($1) as n`, [ana])).rows[0].n === 0);
check('closing deletes no votes', (await su(`select count(*)::int as n from public.votes`)).rows[0].n === rows0);

const cron = await su(`select count(*)::int as n from pg_catalog.pg_proc where proname = 'close_weekly_stars'`);
check('close_weekly_stars exists', cron.rows[0].n === 1);

done('WEEKLY STARS OK');
