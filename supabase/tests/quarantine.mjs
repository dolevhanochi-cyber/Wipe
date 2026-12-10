// מגן M-9: soft-deleted photos leave the public bucket (quarantine), nothing is deleted.
import { setup } from './social-harness.mjs';

const { db, check, query, as, su, user, photo, done } = await setup();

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
  const out = await query(sql, params);
  await clearClaims();
  return out;
};

// --- bucket ---
const bucket = (await su(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'quarantine'`)).rows[0];
check('quarantine bucket exists and is private (jpeg only, 5 MB)', bucket && bucket.public === false && Number(bucket.file_size_limit) === 5242880 && bucket.allowed_mime_types?.[0] === 'image/jpeg', JSON.stringify(bucket));
const policies = (await su(`select policyname, coalesce(qual, '') || ' ' || coalesce(with_check, '') as expr from pg_policies where schemaname = 'storage' and tablename = 'objects'`)).rows;
check('no storage policy mentions the quarantine bucket', !policies.some((p) => /quarantine/.test(p.expr) || /quarantine/.test(p.policyname)), JSON.stringify(policies.map((p) => p.policyname)));
check('every storage policy is limited to a named bucket', policies.every((p) => /bucket_id/.test(p.expr)), JSON.stringify(policies.filter((p) => !/bucket_id/.test(p.expr)).map((p) => p.policyname)));
const bucketPolicies = (await su(`select count(*)::int as n from pg_policies where schemaname = 'storage' and tablename = 'buckets'`)).rows[0].n;
check('no policy on storage.buckets either', bucketPolicies === 0);

// A client cannot read, write or list quarantine objects (RLS, no policy).
const owner = await user('quar_owner');
const other = await user('quar_other');
await su(`insert into storage.objects (bucket_id, name, owner) values ('quarantine', $1, $2), ('photos', $3, $2)`, [`${owner}/a.jpg`, owner, `${owner}/pub.jpg`]);
const seen = await as(owner, `select count(*)::int as n from storage.objects where bucket_id = 'quarantine'`);
check('owner cannot see a quarantine object', seen.rows?.[0]?.n === 0, JSON.stringify(seen));
const seenAnon = await as(null, `select count(*)::int as n from storage.objects where bucket_id = 'quarantine'`);
check('anon cannot see a quarantine object', seenAnon.rows?.[0]?.n === 0, JSON.stringify(seenAnon));
const put = await as(owner, `insert into storage.objects (bucket_id, name, owner) values ('quarantine', $1, $2)`, [`${owner}/b.jpg`, owner]);
check('owner cannot write into quarantine', Boolean(put.error), put.error || 'inserted');
const upd = await as(owner, `update storage.objects set name = name where bucket_id = 'quarantine'`);
check('owner cannot update quarantine objects', Boolean(upd.error) || (upd.rows?.length ?? 0) === 0);
const delObj = await as(owner, `delete from storage.objects where bucket_id = 'quarantine' returning 1`);
check('owner cannot delete quarantine objects', (delObj.rows?.length ?? 0) === 0 || Boolean(delObj.error));
const stillThere = (await su(`select count(*)::int as n from storage.objects where bucket_id = 'quarantine'`)).rows[0].n;
check('the object is still there', stillThere === 1, String(stillThere));
const bucketDel = await su(`delete from storage.buckets where id = 'quarantine'`);
check('the bucket cannot be deleted (protect_delete)', (bucketDel.error || '').includes('protect_buckets_delete'), bucketDel.error || '');

// --- guard: soft delete cannot be turned on without the quarantine step ---
const expOnly = await su(`update public.product_config set stage_expiry_enabled = true`);
check('stage_expiry_enabled cannot be on alone (CHECK)', (expOnly.error || '').includes('product_config_expiry_needs_quarantine'), expOnly.error || 'updated');
const dflt = (await su(`select photo_quarantine_enabled as q, stage_expiry_enabled as e from public.product_config`)).rows[0];
check('both are off by default', dflt.q === false && dflt.e === false, JSON.stringify(dflt));
// The flag needs the private bucket.
await su(`update storage.buckets set public = true where id = 'quarantine'`);
const pubBucket = await su(`update public.product_config set photo_quarantine_enabled = true`);
check('the quarantine flag refuses a public bucket', (pubBucket.error || '').includes('quarantine_bucket_missing'), pubBucket.error || 'updated');
await su(`update storage.buckets set public = false where id = 'quarantine'`);
const both = await su(`update public.product_config set photo_quarantine_enabled = true, stage_expiry_enabled = true`);
check('both on together is accepted', !both.error, both.error || '');
const turnOff = await su(`update public.product_config set photo_quarantine_enabled = false`);
check('quarantine cannot be turned off while the expiry is on', (turnOff.error || '').includes('product_config_expiry_needs_quarantine'), turnOff.error || 'updated');
await su(`update public.product_config set stage_expiry_enabled = false`);

// --- the move ---
const p1 = await photo(owner, 'one');
const p2 = await photo(owner, 'two');
const p3 = await photo(other, 'three');
const live = await photo(other, 'live');
await su(`update public.photos set deleted_at = now() where id in ($1, $2, $3)`, [p1, p2, p3]);
await su(`insert into storage.objects (bucket_id, name, owner) values ('photos', $1, $2)`, [`${owner}/one.jpg`, owner]);

for (const who of [owner, null]) {
  const r = await as(who, `select * from public.photos_pending_quarantine(10)`);
  check(`I-3: ${who ? 'a signed-in user' : 'anon'} cannot list pending photos`, (r.error || '').includes('permission denied'), r.error || 'listed');
  const m = await as(who, `select public.photo_quarantined('${p1}', '${owner}/one.jpg')`);
  check(`I-3: ${who ? 'a signed-in user' : 'anon'} cannot mark a photo quarantined`, (m.error || '').includes('permission denied'), m.error || 'marked');
}
await claims(owner, 'authenticated');
const userJwt = await query(`select * from public.photos_pending_quarantine(10)`);
check('I-3: even an owner-role session with a user JWT is refused', Boolean(userJwt.error), userJwt.error || 'listed');
await clearClaims();

const pending = await asService(`select photo_id, storage_path from public.photos_pending_quarantine(10)`);
check('service_role lists exactly the soft-deleted photos in the public bucket', pending.rows?.length === 3 && !pending.rows.some((r) => r.photo_id === live), JSON.stringify(pending));
const cap = await asService(`select count(*)::int as n from public.photos_pending_quarantine(2)`);
check('the batch is capped by max_rows', cap.rows?.[0]?.n === 2);

// A wrong key, a live photo and a repeat are refused; the right call moves the row.
const wrong = await asService(`select public.photo_quarantined($1, $2) as ok`, [p1, `${owner}/other.jpg`]);
check('a key that is not the photo path is refused', wrong.rows?.[0]?.ok === false, JSON.stringify(wrong));
const liveTry = await asService(`select public.photo_quarantined($1, $2) as ok`, [live, `${other}/live.jpg`]);
check('a live photo cannot be quarantined', liveTry.rows?.[0]?.ok === false, JSON.stringify(liveTry));
const ok1 = await asService(`select public.photo_quarantined($1, $2) as ok`, [p1, `${owner}/one.jpg`]);
check('a soft-deleted photo is marked quarantined', ok1.rows?.[0]?.ok === true, JSON.stringify(ok1));
const after1 = (await su(`select p.storage_path, p.deleted_at, h.quarantined_at, h.quarantine_from from public.photos p join public.photo_private h on h.photo_id = p.id where p.id = $1`, [p1])).rows[0];
check('storage_path now points at the quarantine bucket, the old path is kept, the row is kept', after1.storage_path === `quarantine/${owner}/one.jpg` && after1.quarantine_from === `${owner}/one.jpg` && after1.quarantined_at && after1.deleted_at, JSON.stringify(after1));
const again = await asService(`select public.photo_quarantined($1, $2) as ok`, [p1, `${owner}/one.jpg`]);
check('a repeat is a no-op', again.rows?.[0]?.ok === false);
const pending2 = await asService(`select photo_id from public.photos_pending_quarantine(10)`);
check('the moved photo leaves the pending list', pending2.rows?.length === 2 && !pending2.rows.some((r) => r.photo_id === p1));
const twice = await asService(`select public.photo_quarantined($1, $2) as ok`, [p1, `quarantine/${owner}/one.jpg`]);
check('the quarantine/ path itself is not moved again', twice.rows?.[0]?.ok === false);
const feedRow = await as(other, `select id from public.photos where id = $1`, [p1]);
check('a quarantined photo is not readable by other users', (feedRow.rows?.length ?? 0) === 0, JSON.stringify(feedRow));

// Nothing was deleted by any of this.
const counts = (await su(`select (select count(*)::int from public.photos) as photos, (select count(*)::int from storage.objects) as objects`)).rows[0];
check('no photo row and no storage object was removed', counts.photos === 4 && counts.objects === 3, JSON.stringify(counts));

// --- expiry skips while the mover is off or behind ---
await su(`update public.photos set deleted_at = now() - interval '3 hours' where id = $1`, [p2]);
await su(`update public.product_config set photo_quarantine_enabled = false`);
const offRun = (await su(`select private.run_stage_expiry(now()) as r`)).rows[0].r;
check('expiry stays off while the flag is off', offRun?.skipped === 'disabled', JSON.stringify(offRun));
await su(`update public.product_config set photo_quarantine_enabled = true, stage_expiry_enabled = true`);
const backlog = (await su(`select private.run_stage_expiry(now()) as r`)).rows[0].r;
check('expiry skips while soft-deleted photos wait over 1 hour (backlog)', backlog?.skipped === 'quarantine_backlog', JSON.stringify(backlog));
await asService(`select public.photo_quarantined($1, $2)`, [p2, `${owner}/two.jpg`]);
await asService(`select public.photo_quarantined($1, $2)`, [p3, `${other}/three.jpg`]);
const clear = (await su(`select private.run_stage_expiry(now()) as r`)).rows[0].r;
check('expiry runs again once the backlog is moved', clear?.skipped === undefined && 'expired' in clear, JSON.stringify(clear));
// The flag cannot be dropped to get around the check.
await su(`update public.product_config set stage_expiry_enabled = false`);
const offRun2 = (await su(`update public.product_config set photo_quarantine_enabled = false`));
check('the flag can be turned off once the expiry is off', !offRun2.error, offRun2.error || '');

// --- orphan list for the quarantine bucket (list only) ---
await su(`insert into storage.objects (bucket_id, name, owner, created_at) values ('quarantine', $1, $2, now() - interval '3 days'), ('quarantine', $3, $2, now() - interval '3 days')`, [`${owner}/gone.jpg`, owner, `${owner}/one.jpg`]);
const orphans = await asService(`select name from public.orphan_quarantine_objects()`);
check('orphan list: only a quarantine file with no row (the kept one and the young one are not listed)', orphans.rows?.length === 1 && orphans.rows[0].name === `${owner}/gone.jpg`, JSON.stringify(orphans));
const tiny = await asService(`select * from public.orphan_quarantine_objects(interval '1 minute')`);
check('orphan list refuses a threshold under 1 hour', (tiny.error || '').includes('orphan_threshold_too_small'));
const orphanUser = await as(owner, `select * from public.orphan_quarantine_objects()`);
check('orphan list is not callable by a client', (orphanUser.error || '').includes('permission denied'));

// --- account deletion (decision 41): rows cascade, soft-deleted rows included, no file is touched ---
const objectsBefore = (await su(`select bucket_id, count(*)::int as n from storage.objects group by 1 order by 1`)).rows;
await su(`delete from auth.users where id = $1`, [owner]);
const rowsLeft = (await su(`select count(*)::int as n from public.photos where owner_id = $1`, [owner])).rows[0].n;
check('purging the account removes its rows including the soft-deleted and quarantined ones', rowsLeft === 0, String(rowsLeft));
const objectsAfter = (await su(`select bucket_id, count(*)::int as n from storage.objects group by 1 order by 1`)).rows;
check('…but no file is removed from either bucket (documented gap; files become orphans)', JSON.stringify(objectsBefore) === JSON.stringify(objectsAfter), JSON.stringify(objectsAfter));
const orphanAfter = await asService(`select name from public.orphan_quarantine_objects()`);
check('the purged account quarantine files are then listed as orphans for the approval-gated sweep', orphanAfter.rows?.length === 2, JSON.stringify(orphanAfter.rows?.map((r) => r.name)));

done('QUARANTINE OK');
