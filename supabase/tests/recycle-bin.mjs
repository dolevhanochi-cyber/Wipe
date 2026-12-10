// Decision 23 (spec 3 and 11.15): the bin read path and vote rules hold in the database.
// The stage job is not built, so su moves the photo into the bin the way that job will.
import { setup } from './social-harness.mjs';

const { check, as, su, user, photo, done } = await setup();

const owner = await user('owner_a');
const rescuer = await user('rescuer_b');
const downer = await user('downer_c');
const p1 = await photo(owner, 'p1');

const d = await as(downer, `insert into public.votes (photo_id, user_id, value) values ($1, $2, 'down')`, [p1, downer]);
check('a wipe down before the bin', !d.error, d.error || '');

await su(
  `update public.photos set bin_entered_at = now(), bin_ends_at = now() + interval '48 hours' where id = $1`,
  [p1],
);
await su(`update public.photo_private set likes_at_bin_entry = 0, bin_return_goal = 3, bin_trips = 1 where photo_id = $1`, [p1]);

const forged = await as(rescuer, `insert into public.photos (owner_id, storage_path, bin_entered_at, bin_ends_at) values ($1, $2, now(), now() + interval '1 hour') returning bin_entered_at`, [rescuer, `${rescuer}/x.jpg`]);
check('a client cannot upload straight into the bin', !forged.error && forged.rows[0].bin_entered_at === null, forged.error || '');

const seen = await as(rescuer, `select id, bin_ends_at from public.photos where id = $1`, [p1]);
check('others see the photo and its public timer', seen.rows?.length === 1 && seen.rows[0].bin_ends_at !== null, seen.error || '');
const secret = await as(rescuer, `select likes_at_bin_entry, bin_return_goal from public.photo_private where photo_id = $1`, [p1]);
check('others get no R and no likes-in-bin', (secret.rows?.length ?? 0) === 0, JSON.stringify(secret));
const ownerSecret = await as(owner, `select likes_at_bin_entry, bin_return_goal, downs_count from public.photo_private where photo_id = $1`, [p1]);
check('the owner sees R and the frozen downs', ownerSecret.rows?.[0]?.bin_return_goal === 3 && ownerSecret.rows[0].downs_count === 1, JSON.stringify(ownerSecret.rows));

const down = await as(rescuer, `insert into public.votes (photo_id, user_id, value) values ($1, $2, 'down')`, [p1, rescuer]);
check('no new wipe down in the bin', (down.error || '').includes('vote_down_bin'), down.error || '');
const like = await as(rescuer, `insert into public.votes (photo_id, user_id, value) values ($1, $2, 'like')`, [p1, rescuer]);
check('a right swipe rescues with a normal like', !like.error, like.error || '');
const switched = await as(downer, `update public.votes set value = 'like' where photo_id = $1 and user_id = $2`, [p1, downer]);
check('a down voter can switch to like', !switched.error, switched.error || '');
const after = await su(`select p.likes_count, h.downs_count from public.photos p join public.photo_private h on h.photo_id = p.id where p.id = $1`, [p1]);
check('likes count and the downs stay frozen', after.rows[0].likes_count === 2 && after.rows[0].downs_count === 1, JSON.stringify(after.rows));

const board = await as(rescuer, `select photo_id from public.weekly_photo_board(20)`);
check('a bin photo is not on the weekly board', !board.rows?.some((row) => row.photo_id === p1), board.error || '');

await su(`update public.profiles set wow_unlocked_at = now() where id = $1`, [rescuer]);
const wow = await as(rescuer, `select * from public.give_wow($1)`, [p1]);
check('a wow is allowed in the bin', !wow.error, wow.error || '');
const binWow = await su(`select w.in_bin, h.bin_wows from public.wows w join public.photo_private h on h.photo_id = w.photo_id where w.photo_id = $1`, [p1]);
check('the wow is marked in_bin and counted for R', binWow.rows[0].in_bin === true && binWow.rows[0].bin_wows === 1, JSON.stringify(binWow.rows));

const react = await as(rescuer, `select * from public.set_reaction($1, 1::smallint)`, [p1]);
check('no reactions in the bin', (react.error || '').includes('reaction_in_bin'), react.error || '');

const p2 = await photo(owner, 'p2');
const outside = await as(rescuer, `insert into public.votes (photo_id, user_id, value) values ($1, $2, 'down')`, [p2, rescuer]);
check('wipe down still works outside the bin', !outside.error, outside.error || '');
const downs2 = await su(`select downs_count from public.photo_private where photo_id = $1`, [p2]);
check('and is counted there', downs2.rows[0].downs_count === 1);

done('RECYCLE BIN OK');
