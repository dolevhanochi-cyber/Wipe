// v7.8a item 3: profiles.bio (decision 68, handoff-bio-1212.md). Cleaning, 150 graphemes, 3 lines, owner only.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { setup } from './social-harness.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const { db, check, as, su, user, done } = await setup();
const seg = new Intl.Segmenter('he', { granularity: 'grapheme' });
const graphemes = (text) => [...seg.segment(text)].length;

const me = await user('bio_me');
const other = await user('bio_other');
const bioOf = async (id) => (await su(`select bio from public.profiles where id = $1`, [id])).rows[0].bio;

const FAMILY = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}';
// The SQL count matches Intl.Segmenter on the handoff's samples (written as escapes on purpose).
const samples = [
  '\u05E9\u05DC\u05D5\u05DD \u05E2\u05D5\u05DC\u05DD', 'hello', FAMILY, '\u{1F1EE}\u{1F1F1}', '\u{1F44D}\u{1F3FD}',
  '\u{1F1EE}\u{1F1F1}\u{1F1FA}\u{1F1F8}', '1\uFE0F\u20E3', '\u05E9\u05C1\u05B8\u05DC\u05D5\u05B9\u05DD', '\u00E9', 'e\u0301',
  '\u{1F3F3}\uFE0F\u200D\u{1F308}', '\u{1F3F4}\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F}',
  'mixed \u05E2\u05D1\u05E8\u05D9\u05EA and English \u{1F469}\u{1F3FD}\u200D\u{1F4BB}', '\u2764\uFE0F\u200D\u{1F525}', '\u0301a',
];
for (const sample of samples) {
  const sql = (await su(`select private.bio_grapheme_count($1) as n`, [sample])).rows[0].n;
  check(`graphemes of ${JSON.stringify(sample)}: SQL ${sql} = Intl.Segmenter ${graphemes(sample)}`, sql === graphemes(sample));
}

const ok150 = await as(me, `select public.set_bio($1) as bio`, [FAMILY.repeat(150)]);
check('150 complex emoji are 150 and save', !ok150.error && ok150.rows[0].bio === FAMILY.repeat(150), ok150.error || '');
const no151 = await as(me, `select public.set_bio($1) as bio`, [FAMILY.repeat(151)]);
check('151 are refused with bio_too_long', /bio_too_long/.test(no151.error || ''), no151.error || 'saved');
check('the refused write changed nothing', (await bioOf(me)) === FAMILY.repeat(150));
const latin150 = await as(me, `select public.set_bio($1) as bio`, ['a'.repeat(150)]);
const latin151 = await as(me, `select public.set_bio($1) as bio`, ['a'.repeat(151)]);
check('150 letters save, 151 do not', !latin150.error && /bio_too_long/.test(latin151.error || ''), `${latin150.error} / ${latin151.error}`);

const cleaned = await as(me, `select public.set_bio($1) as bio`, ['  \r\none\r\n\r\n\r\n\r\ntwo\u0007 lines  \t ']);
check('cleaning: trim, CRLF to LF, 3+ newlines to 2, control characters out', cleaned.rows?.[0]?.bio === 'one\n\ntwo lines', JSON.stringify(cleaned));
const lines4 = await as(me, `select public.set_bio($1) as bio`, ['a\nb\nc\nd']);
check('more than 3 lines is refused (same message as length)', /bio_too_long/.test(lines4.error || ''), lines4.error || 'saved');
const lines3 = await as(me, `select public.set_bio($1) as bio`, ['a\n\nc']);
check('3 lines with one empty line between are fine', lines3.rows?.[0]?.bio === 'a\n\nc', JSON.stringify(lines3));
const spaces = await as(me, `select public.set_bio($1) as bio`, ['   \n  \t ']);
check('a bio of spaces only becomes NULL', !spaces.error && spaces.rows[0].bio === null && (await bioOf(me)) === null, JSON.stringify(spaces));
const markup = await as(me, `select public.set_bio($1) as bio`, ['<b>x</b> @noa #sunset https://wipe.example <script>']);
check('markup, @, # and links are stored as plain text', markup.rows?.[0]?.bio === '<b>x</b> @noa #sunset https://wipe.example <script>', JSON.stringify(markup));

const direct = await as(me, `update public.profiles set bio = $1 where id = $2 returning bio`, ['b'.repeat(151), me]);
check('a direct write cannot skip the 150 check', /bio_too_long/.test(direct.error || ''), direct.error || 'saved');
const directOk = await as(me, `update public.profiles set bio = $1 where id = $2 returning bio`, ['  hi  ', me]);
check('a direct write is cleaned too', directOk.rows?.[0]?.bio === 'hi', JSON.stringify(directOk));
const foreign = await as(other, `update public.profiles set bio = 'hacked' where id = $1 returning id`, [me]);
check("no one can write another person's bio (RLS)", !foreign.error && foreign.rows.length === 0 && (await bioOf(me)) === 'hi', JSON.stringify(foreign));
const otherRpc = await as(other, `select public.set_bio('mine') as bio`);
check("set_bio only ever writes the caller's own row", (await bioOf(me)) === 'hi' && (await bioOf(other)) === 'mine', JSON.stringify(otherRpc));
const anon = await as(null, `select public.set_bio('x')`);
check('anon cannot call set_bio', Boolean(anon.error), anon.error || 'ran');
const readable = await as(null, `select bio from public.profiles where id = $1`, [me]);
check('the bio is public like the rest of the profile', readable.rows?.[0]?.bio === 'hi', JSON.stringify(readable));

const raw = await su(`alter table public.profiles disable trigger profiles_clean_bio`);
const big = await su(`update public.profiles set bio = $1 where id = $2`, ['x'.repeat(1501), me]);
const edge = await su(`update public.profiles set bio = ' x' where id = $1`, [me]);
const triple = await su(`update public.profiles set bio = E'a\\n\\n\\nb' where id = $1`, [me]);
await su(`alter table public.profiles enable trigger profiles_clean_bio`);
check('safety net: more than 1500 code points is refused by the table', !raw.error && /profiles_bio_length/.test(big.error || ''), big.error || 'saved');
check('safety net: edge whitespace and 3 newlines are refused by the table', /profiles_bio_clean/.test(edge.error || '') && /profiles_bio_clean/.test(triple.error || ''), `${edge.error} / ${triple.error}`);

await db.exec(fs.readFileSync(path.join(here, '..', 'rollback', '20261218130000_profile_bio.down.sql'), 'utf8'));
const gone = (await su(`select to_regprocedure('public.set_bio(text)') as f,
  (select count(*)::int from information_schema.columns where table_name = 'profiles' and column_name = 'bio') as c`)).rows[0];
check('rollback drops the RPC and the column', gone.f === null && gone.c === 0, JSON.stringify(gone));
check('profiles still work after the rollback', Boolean(await user('bio_after')));

done('PROFILE BIO OK');
