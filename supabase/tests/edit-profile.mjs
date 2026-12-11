// v7.7 item 63 (decisions 42, 50, 51): what the edit-profile screen relies on, on the server.
// No new migration: guard_profile_account() from 20261205110000_open_beta_account.sql.
import { setup } from './social-harness.mjs';

const { db, check, as, su, user, done } = await setup();
// Test-only clock move: the guard trigger refuses any direct change of the stamp, so skip triggers.
const moveClock = async (sql) => db.exec(`reset role; set session_replication_role = replica; ${sql}; set session_replication_role = origin`);
const ada = await user('ada');
const bea = await user('bea');
const row = async () => (await su(`select username, display_name, display_name_changed_at from public.profiles where id = $1`, [ada])).rows[0];

const first = await as(ada, `update public.profiles set display_name = 'עדה' where id = $1`, [ada]);
check('the first display name is free', !first.error && (await row()).display_name === 'עדה', first.error);
check('the server stamps the change time', (await row()).display_name_changed_at !== null);
const soon = await as(ada, `update public.profiles set display_name = 'Ada L' where id = $1`, [ada]);
check('a second change inside 7 days is refused', /display_name_too_soon/.test(soon.error ?? ''), soon.error);
const stamp = await as(ada, `update public.profiles set display_name_changed_at = now() - interval '30 days' where id = $1`, [ada]);
check('the client cannot move the clock', Boolean(stamp.error), stamp.error);
await moveClock(`update public.profiles set display_name_changed_at = now() - interval '8 days' where id = '${ada}'`);
const later = await as(ada, `update public.profiles set display_name = 'Ada L' where id = $1`, [ada]);
check('after 7 days it can change again', !later.error && (await row()).display_name === 'Ada L', later.error);
await moveClock(`update public.profiles set display_name_changed_at = null where id = '${ada}'`);
const long = await as(ada, `update public.profiles set display_name = $2 where id = $1`, [ada, 'x'.repeat(31)]);
check('31 characters is refused', /display_name_long/.test(long.error ?? ''), long.error);
const rename = await as(ada, `update public.profiles set username = 'ada2' where id = $1`, [ada]);
check('the username is locked', /username_immutable/.test(rename.error ?? '') && (await row()).username === 'ada', rename.error);
await as(bea, `update public.profiles set display_name = 'hacked' where id = $1`, [ada]);
check('another user cannot change it', (await row()).display_name === 'Ada L');

done('EDIT PROFILE OK');
