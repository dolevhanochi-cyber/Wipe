// Decision 27 (spec 11.18): reactions are enforced in the database and stay social only.
import { setup } from './social-harness.mjs';

const { check, as, su, user, photo, done } = await setup();

const owner = await user('owner_a');
const fan = await user('fan_b');
const fan2 = await user('fan_c');
const blocker = await user('blocker_d');
const unverified = await user('unver_e', false);
const p1 = await photo(owner, 'p1');

const before = await su(`select likes_count, stage from public.photos where id = $1`, [p1]);

const first = await as(fan, `select * from public.set_reaction($1, 4::smallint)`, [p1]);
check('a fan can react', first.rows?.[0]?.reaction_counts?.['4'] === 1, first.error || JSON.stringify(first.rows));
const switched = await as(fan, `select * from public.set_reaction($1, 2::smallint)`, [p1]);
check('a second face switches, one per user', JSON.stringify(switched.rows?.[0]?.reaction_counts) === '{"2":1}', JSON.stringify(switched.rows));
await as(fan2, `select * from public.set_reaction($1, 2::smallint)`, [p1]);
const removed = await as(fan, `select * from public.set_reaction($1, null)`, [p1]);
check('null removes the reaction', JSON.stringify(removed.rows?.[0]?.reaction_counts) === '{"2":1}', JSON.stringify(removed.rows));

const after = await su(`select likes_count, stage, reaction_counts from public.photos where id = $1`, [p1]);
check('reactions do not touch likes or the stage', after.rows[0].likes_count === before.rows[0].likes_count && after.rows[0].stage === before.rows[0].stage);
const publicCounts = await as(null, `select reaction_counts from public.photos where id = $1`, [p1]);
check('counts are public', publicCounts.rows?.[0]?.reaction_counts?.['2'] === 1, publicCounts.error || '');

const wowFace = await as(fan, `select * from public.set_reaction($1, 7::smallint)`, [p1]);
check('face 7 is reserved for the wow', (wowFace.error || '').includes('reaction_face_invalid'), wowFace.error || '');
const own = await as(owner, `select * from public.set_reaction($1, 1::smallint)`, [p1]);
check('no reaction on your own photo', (own.error || '').includes('reaction_own_photo'), own.error || '');
const unver = await as(unverified, `select * from public.set_reaction($1, 1::smallint)`, [p1]);
check('an unverified email is refused', (unver.error || '').includes('email_unverified'), unver.error || '');

const b = await as(owner, `insert into public.blocks (blocker_id, blocked_id) values ($1, $2)`, [owner, blocker]);
check('owner blocks a user', !b.error, b.error || '');
const blocked = await as(blocker, `select * from public.set_reaction($1, 1::smallint)`, [p1]);
check('no reaction across a block', (blocked.error || '').includes('photo_unavailable'), blocked.error || '');

const ownerList = await as(owner, `select * from public.reactions`);
check('the owner cannot see who reacted', ownerList.rows?.length === 0, JSON.stringify(ownerList));
const mine = await as(fan2, `select face from public.reactions where photo_id = $1`, [p1]);
check('a user sees their own face', mine.rows?.[0]?.face === 2);
const direct = await as(fan, `insert into public.reactions (photo_id, user_id, face) values ($1, $2, 1)`, [p1, fan]);
check('no direct insert', (direct.error || '').includes('permission denied'), direct.error || '');
const events = await as(fan, `select * from private.reaction_events`);
check('the rate log is closed to clients', Boolean(events.error), events.error || '');

const notice = await as(owner, `select kind, actor_id, group_count from public.owner_notices where photo_id = $1 and kind = 'reaction_digest'`, [p1]);
check('one daily digest per photo, without names', notice.rows?.length === 1 && notice.rows[0].actor_id === null && notice.rows[0].group_count === 2, JSON.stringify(notice.rows));

const forged = await as(fan, `insert into public.photos (owner_id, storage_path, reaction_counts) values ($1, $2, '{"1":99}') returning reaction_counts`, [fan, `${fan}/f.jpg`]);
check('a new photo starts with no reactions', !forged.error && JSON.stringify(forged.rows[0].reaction_counts) === '{}', forged.error || '');

const p2 = await photo(fan2, 'p2');
let last = null;
for (let i = 0; i < 31; i += 1) {
  last = await as(fan, `select * from public.set_reaction($1, ${i % 2 ? 1 : 3}::smallint)`, [p2]);
}
check('the 31st change in a minute is refused', (last.error || '').includes('reaction_rate_limit'), last.error || '');

await su(`update public.product_config set reactions_enabled = false`);
const off = await as(fan2, `select * from public.set_reaction($1, 1::smallint)`, [p1]);
check('reactions_enabled false turns it off on the server', (off.error || '').includes('reactions_off'), off.error || '');

done('REACTIONS OK');
