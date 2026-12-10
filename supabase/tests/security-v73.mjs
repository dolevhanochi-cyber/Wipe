// מגן v7.3 findings L-17, L-18, I-1 (20261212110000_v73_security_fixes.sql).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setup } from './social-harness.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { db, check, as, su, user, photo, done } = await setup();

// A definer path that runs with a user JWT, like an admin RPC or the stage job called by a user.
await db.exec(`reset role;
  create function public.test_promote(target uuid) returns void
  language sql security definer set search_path = '' as $$
    update public.photos set stage = 'silver' where id = target;
  $$;
  grant execute on function public.test_promote(uuid) to authenticated;
  create function public.test_forge_unlock(target uuid) returns void
  language plpgsql security definer set search_path = '' as $$
  begin
    perform pg_catalog.set_config('wipe.wow_unlock_writer', 'on', true);
    update public.profiles set wow_unlocked_at = now() where id = target;
  end $$;
  grant execute on function public.test_forge_unlock(uuid) to authenticated;
  create function public.test_bump(target uuid) returns void
  language sql security definer set search_path = '' as $$
    update public.photos set wow_count = wow_count + 10 where id = target;
  $$;
  grant execute on function public.test_bump(uuid) to authenticated;
  create function public.test_bin(target uuid) returns void
  language sql security definer set search_path = '' as $$
    update public.photos set bin_entered_at = now(), bin_ends_at = now() + interval '1 hour' where id = target;
  $$;
  grant execute on function public.test_bin(uuid) to authenticated;
`);

const owner = await user('owner_s');
const admin = await user('admin_s');
const giver = await user('giver_s');
const reactor = await user('reactor_s');
const p1 = await photo(owner, 'p1');

// L-17
const promoted = await as(admin, `select public.test_promote($1)`, [p1]);
check('L-17: a stage change under a user JWT runs', !promoted.error, promoted.error || '');
const unlocked = await su(`select wow_unlocked_at from public.profiles where id = $1`, [owner]);
check('L-17: the unlock is kept (not cancelled by the lock trigger)', unlocked.rows[0].wow_unlocked_at !== null);
const notice = await su(`select count(*)::int as n from public.owner_notices where owner_id = $1 and kind = 'wow_unlocked'`, [owner]);
check('L-17: and the wow_unlocked notice matches it', notice.rows[0].n === 1);
const self = await as(giver, `update public.profiles set wow_unlocked_at = now() where id = $1`, [giver]);
const selfRow = await su(`select wow_unlocked_at from public.profiles where id = $1`, [giver]);
check('L-17: a user still cannot unlock themselves', selfRow.rows[0].wow_unlocked_at === null, self.error || 'reset by trigger');
const forged = await as(giver, `select public.test_forge_unlock($1)`, [giver]);
const forgedRow = await su(`select wow_unlocked_at from public.profiles where id = $1`, [giver]);
check('L-17: the flag alone is not enough outside the nested trigger', forgedRow.rows[0].wow_unlocked_at === null, forged.error || '');

// I-1 guard
const bump = await as(admin, `select public.test_bump($1)`, [p1]);
check('I-1: wow_count cannot be changed under a JWT outside give_wow', (bump.error || '').includes('photo_counters_protected'), bump.error || '');
const bin = await as(admin, `select public.test_bin($1)`, [p1]);
check('I-1: bin_* cannot be changed under a JWT outside the job', (bin.error || '').includes('photo_counters_protected'), bin.error || '');
const suBump = await su(`update public.photos set reaction_counts = '{"1":0}' where id = $1`, [p1]);
check('I-1: the owner role without a JWT (migration, cron job) may', !suBump.error, suBump.error || '');
await su(`update public.photos set reaction_counts = '{}' where id = $1`, [p1]);

await su(`update public.profiles set wow_unlocked_at = now() where id in ($1, $2)`, [giver, reactor]);
const wow = await as(giver, `select * from public.give_wow($1)`, [p1]);
check('I-1: give_wow still writes wow_count', !wow.error && wow.rows[0].wow_count === 1, wow.error || '');
const react = await as(reactor, `select * from public.set_reaction($1, 2::smallint)`, [p1]);
check('I-1: set_reaction still writes reaction_counts', !react.error && react.rows[0].reaction_counts['2'] === 1, react.error || '');
const react2 = await as(giver, `select * from public.set_reaction($1, 2::smallint)`, [p1]);
check('(second reaction)', !react2.error, react2.error || '');

