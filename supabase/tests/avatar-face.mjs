// v7.7 item 62 (decision 24): profiles.avatar_face is 1..8, default 1, the owner changes it, nobody else.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { setup } from './social-harness.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const { db, check, as, su, user, done } = await setup();

const ada = await user('ada');
const bea = await user('bea');
const face = async (id) => (await su(`select avatar_face as f from public.profiles where id = $1`, [id])).rows[0]?.f;

check('a new account starts on the Classic face (1)', (await face(ada)) === 1);
const own = await as(ada, `update public.profiles set avatar_face = 5 where id = $1`, [ada]);
check('the owner picks face 5', !own.error && (await face(ada)) === 5, own.error);
for (const bad of [0, 9, -1]) {
  const out = await as(ada, `update public.profiles set avatar_face = $2 where id = $1`, [ada, bad]);
  check(`face ${bad} is refused`, Boolean(out.error) && (await face(ada)) === 5, out.error);
}
await as(bea, `update public.profiles set avatar_face = 8 where id = $1`, [ada]);
check('another user cannot change it', (await face(ada)) === 5);
const seen = await as(bea, `select avatar_face from public.profiles where id = $1`, [ada]);
check('other users can read the face', seen.rows?.[0]?.avatar_face === 5, JSON.stringify(seen));
const anon = await as(null, `select avatar_face from public.profiles where id = $1`, [ada]);
check('anon reads it like the rest of the public profile', !anon.error, anon.error);

await db.exec(fs.readFileSync(path.join(here, '..', 'rollback', '20261217130000_avatar_face.down.sql'), 'utf8'));
const gone = await su(`select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'avatar_face'`);
check('rollback drops the column', gone.rows.length === 0);
await db.exec(fs.readFileSync(path.join(here, '..', 'migrations', '20261217130000_avatar_face.sql'), 'utf8'));
check('re-applied: back to the default', (await face(ada)) === 1);

done('AVATAR FACE OK');
