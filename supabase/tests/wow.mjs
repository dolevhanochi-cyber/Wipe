// Decision 25 (spec 11.17): the wow rules hold in the database, not only in the client.
import { setup } from './social-harness.mjs';

const { check, as, su, user, photo, done } = await setup();

const owner = await user('owner_a');
const giver = await user('giver_b');
const locked = await user('locked_c');
const blocked = await user('blocked_d');
const unverified = await user('unver_e', false);

const p1 = await photo(owner, 'p1');
const p2 = await photo(owner, 'p2');
const p3 = await photo(owner, 'p3');

// Unlock: the giver's photo reaches silver for the first time (the stage job is not built, so su moves it).
const gp = await photo(giver, 'g1');
let unlocked = await su(`select wow_unlocked_at from public.profiles where id = $1`, [giver]);
check('a new account starts locked', unlocked.rows[0].wow_unlocked_at === null);
await su(`update public.photos set stage = 'silver' where id = $1`, [gp]);
unlocked = await su(`select wow_unlocked_at from public.profiles where id = $1`, [giver]);
check('first silver unlocks wow', unlocked.rows[0].wow_unlocked_at !== null);
const unlockNotice = await su(`select count(*)::int as n from public.owner_notices where owner_id = $1 and kind = 'wow_unlocked'`, [giver]);
check('the unlock leaves a wow_unlocked notice', unlockNotice.rows[0].n === 1);
await su(`update public.photos set deleted_at = now() where id = $1`, [gp]);
unlocked = await su(`select wow_unlocked_at from public.profiles where id = $1`, [giver]);
check('unlock stays after the photo is deleted', unlocked.rows[0].wow_unlocked_at !== null);

const selfSet = await as(locked, `update public.profiles set wow_unlocked_at = now() where id = $1`, [locked]);
const stillLocked = await su(`select wow_unlocked_at from public.profiles where id = $1`, [locked]);
check('a user cannot unlock themselves', !selfSet.error && stillLocked.rows[0].wow_unlocked_at === null, selfSet.error || '');

const lockedTry = await as(locked, `select * from public.give_wow($1)`, [p1]);
check('a locked user is refused', (lockedTry.error || '').includes('wow_locked'), lockedTry.error || '');

const status = await as(giver, `select * from public.wow_status()`);
check('status shows unlocked with 3 left', status.rows?.[0]?.unlocked === true && status.rows[0].left_today === 3, JSON.stringify(status));

const first = await as(giver, `select * from public.give_wow($1)`, [p1]);
check('a wow counts on the photo', first.rows?.[0]?.wow_count === 1 && first.rows[0].left_today === 2, first.error || JSON.stringify(first.rows));
const again = await as(giver, `select * from public.give_wow($1)`, [p1]);
check('one wow per photo per giver', (again.error || '').includes('wow_already'), again.error || '');

const own = await as(giver, `select * from public.give_wow($1)`, [gp]);
check('no wow on a deleted photo', (own.error || '').includes('photo_unavailable'), own.error || '');
const gp2 = await photo(giver, 'g2');
const ownWow = await as(giver, `select * from public.give_wow($1)`, [gp2]);
check('no wow on your own photo', (ownWow.error || '').includes('wow_own_photo'), ownWow.error || '');

await as(giver, `select * from public.give_wow($1)`, [p2]);
await as(giver, `select * from public.give_wow($1)`, [p3]);
const p4 = await photo(blocked, 'p4');
const limit = await as(giver, `select * from public.give_wow($1)`, [p4]);
check('the fourth wow of the day is refused', (limit.error || '').includes('wow_daily_limit'), limit.error || '');

// Yesterday's wows do not count toward today.
await su(`update public.wows set created_at = now() - interval '2 days' where giver_id = $1`, [giver]);
const nextDay = await as(giver, `select * from public.wow_status()`);
check('the count resets on a new Israel day', nextDay.rows?.[0]?.left_today === 3, JSON.stringify(nextDay.rows));

const blockMade = await as(blocked, `insert into public.blocks (blocker_id, blocked_id) values ($1, $2)`, [blocked, giver]);
check('the photo owner blocks the giver', !blockMade.error, blockMade.error || '');
const blockedTry = await as(giver, `select * from public.give_wow($1)`, [p4]);
check('no wow across a block', (blockedTry.error || '').includes('photo_unavailable'), blockedTry.error || '');

const unverifiedTry = await as(unverified, `select * from public.give_wow($1)`, [p1]);
check('an unverified email is refused', (unverifiedTry.error || '').includes('email_unverified'), unverifiedTry.error || '');

const anonTry = await as(null, `select * from public.give_wow($1)`, [p1]);
check('anon cannot call give_wow', (anonTry.error || '').includes('permission denied'), anonTry.error || '');

const direct = await as(giver, `insert into public.wows (photo_id, giver_id) values ($1, $2)`, [p4, giver]);
check('a wow cannot be inserted directly', (direct.error || '').includes('permission denied'), direct.error || '');
const bump = await as(giver, `update public.photos set wow_count = 99 where id = $1`, [p1]);
check('wow_count cannot be written by a client', (bump.error || '').includes('permission denied'), bump.error || '');
const undo = await as(giver, `delete from public.wows where photo_id = $1`, [p1]);
const kept = await su(`select count(*)::int as n from public.wows where photo_id = $1`, [p1]);
check('a wow cannot be undone', kept.rows[0].n === 1, undo.error || '');

const seeOthers = await as(owner, `select * from public.wows`);
check('the owner cannot list who gave wows', seeOthers.rows?.length === 0, JSON.stringify(seeOthers));
const notices = await as(owner, `select kind, actor_id, group_count from public.owner_notices where photo_id = $1`, [p1]);
check('the owner gets a wow notice with the giver', notices.rows?.[0]?.kind === 'wow_received' && notices.rows[0].actor_id === giver);

const second = await user('second_f');
await su(`update public.profiles set wow_unlocked_at = now() where id = $1`, [second]);
await as(second, `select * from public.give_wow($1)`, [p1]);
const grouped = await as(owner, `select actor_id, group_count from public.owner_notices where photo_id = $1 and kind = 'wow_received'`, [p1]);
check('a second wow inside 60 minutes groups the notice', grouped.rows?.length === 1 && grouped.rows[0].group_count === 2 && grouped.rows[0].actor_id === null, JSON.stringify(grouped.rows));

const forged = await as(second, `insert into public.photos (owner_id, storage_path, wow_count) values ($1, $2, 50) returning wow_count`, [second, `${second}/forged.jpg`]);
check('a new photo starts at 0 wows', forged.error ? false : forged.rows[0].wow_count === 0, forged.error || '');

const points = await su(`select public.wow_points(2, 20) as a, public.wow_points(3, 20) as b, public.wow_points(1, 3) as c, public.effective_likes(10, 2, 20) as d`);
check('wow points follow min(wows*5, floor(0.5*T))', points.rows[0].a === 10 && points.rows[0].b === 10 && points.rows[0].c === 1 && points.rows[0].d === 20, JSON.stringify(points.rows[0]));
const pointsApi = await as(giver, `select public.wow_points(1, 20)`);
check('wow_points is not exposed to clients', (pointsApi.error || '').includes('permission denied'), pointsApi.error || '');

done('WOW OK');
