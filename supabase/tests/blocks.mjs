import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const db = new PGlite();
let fails = 0;
const check = (name, cond, detail = '') => {
  if (!cond) fails += 1;
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
};

await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text,
    raw_user_meta_data jsonb,
    email_confirmed_at timestamptz
  );
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant usage on schema auth to anon, authenticated, service_role;
  create schema storage;
  create table storage.buckets (
    id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name text, owner uuid, unique (bucket_id, name)
  );
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language plpgsql as $$
  declare parts text[];
  begin
    parts := string_to_array(name, '/');
    return parts[1:array_length(parts, 1) - 1];
  end $$;
  grant usage on schema storage to anon, authenticated, service_role;
  grant all on storage.objects to anon, authenticated, service_role;
  grant usage on schema public to anon, authenticated, service_role;
  create function storage.protect_delete()
  returns trigger
  language plpgsql
  as $$
  begin
    raise exception 'protect_buckets_delete';
  end
  $$;
  create trigger protect_buckets_delete
    before delete on storage.buckets
    for each statement
    execute function storage.protect_delete();
`);

for (const name of fs.readdirSync(path.join(root, 'migrations')).filter((n) => n.endsWith('.sql')).sort()) {
  await db.exec(fs.readFileSync(path.join(root, 'migrations', name), 'utf8'));
}
await db.exec(fs.readFileSync(path.join(root, 'migrations', '20261205200000_blocks.sql'), 'utf8'));
console.log('REAPPLY 200000');

async function asRole(role, uid, sql, params) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ''}', false); set role ${role}`);
  try {
    const result = await db.query(sql, params);
    await db.exec('reset role');
    return { rows: result.rows };
  } catch (error) {
    await db.exec('reset role');
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

async function user(email, username, confirmed = true) {
  const inserted = await db.query(
    `insert into auth.users (email, raw_user_meta_data, email_confirmed_at)
     values ($1, $2::jsonb, $3) returning id`,
    [email, JSON.stringify({ username, age_confirmed_16: 'true' }), confirmed ? new Date().toISOString() : null],
  );
  return inserted.rows[0].id;
}

async function photo(ownerId, name) {
  const inserted = await asRole(
    'authenticated',
    ownerId,
    `insert into public.photos (owner_id, storage_path) values ($1, $2) returning id`,
    [ownerId, `${ownerId}/${name}.jpg`],
  );
  if (inserted.error) throw new Error(inserted.error);
  return inserted.rows[0].id;
}

const alpha = await user('a@x.co', 'alpha_a');
const beta = await user('b@x.co', 'beta_b');
const third = await user('c@x.co', 'third_c');
const fresh = await user('fresh@x.co', 'fresh_d', false);
const photoA = await photo(alpha, 'a1');
const photoB = await photo(beta, 'b1');
const photoC = await photo(third, 'c1');
await db.query(`update public.photos set likes_count = 7 where id = $1`, [photoC]);

const blocked = await asRole(
  'authenticated',
  alpha,
  `insert into public.blocks (blocker_id, blocked_id) values ($1, $2)`,
  [alpha, beta],
);
check('a block is stored', !blocked.error, blocked.error || '');
const again = await asRole(
  'authenticated',
  alpha,
  `insert into public.blocks (blocker_id, blocked_id) values ($1, $2)`,
  [alpha, beta],
);
const pairCount = await db.query(`select count(*)::int as n from public.blocks where blocker_id = $1`, [alpha]);
check('a second block of the same person is quiet', !again.error && pairCount.rows[0].n === 1, again.error || String(pairCount.rows[0].n));

const self = await asRole(
  'authenticated',
  alpha,
  `insert into public.blocks (blocker_id, blocked_id) values ($1, $1)`,
  [alpha],
);
check('you cannot block yourself', Boolean(self.error) && self.error.includes('block_self'), self.error || 'inserted');

const unseenByA = await asRole('authenticated', alpha, `select id from public.photos where id = $1`, [photoB]);
const unseenByB = await asRole('authenticated', beta, `select id from public.photos where id = $1`, [photoA]);
const seenByC = await asRole('authenticated', third, `select id from public.photos where id = $1`, [photoB]);
check('the blocker does not see the other photos', !unseenByA.error && unseenByA.rows.length === 0, unseenByA.error || '');
check('the blocked person does not see the blocker photos', !unseenByB.error && unseenByB.rows.length === 0, unseenByB.error || '');
check('a third person still sees the photo', !seenByC.error && seenByC.rows.length === 1, seenByC.error || '');

const likes = await db.query(`select likes_count from public.photos where id = $1`, [photoC]);
check('a third photo keeps its like count', likes.rows[0].likes_count === 7, String(likes.rows[0].likes_count));

const boardA = await asRole('authenticated', alpha, `select photo_id from public.weekly_photo_board(20)`);
check(
  'the weekly board hides the blocked photo',
  !boardA.error && !boardA.rows.some((row) => row.photo_id === photoB),
  boardA.error || '',
);

const blocksForB = await asRole('authenticated', beta, `select blocker_id from public.blocks`);
check('the blocked person cannot read the block row', !blocksForB.error && blocksForB.rows.length === 0, blocksForB.error || String(blocksForB.rows.length));
const blocksForA = await asRole('authenticated', alpha, `select blocked_id from public.blocks`);
check('the blocker can read their own row', !blocksForA.error && blocksForA.rows.length === 1, blocksForA.error || '');

const profileOfA = await asRole('authenticated', beta, `select id from public.profiles where id = $1`, [alpha]);
check('the blocked person cannot open the blocker profile', !profileOfA.error && profileOfA.rows.length === 0, profileOfA.error || '');
const peer = await asRole('authenticated', alpha, `select username from public.block_peer($1)`, [beta]);
check('the blocker can still read the name for the list', !peer.error && peer.rows[0]?.username === 'beta_b', peer.error || JSON.stringify(peer.rows));

const pending = await asRole('authenticated', beta, `select public.request_account_deletion()`);
const listed = await asRole(
  'authenticated',
  alpha,
  `select blocked_id, username, display_name, avatar_url from public.my_block_list()`,
);
const hiddenName = listed.rows?.find((row) => row.blocked_id === beta);
check(
  'a pending account shows no name or avatar in the block list',
  !pending.error &&
    !listed.error &&
    hiddenName &&
    hiddenName.username === null &&
    hiddenName.display_name === null &&
    hiddenName.avatar_url === null,
  pending.error || listed.error || JSON.stringify(hiddenName),
);
const stillThere = await asRole(
  'authenticated',
  alpha,
  `delete from public.blocks where blocker_id = $1 and blocked_id = $2`,
  [alpha, beta],
);
check('unblock still works when the account is pending', !stillThere.error, stillThere.error || '');
await asRole(
  'authenticated',
  alpha,
  `insert into public.blocks (blocker_id, blocked_id) values ($1, $2)`,
  [alpha, beta],
);
await asRole('authenticated', beta, `select public.restore_pending_deletion()`);

const vote = await asRole(
  'authenticated',
  beta,
  `insert into public.votes (photo_id, user_id, value) values ($1, $2, 'like')`,
  [photoA, beta],
);
check('a blocked person cannot vote', Boolean(vote.error) && vote.error.includes('photo_unavailable'), vote.error || 'inserted');

const reportBack = await asRole(
  'authenticated',
  beta,
  `insert into public.reports (reporter_id, photo_id, reason) values ($1, $2, 'spam')`,
  [beta, photoA],
);
const storedBack = await db.query(
  `select status from public.reports where reporter_id = $1 and photo_id = $2`,
  [beta, photoA],
);
check(
  'a blocked reporter is stored as dismissed and gets no error',
  !reportBack.error && storedBack.rows.length === 1 && storedBack.rows[0].status === 'dismissed',
  reportBack.error || JSON.stringify(storedBack.rows),
);
const duplicateBlocked = await asRole(
  'authenticated',
  beta,
  `insert into public.reports (reporter_id, photo_id, reason) values ($1, $2, 'spam')`,
  [beta, photoA],
);
const reportForward = await asRole(
  'authenticated',
  alpha,
  `insert into public.reports (reporter_id, photo_id, reason) values ($1, $2, 'spam')`,
  [alpha, photoB],
);
check('the blocker can still report that person', !reportForward.error, reportForward.error || '');
const duplicateOpen = await asRole(
  'authenticated',
  alpha,
  `insert into public.reports (reporter_id, photo_id, reason) values ($1, $2, 'again')`,
  [alpha, photoB],
);
check(
  'a second report errors the same way for a dismissed row and an open row',
  Boolean(duplicateBlocked.error) &&
    Boolean(duplicateOpen.error) &&
    duplicateBlocked.error.includes('reports_one_per_photo') &&
    duplicateOpen.error.includes('reports_one_per_photo'),
  `${duplicateBlocked.error || 'inserted'} | ${duplicateOpen.error || 'inserted'}`,
);

const aged = [];
for (let i = 0; i < 4; i += 1) aged.push(await user(`age${i}@x.co`, `aged_${i}`));
await db.query(
  `update public.profiles set created_at = now() - interval '3 days' where id = any($1::uuid[])`,
  [aged],
);
const agedReport = async (index) =>
  asRole(
    'authenticated',
    aged[index],
    `insert into public.reports (reporter_id, photo_id, reason) values ($1, $2, 'spam')`,
    [aged[index], photoC],
  );
check('an older account can report', !(await agedReport(0)).error, '');
await asRole(
  'authenticated',
  third,
  `insert into public.blocks (blocker_id, blocked_id) values ($1, $2)`,
  [third, aged[0]],
);
check('a second older report is stored', !(await agedReport(1)).error, '');
check('a third older report is stored', !(await agedReport(2)).error, '');
const hiddenEarly = await db.query(`select hidden_at from public.photos where id = $1`, [photoC]);
check(
  'a report from someone the owner blocked does not count toward hiding',
  hiddenEarly.rows[0].hidden_at === null,
  String(hiddenEarly.rows[0].hidden_at),
);
check('a fourth unblocked report is stored', !(await agedReport(3)).error, '');
const hiddenLate = await db.query(`select hidden_at is not null as hidden from public.photos where id = $1`, [photoC]);
check(
  'three reports from people the owner has not blocked still hide the photo',
  hiddenLate.rows[0].hidden === true,
  String(hiddenLate.rows[0].hidden),
);

const unverified = await asRole(
  'authenticated',
  fresh,
  `insert into public.blocks (blocker_id, blocked_id) values ($1, $2)`,
  [fresh, third],
);
check('an unverified email cannot block', Boolean(unverified.error) && unverified.error.includes('email_unverified'), unverified.error || 'inserted');

const targets = [];
for (let i = 0; i < 21; i += 1) targets.push(await user(`t${i}@x.co`, `target_${i}`));
await db.query(`delete from public.blocks where blocker_id = $1`, [alpha]);
for (let i = 0; i < 10; i += 1) {
  const row = await asRole(
    'authenticated',
    alpha,
    `insert into public.blocks (blocker_id, blocked_id) values ($1, $2)`,
    [alpha, targets[i]],
  );
  check(`burst block ${i + 1}`, !row.error, row.error || '');
}
const burst = await asRole(
  'authenticated',
  alpha,
  `insert into public.blocks (blocker_id, blocked_id) values ($1, $2)`,
  [alpha, targets[10]],
);
check('the 11th block in ten minutes is rejected', Boolean(burst.error) && burst.error.includes('block_burst_limit'), burst.error || 'inserted');

await db.query(`delete from public.blocks where blocker_id = $1`, [alpha]);
await db.query(`alter table public.blocks disable trigger blocks_before_insert`);
for (let i = 0; i < 20; i += 1) {
  await db.query(
    `insert into public.blocks (blocker_id, blocked_id, created_at)
     values ($1, $2, now() - interval '30 minutes')`,
    [alpha, targets[i]],
  );
}
await db.query(`alter table public.blocks enable trigger blocks_before_insert`);
const daily = await asRole(
  'authenticated',
  alpha,
  `insert into public.blocks (blocker_id, blocked_id) values ($1, $2)`,
  [alpha, targets[20]],
);
check('the 21st block in a day is rejected', Boolean(daily.error) && daily.error.includes('block_daily_limit'), daily.error || 'inserted');
const beforeRepeat = await db.query(`select count(*)::int as n from public.blocks where blocker_id = $1`, [alpha]);
const repeat = await asRole(
  'authenticated',
  alpha,
  `insert into public.blocks (blocker_id, blocked_id) values ($1, $2)`,
  [alpha, targets[0]],
);
const afterRepeat = await db.query(`select count(*)::int as n from public.blocks where blocker_id = $1`, [alpha]);
check(
  'a repeat block at the limit is a quiet no-op',
  !repeat.error && afterRepeat.rows[0].n === beforeRepeat.rows[0].n,
  repeat.error || `${beforeRepeat.rows[0].n} -> ${afterRepeat.rows[0].n}`,
);
await asRole('authenticated', alpha, `delete from public.blocks where blocker_id = $1 and blocked_id = $2`, [alpha, targets[0]]);
const afterUndo = await asRole(
  'authenticated',
  alpha,
  `insert into public.blocks (blocker_id, blocked_id) values ($1, $2)`,
  [alpha, targets[20]],
);
check('undo frees the daily slot', !afterUndo.error, afterUndo.error || '');

const adminWrites = await db.query(
  `select count(*)::int as n
   from pg_proc p
   join pg_namespace n on n.oid = p.pronamespace
   join pg_language l on l.oid = p.prolang
   where n.nspname = 'public'
     and p.prokind = 'f'
     and l.lanname in ('sql', 'plpgsql')
     and p.proname <> 'blocks_before_insert'
     and pg_get_functiondef(p.oid) ilike '%insert into public.blocks%'`,
);
check('no admin function writes a user block', adminWrites.rows[0].n === 0, String(adminWrites.rows[0].n));

const publicPair = await db.query(`select to_regprocedure('public.is_blocked_pair(uuid,uuid)') as fn`);
check('public.is_blocked_pair does not exist', publicPair.rows[0].fn === null, String(publicPair.rows[0].fn));
const exposed = await db.query(
  `select count(*)::int as n
   from pg_proc p
   join pg_namespace n on n.oid = p.pronamespace
   where p.proname = 'is_blocked_pair'
     and n.nspname = any (array['public', 'graphql_public'])`,
);
check('PostgREST exposed schemas cannot reach is_blocked_pair', exposed.rows[0].n === 0, String(exposed.rows[0].n));
const sample = await db.query(`select blocker_id, blocked_id from public.blocks limit 1`);
const hiddenPair = await asRole(
  'anon',
  null,
  `select private.is_blocked_pair($1::uuid, $2::uuid) as blocked`,
  [sample.rows[0].blocker_id, sample.rows[0].blocked_id],
);
check(
  'policies can still call the private helper',
  !hiddenPair.error && hiddenPair.rows?.[0]?.blocked === true,
  hiddenPair.error || JSON.stringify(hiddenPair.rows),
);

const quotaOwner = await user('quota-owner@x.co', 'quota_owner');
const quotaOpen = await user('quota-open@x.co', 'quota_open');
const quotaBlocked = await user('quota-block@x.co', 'quota_block');
const blockQuota = await asRole(
  'authenticated',
  quotaOwner,
  `insert into public.blocks (blocker_id, blocked_id) values ($1, $2)`,
  [quotaOwner, quotaBlocked],
);
check('the quota owner can block', !blockQuota.error, blockQuota.error || '');
await db.query(`update public.product_config set max_live_photos = 30, uploads_per_day = 30`);
const quotaPhotos = [];
for (let i = 0; i < 6; i += 1) quotaPhotos.push(await photo(quotaOwner, `q${i}`));
let openFiled = 0;
let dismissedFiled = 0;
for (let i = 0; i < 5; i += 1) {
  const openRow = await asRole(
    'authenticated',
    quotaOpen,
    `insert into public.reports (reporter_id, photo_id, reason) values ($1, $2, 'spam')`,
    [quotaOpen, quotaPhotos[i]],
  );
  const dismissedRow = await asRole(
    'authenticated',
    quotaBlocked,
    `insert into public.reports (reporter_id, photo_id, reason) values ($1, $2, 'spam')`,
    [quotaBlocked, quotaPhotos[i]],
  );
  if (!openRow.error) openFiled += 1;
  if (!dismissedRow.error) dismissedFiled += 1;
}
const openLimit = await asRole(
  'authenticated',
  quotaOpen,
  `insert into public.reports (reporter_id, photo_id, reason) values ($1, $2, 'spam')`,
  [quotaOpen, quotaPhotos[5]],
);
const dismissedLimit = await asRole(
  'authenticated',
  quotaBlocked,
  `insert into public.reports (reporter_id, photo_id, reason) values ($1, $2, 'spam')`,
  [quotaBlocked, quotaPhotos[5]],
);
check(
  'an open report and a dismissed report hit the same hourly quota',
  openFiled === 5 &&
    dismissedFiled === 5 &&
    Boolean(openLimit.error) &&
    openLimit.error.includes('report_hourly_limit') &&
    Boolean(dismissedLimit.error) &&
    dismissedLimit.error.includes('report_hourly_limit'),
  `open ${openFiled} ${openLimit.error || 'ok'} dismissed ${dismissedFiled} ${dismissedLimit.error || 'ok'}`,
);

const hideOwner = await user('hide-owner@x.co', 'hide_owner');
const hideReporters = [];
for (let i = 0; i < 3; i += 1) hideReporters.push(await user(`hide${i}@x.co`, `hide_r${i}`));
const hidePhoto = await photo(hideOwner, 'hide1');
for (const reporter of hideReporters.slice(0, 2)) {
  const filed = await asRole(
    'authenticated',
    reporter,
    `insert into public.reports (reporter_id, photo_id, reason) values ($1, $2, 'spam')`,
    [reporter, hidePhoto],
  );
  if (filed.error) throw new Error(filed.error);
}
await db.query(
  `update public.profiles set created_at = now() - interval '3 days' where id = any($1::uuid[])`,
  [hideReporters],
);
await db.exec('alter table public.reports disable trigger reports_before_write');
await db.query(
  `insert into public.reports (reporter_id, photo_id, reason, status) values ($1, $2, 'spam', 'dismissed')`,
  [hideReporters[2], hidePhoto],
);
await db.exec('alter table public.reports enable trigger reports_before_write');
await db.query(`select public.hide_photo_for_reports($1)`, [hidePhoto]);
const dismissedHidden = await db.query(`select hidden_at from public.photos where id = $1`, [hidePhoto]);
check(
  'a dismissed report does not count toward hiding',
  dismissedHidden.rows[0].hidden_at === null,
  String(dismissedHidden.rows[0].hidden_at),
);
await db.exec('alter table public.reports disable trigger reports_before_write');
await db.query(`update public.reports set status = 'open' where reporter_id = $1 and photo_id = $2`, [
  hideReporters[2],
  hidePhoto,
]);
await db.exec('alter table public.reports enable trigger reports_before_write');
await db.query(`select public.hide_photo_for_reports($1)`, [hidePhoto]);
const openedHidden = await db.query(`select hidden_at is not null as hidden from public.photos where id = $1`, [
  hidePhoto,
]);
check('the same report hides the photo once it is open', openedHidden.rows[0].hidden === true, String(openedHidden.rows[0].hidden));

if (fails) {
  console.error('FAILS', fails);
  process.exit(1);
}
console.log('BLOCKS OK');
await db.close();