// L-18: deleting the giver's account (cascade) keeps counts in step.
await su(`delete from auth.users where id = $1`, [reactor]);
const afterReactor = await su(`select reaction_counts from public.photos where id = $1`, [p1]);
check('L-18: a deleted reactor leaves reaction_counts', afterReactor.rows[0].reaction_counts['2'] === 1, JSON.stringify(afterReactor.rows));
const g2 = await user('giver_t');
await su(`update public.profiles set wow_unlocked_at = now() where id = $1`, [g2]);
await as(g2, `select * from public.give_wow($1)`, [p1]);
await su(`delete from auth.users where id = $1`, [g2]);
const afterGiver = await su(`select wow_count from public.photos where id = $1`, [p1]);
check('L-18: a deleted giver leaves wow_count', afterGiver.rows[0].wow_count === 1, JSON.stringify(afterGiver.rows));

// L-18: bin wows go down with the wow.
const p2 = await photo(owner, 'p2');
await su(`update public.photos set bin_entered_at = now(), bin_ends_at = now() + interval '48 hours' where id = $1`, [p2]);
const g3 = await user('giver_u');
await su(`update public.profiles set wow_unlocked_at = now() where id = $1`, [g3]);
await as(g3, `select * from public.give_wow($1)`, [p2]);
await su(`delete from auth.users where id = $1`, [g3]);
const binRow = await su(`select p.wow_count, h.bin_wows from public.photos p join public.photo_private h on h.photo_id = p.id where p.id = $1`, [p2]);
check('L-18: bin_wows and wow_count go down too', binRow.rows[0].bin_wows === 0 && binRow.rows[0].wow_count === 0, JSON.stringify(binRow.rows));

// L-18: a deleted photo does not give the giver the wow back.
const before = await as(giver, `select * from public.wow_status()`);
const p3 = await photo(owner, 'p3');
await as(giver, `select * from public.give_wow($1)`, [p3]);
const mid = await as(giver, `select * from public.wow_status()`);
await su(`delete from public.photos where id = $1`, [p3]);
const afterDelete = await as(giver, `select * from public.wow_status()`);
const left = (r) => JSON.stringify(r.rows?.[0] ?? r);
check('L-18: a wow on a deleted photo still counts today', JSON.stringify(mid.rows[0]) === JSON.stringify(afterDelete.rows[0]) && left(before) !== left(mid), `${left(before)} ${left(mid)} ${left(afterDelete)}`);
const spent = await as(giver, `select * from private.wow_spent`);
check('L-18: private.wow_spent is not readable by clients', (spent.error || '').includes('permission denied'), spent.error || '');

// I-1: the v7.3 rollbacks stop while wows / reactions rows exist.
const run = async (file, prefix = '') => {
  try {
    await db.exec(prefix + fs.readFileSync(path.join(root, 'rollback', file), 'utf8'));
    return null;
  } catch (error) {
    await db.exec('rollback');
    return error instanceof Error ? error.message : String(error);
  }
};
await su(`delete from public.owner_notices`);
const migrations = fs.readdirSync(path.join(root, 'rollback')).filter((n) => n.endsWith('.sql')).sort().reverse();
for (const file of migrations) {
  if (file < '20261212') break;
  // v7.5 and later rollbacks guard their own data (tested in their suites); force them here so
  // this suite reaches the v7.3 rollbacks it checks.
  const later = file > '20261212110000';
  // L-24: the force is transaction-local (set local), never session-level.
  const err = await run(file, later ? `begin; set local wipe.rollback_force = 'on';\n` : '');
  check(`(rollback ${file})`, err === null, err || '');
  if (later) {
    const leaked = (await su(`select coalesce(current_setting('wipe.rollback_force', true), '') as v`)).rows[0].v;
    check(`L-24: ${file} leaves no rollback force in the session`, leaked === '' || leaked === 'off', leaked);
  }
}
await su(`update public.photos set bin_entered_at = null, bin_ends_at = null`);
check('(bin rollback)', (await run('20261211140000_recycle_bin.down.sql')) === null);
const reactionsStop = await run('20261211130000_reactions.down.sql');
check('I-1: reactions rollback stops while reactions exist', (reactionsStop || '').includes('reactions_remain'), reactionsStop || 'ran');
await su(`delete from public.reactions`);
check('(reactions rollback once empty)', (await run('20261211130000_reactions.down.sql')) === null);
const wowStop = await run('20261211120000_wow.down.sql');
check('I-1: wow rollback stops while wows exist', (wowStop || '').includes('wows_remain'), wowStop || 'ran');

done('SECURITY V73 OK');
