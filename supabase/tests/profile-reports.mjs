// v7.7 bug 5: a person with no visible photo can be reported (profile report), and block + report
// writes both rows. Runs every migration in order through the social harness.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { setup } from './social-harness.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const { db, check, as, su, user, photo, done } = await setup();

const ada = await user('ada');
const bea = await user('bea');
const cat = await user('cat');
const dan = await user('dan', false);
const count = async (sql, params) => Number((await su(sql, params)).rows[0].n);

const profileReport = await as(ada, `insert into public.reports (reporter_id, reported_user_id, reason) values ($1, $2, 'spam')`, [ada, bea]);
check('a person with no photos can be reported', !profileReport.error, profileReport.error);
const stored = (await su(`select photo_id, reported_user_id, status from public.reports where reporter_id = $1`, [ada])).rows[0];
check('stored as an open profile report', stored && stored.photo_id === null && stored.reported_user_id === bea && stored.status === 'open', JSON.stringify(stored));

const again = await as(ada, `insert into public.reports (reporter_id, reported_user_id, reason) values ($1, $2, 'again')`, [ada, bea]);
check('one profile report per reporter and person', /duplicate key|reports_one_per_person/.test(again.error ?? ''), again.error);

const self = await as(ada, `insert into public.reports (reporter_id, reported_user_id, reason) values ($1, $1, 'me')`, [ada]);
check('no self-report', /report_self/.test(self.error ?? ''), self.error);
const none = await as(ada, `insert into public.reports (reporter_id, reason) values ($1, 'nothing')`, [ada]);
check('a report needs a photo or a person', /report_target_missing|reports_has_target/.test(none.error ?? ''), none.error);
const ghost = await as(ada, `insert into public.reports (reporter_id, reported_user_id, reason) values ($1, gen_random_uuid(), 'x')`, [ada]);
check('an unknown person is refused', Boolean(ghost.error), ghost.error);
const forged = await as(ada, `insert into public.reports (reporter_id, reported_user_id, reason) values ($1, $2, 'x')`, [cat, bea]);
check('cannot report in someone else\'s name', /report_reporter_mismatch|row-level security/.test(forged.error ?? ''), forged.error);
const unverified = await as(dan, `insert into public.reports (reporter_id, reported_user_id, reason) values ($1, $2, 'x')`, [dan, bea]);
check('e-mail must be verified, as for photo reports', /email_unverified/.test(unverified.error ?? ''), unverified.error);

// Block + report on a profile: block first, then the profile report still lands as open.
const blocked = await as(cat, `insert into public.blocks (blocker_id, blocked_id) values ($1, $2)`, [cat, bea]);
check('cat blocks bea', !blocked.error, blocked.error);
const afterBlock = await as(cat, `insert into public.reports (reporter_id, reported_user_id, reason) values ($1, $2, 'harassment')`, [cat, bea]);
check('block + report: the report is still written after the block', !afterBlock.error, afterBlock.error);
check('and it is open (the reporter blocked them, not the other way)', (await su(`select status from public.reports where reporter_id = $1`, [cat])).rows[0]?.status === 'open');

// Reported person blocked the reporter: stored quietly as dismissed, like photo reports.
await as(bea, `insert into public.blocks (blocker_id, blocked_id) values ($1, $2)`, [bea, ada]);
const eve = await user('eve');
await as(eve, `insert into public.blocks (blocker_id, blocked_id) values ($1, $2)`, [eve, ada]);
const quiet = await as(ada, `insert into public.reports (reporter_id, reported_user_id, reason) values ($1, $2, 'x')`, [ada, eve]);
check('reported by someone they blocked: no error, stored as dismissed', !quiet.error && (await su(`select status from public.reports where reporter_id = $1 and reported_user_id = $2`, [ada, eve])).rows[0]?.status === 'dismissed', quiet.error);

// Photo reports are unchanged, and a photo report ignores any reported_user_id sent with it.
const pic = await photo(eve, 'p1');
const photoReport = await as(cat, `insert into public.reports (reporter_id, photo_id, reported_user_id, reason) values ($1, $2, $3, 'x')`, [cat, pic, bea]);
check('photo reports still work', !photoReport.error, photoReport.error);
check('a photo report keeps no reported_user_id', (await su(`select reported_user_id from public.reports where photo_id = $1`, [pic])).rows[0]?.reported_user_id === null);
const dupPhoto = await as(cat, `insert into public.reports (reporter_id, photo_id, reason) values ($1, $2, 'x')`, [cat, pic]);
check('photo reports stay one per photo', /duplicate key|reports_one_per_photo/.test(dupPhoto.error ?? ''), dupPhoto.error);

const read = await as(ada, `select count(*)::int as n from public.reports`);
check('only admins can read reports', read.error || Number(read.rows[0].n) === 0, read.error);

const downSql = fs.readFileSync(path.join(here, '..', 'rollback', '20261217150000_profile_reports.down.sql'), 'utf8');
const before = await count(`select count(*)::int as n from public.reports where photo_id is null`);
let refused = '';
try {
  await db.exec(downSql);
} catch (error) {
  refused = error instanceof Error ? error.message : String(error);
  await db.exec('rollback');
}
check('L-37: without the force the rollback refuses while profile reports exist', /profile_reports_exist/.test(refused), refused);
check('L-37: and nothing was deleted or dropped', (await count(`select count(*)::int as n from public.reports where photo_id is null`)) === before && before > 0);
await db.exec(`begin; set local wipe.rollback_force = 'on';\n` + downSql);
const leaked = (await su(`select coalesce(current_setting('wipe.rollback_force', true), '') as v`)).rows[0].v;
check('L-37: the force does not outlive the rollback', leaked !== 'on', leaked);
check('rollback removes profile-only reports', (await count(`select count(*)::int as n from public.reports where photo_id is null`)) === 0);
check('and keeps photo reports', (await count(`select count(*)::int as n from public.reports where photo_id = $1`, [pic])) === 1);
const col = await su(`select count(*)::int as n from information_schema.columns where table_schema='public' and table_name='reports' and column_name='reported_user_id'`);
check('and drops the column', Number(col.rows[0].n) === 0);
const backToPhoto = await as(ada, `insert into public.reports (reporter_id, reason) values ($1, 'x')`, [ada]);
check('photo_id is required again', Boolean(backToPhoto.error), backToPhoto.error);
await db.exec(fs.readFileSync(path.join(here, '..', 'migrations', '20261217150000_profile_reports.sql'), 'utf8'));
const reapplied = await as(cat, `insert into public.reports (reporter_id, reported_user_id, reason) values ($1, $2, 'x')`, [cat, eve]);
check('re-applies cleanly', !reapplied.error, reapplied.error);
await su(`delete from public.reports where photo_id is null`);
await db.exec(downSql);
check('L-37: with no profile-only reports it runs without the force', (await su(`select count(*)::int as n from information_schema.columns where table_schema='public' and table_name='reports' and column_name='reported_user_id'`)).rows[0].n === 0);
await db.exec(fs.readFileSync(path.join(here, '..', 'migrations', '20261217150000_profile_reports.sql'), 'utf8'));

done('PROFILE REPORTS OK');
