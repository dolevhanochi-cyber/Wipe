// v7.8a item 1 (gap X2): the owner soft-deletes their own photo; no upload and no live slot comes back.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { setup } from './social-harness.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const { db, check, as, su, user, photo, done } = await setup();

const owner = await user('del_owner');
const other = await user('del_other');
const p1 = await photo(owner, 'one');
const p2 = await photo(owner, 'two');
const p3 = await photo(owner, 'three');
// Yesterday's uploads: today's quota is free, the live limit (3) is full.
await su(`update public.photos set created_at = now() - interval '1 day' where owner_id = $1`, [owner]);
const rowsBefore = (await su(`select count(*)::int as n from public.photos`)).rows[0].n;

const byOther = await as(other, `select public.delete_own_photo($1)`, [p1]);
check('someone else cannot delete my photo', /photo_not_found/.test(byOther.error || ''), byOther.error || 'ran');
const byAnon = await as(null, `select public.delete_own_photo($1)`, [p1]);
check('anon cannot delete', Boolean(byAnon.error), byAnon.error || 'ran');

const mine = await as(owner, `select public.delete_own_photo($1)`, [p1]);
check('the owner deletes their own photo', !mine.error, mine.error || '');
const row = (await su(`select deleted_at, owner_deleted_at from public.photos where id = $1`, [p1])).rows[0];
check('soft delete: the row stays, deleted_at and owner_deleted_at are set', row && row.deleted_at && row.owner_deleted_at, JSON.stringify(row));
const seen = await as(other, `select count(*)::int as n from public.photo_public where id = $1`, [p1]);
check('others no longer see it', seen.rows?.[0]?.n === 0, JSON.stringify(seen));
const again = await as(owner, `select public.delete_own_photo($1)`, [p1]);
check('deleting twice is refused', /photo_not_found/.test(again.error || ''), again.error || 'ran');

const p4try = await as(owner, `insert into public.photos (owner_id, storage_path) values ($1, $2) returning id`, [owner, `${owner}/four.jpg`]);
check('the deleted new photo still holds its live slot (no 4th live photo)', /upload_live_limit/.test(p4try.error || ''), p4try.error || 'inserted');
await su(`update public.photos set expires_at = now() - interval '1 minute' where id = $1`, [p1]);
const p4 = await photo(owner, 'four');
check('once its own clock has run out, the slot is free again', Boolean(p4));

await su(`update public.photos set hidden_at = now() where id = $1`, [p2]);
const hidden = await as(owner, `select public.delete_own_photo($1)`, [p2]);
check('a photo hidden for review cannot be deleted (the admin still needs it)', /photo_under_review/.test(hidden.error || ''), hidden.error || 'ran');

await su(`update public.photos set stage = 'gold' where id = $1`, [p3]);
const gold = await as(owner, `select public.delete_own_photo($1)`, [p3]);
check('a gold photo can be deleted', !gold.error, gold.error || '');
const p5 = await photo(owner, 'five');
check('a deleted gold photo holds no slot (it was never going to leave)', Boolean(p5));

await su(`update public.photos set bin_entered_at = now(), bin_ends_at = now() + interval '48 hours' where id = $1`, [p5]);
const binDel = await as(owner, `select public.delete_own_photo($1)`, [p5]);
check('a photo in the bin can be removed now (spec 3, point 9)', !binDel.error, binDel.error || '');
const p6try = await as(owner, `insert into public.photos (owner_id, storage_path) values ($1, $2) returning id`, [owner, `${owner}/six.jpg`]);
check('it keeps its slot until the bin clock ends', /upload_live_limit/.test(p6try.error || ''), p6try.error || 'inserted');
const moved = await su(`update public.photos set bin_entered_at = bin_entered_at - interval '49 hours', bin_ends_at = bin_ends_at - interval '49 hours' where id = $1 returning id`, [p5]);
check('(test setup: the bin clock moved into the past)', !moved.error, moved.error || '');
const p6 = await photo(owner, 'six');
check('after the bin clock, the slot is free', Boolean(p6));

await as(owner, `select public.delete_own_photo($1)`, [p4]);
await su(`update public.photos set expires_at = now() - interval '1 minute' where id = $1`, [p4]);
const p7try = await as(owner, `insert into public.photos (owner_id, storage_path) values ($1, $2) returning id`, [owner, `${owner}/seven.jpg`]);
check('deleting does not give back today\'s upload (3 a day)', /upload_daily_limit/.test(p7try.error || ''), p7try.error || 'inserted');

const rowsAfter = (await su(`select count(*)::int as n from public.photos`)).rows[0].n;
check('no row was deleted', rowsAfter === rowsBefore + 3, `${rowsBefore} -> ${rowsAfter}`);
const priv = (await su(`select has_function_privilege('anon','public.delete_own_photo(uuid)','execute') as a,
  has_function_privilege('authenticated','public.delete_own_photo(uuid)','execute') as u`)).rows[0];
check('authenticated may call it, anon may not', priv.a === false && priv.u === true, JSON.stringify(priv));

await db.exec(fs.readFileSync(path.join(here, '..', 'rollback', '20261218120000_own_photo_delete.down.sql'), 'utf8'));
const gone = (await su(`select to_regprocedure('public.delete_own_photo(uuid)') as f,
  (select count(*)::int from information_schema.columns where table_name = 'photos' and column_name = 'owner_deleted_at') as c`)).rows[0];
check('rollback drops the RPC and the column', gone.f === null && gone.c === 0, JSON.stringify(gone));
const later = await user('del_later');
check('uploads still work after the rollback', Boolean(await photo(later, 'after')));

done('OWN PHOTO DELETE OK');
