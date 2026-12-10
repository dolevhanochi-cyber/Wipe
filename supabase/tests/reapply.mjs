// QA round 21 (b) and (c): after a forced rollback, re-applying the migration keeps the kept notices
// and the locked thresholds. Nothing is deleted.
import fs from 'node:fs';
import path from 'node:path';
import { setup } from './social-harness.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const { db, check, as, su, user, photo, done } = await setup();
const run = async (dir, name, force) => {
  try {
    await db.exec((force ? `begin; set local wipe.rollback_force = 'on';\n` : '') + fs.readFileSync(path.join(root, dir, name), 'utf8'));
    return 'ok';
  } catch (error) {
    await db.exec('rollback');
    return error instanceof Error ? error.message : String(error);
  }
};
const down = (n, force = true) => run('rollback', `${n}.down.sql`, force);
const up = (n) => run('migrations', `${n}.sql`, false);
const newer = ['20261213120000_bin_job_together', '20261213110000_photo_quarantine', '20261212150000_weekly_stars', '20261212140000_stage_expiry'];

const o = await user('reapply_owner');
const p1 = await photo(o, 'one');
const p2 = await photo(o, 'two');
await su(`insert into public.owner_notices (owner_id, photo_id, kind) values ($1,$2,'bin_entered'),($1,$2,'bin_deleted')`, [o, p1]);
// give p1 a locked value that is not the maximum, p2 none
await su(`update public.photo_private set thresholds = '{"s":20,"b":6,"r":3,"gold":60,"star":200,"m":5}' where photo_id = $1`, [p1]);
const before = (await su(`select thresholds from public.photo_private where photo_id = $1`, [p1])).rows[0].thresholds;
const p2before = (await su(`select thresholds from public.photo_private where photo_id = $1`, [p2])).rows[0].thresholds;
const notices = async () => (await su(`select kind from public.owner_notices order by kind`)).rows.map((r) => r.kind).join(',');

// Roll back everything newer than 120, forced, newest first.
for (const n of newer) check(`down ${n}`, (await down(n)) === 'ok');
check('down 130 (forced, keeps the stage notices)', (await down('20261212130000_stage_job')) === 'ok');
const kept = await notices();
check('(b) the notices are still there after the forced rollbacks', kept === 'bin_deleted,bin_entered', kept);

// (b) re-apply 130
check('(b) re-applying 130 succeeds although older-kind notices from a later migration remain', (await up('20261212130000_stage_job')) === 'ok');
check('(b) no notice was deleted', (await notices()) === 'bin_deleted,bin_entered', await notices());
const valid = (await su(`select convalidated from pg_constraint where conname = 'owner_notices_kind_known' and conrelid = 'public.owner_notices'::regclass`)).rows[0];
check('(b) the check is NOT VALID only while it has to be', valid && valid.convalidated === false, JSON.stringify(valid));
const badInsert = await su(`insert into public.owner_notices (owner_id, photo_id, kind) values ($1, $2, 'nonsense')`, [o, p1]);
check('(b) a new notice of an unknown kind is still refused (NOT VALID checks new rows)', Boolean(badInsert.error), badInsert.error || 'inserted');
// expiry migration re-apply: its list holds every kind, so it validates
check('re-applying 140 succeeds', (await up('20261212140000_stage_expiry')) === 'ok');
const valid2 = (await su(`select convalidated from pg_constraint where conname = 'owner_notices_kind_known' and conrelid = 'public.owner_notices'::regclass`)).rows[0];
check('140 validates the check when no foreign kind remains', valid2 && valid2.convalidated === true, JSON.stringify(valid2));

// (c) thresholds: roll back 150, 140, 130 then 120 forced
for (const n of ['20261212150000_weekly_stars', '20261212140000_stage_expiry', '20261212130000_stage_job']) check(`down ${n}`, (await down(n)) === 'ok');
check('down 120 forced', (await down('20261212120000_adjustable_thresholds')) === 'ok');
const backup = (await su(`select thresholds from public.locked_thresholds_backup where photo_id = $1`, [p1])).rows;
check('(c) the rollback saved the locked thresholds in the backup', backup.length === 1 && backup[0].thresholds.s === 20, JSON.stringify(backup));
const priv = (await su(`select has_table_privilege('authenticated', 'public.locked_thresholds_backup', 'select') as a, has_table_privilege('anon', 'public.locked_thresholds_backup', 'select') as b`)).rows[0];
check('(c) clients cannot read the backup', priv.a === false && priv.b === false, JSON.stringify(priv));
const rls = (await su(`select c.relrowsecurity as on_, c.relforcerowsecurity as forced, (select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'locked_thresholds_backup') as policies from pg_class c where c.oid = 'public.locked_thresholds_backup'::regclass`)).rows[0];
check('(L-28) the backup table has RLS enabled AND forced, and no policy', rls.on_ === true && rls.forced === true && rls.policies === 0, JSON.stringify(rls));
const seen = await as(o, `select count(*)::int as n from public.locked_thresholds_backup`);
check('(L-28) an authenticated user cannot read the backup', Boolean(seen.error) || seen.rows?.[0]?.n === 0, JSON.stringify(seen));
const seenAnon = await as(null, `select count(*)::int as n from public.locked_thresholds_backup`);
check('(L-28) anon cannot read the backup', Boolean(seenAnon.error) || seenAnon.rows?.[0]?.n === 0, JSON.stringify(seenAnon));
check('(c) re-applying 120 succeeds', (await up('20261212120000_adjustable_thresholds')) === 'ok');
const after = (await su(`select thresholds from public.photo_private where photo_id = $1`, [p1])).rows[0].thresholds;
check('(c) the locked thresholds are restored, not reset to the maxima', JSON.stringify(after) === JSON.stringify(before), JSON.stringify(after));
const p2t = (await su(`select thresholds from public.photo_private where photo_id = $1`, [p2])).rows[0].thresholds;
check('(c) the other photo keeps exactly the thresholds it had before the rollback', JSON.stringify(p2t) === JSON.stringify(p2before), JSON.stringify(p2t));
check('(c) the backup table is gone after the restore', (await su(`select to_regclass('public.locked_thresholds_backup') as t`)).rows[0].t === null);

done('REAPPLY OK');
