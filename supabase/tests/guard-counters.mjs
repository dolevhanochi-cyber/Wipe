// v7.5.4 I-11: photos_guard_counters is SECURITY DEFINER and still refuses client writes of the counters.
import { setup } from './social-harness.mjs';

const { db, check, query, as, su, user, photo, done } = await setup();
const claims = (sub, role) =>
  db.exec(`reset role; select set_config('request.jwt.claim.sub', '${sub ?? ''}', false), set_config('request.jwt.claim.role', '', false),
    set_config('request.jwt.claims', '${JSON.stringify({ ...(sub ? { sub } : {}), ...(role ? { role } : {}) })}', false)`);
const clear = () =>
  db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false), set_config('request.jwt.claims', '', false)`);

const fn = (await su(`select prosecdef, coalesce(proconfig = array['search_path=""'], false) as cfg_ok, has_function_privilege('authenticated', oid, 'execute') as auth_exec, has_function_privilege('anon', oid, 'execute') as anon_exec from pg_proc where proname = 'photos_guard_counters'`)).rows[0];
check('I-11 photos_guard_counters is SECURITY DEFINER with an empty search_path', fn.prosecdef === true && fn.cfg_ok === true, JSON.stringify(fn));
check('I-11 clients cannot execute it directly', fn.auth_exec === false && fn.anon_exec === false, JSON.stringify(fn));

const u = await user('guard_owner');
const p = await photo(u, 'g1');
// Pretend a future migration granted clients UPDATE on the counter columns: the guard must still refuse them.
await su(`grant update (wow_count, reaction_counts, bin_entered_at, bin_ends_at) on public.photos to authenticated, anon`);
await su(`create policy tmp_guard_probe on public.photos for update to authenticated, anon using (true) with check (true)`);
await su(`grant all on public.photos to service_role`);
for (const col of [`wow_count = 5`, `reaction_counts = '{"x":1}'::jsonb`, `bin_entered_at = now()`, `bin_ends_at = now()`]) {
  const out = await as(u, `update public.photos set ${col} where id = $1`, [p]);
  check(`I-11 an owner cannot write ${col.split(' ')[0]} (guard raises, not a schema-rights error)`, (out.error || '').includes('photo_counters_protected'), out.error || 'updated');
}
const anon = await as(null, `update public.photos set wow_count = 5 where id = $1`, [p]);
check('I-11 anon cannot write the counters either', Boolean(anon.error), anon.error || 'updated');
const unchanged = (await su(`select wow_count from public.photos where id = $1`, [p])).rows[0].wow_count;
check('I-11 the counter is unchanged after the refused writes', unchanged === 0, String(unchanged));
await su(`drop policy tmp_guard_probe on public.photos`);
await su(`revoke update (wow_count, reaction_counts, bin_entered_at, bin_ends_at) on public.photos from authenticated, anon`);

// The same attempt as an owner reaches the guard only because of the temporary policy above. Before I-11 (invoker)
// it failed with 'permission denied for schema private' (I-9); now it fails with the intended guard error.
// Even with schema private closed to clients (I-9) the guard works the same, and the job context still passes.
const svc = await (async () => {
  await claims(null, 'service_role');
  await db.exec('set role service_role');
  const out = await query(`update public.photos set wow_count = 3 where id = $1 returning wow_count`, [p]);
  await clear();
  return out;
})();
check('I-11 a service context (no user claims) can still write the counters', svc.rows?.[0]?.wow_count === 3, JSON.stringify(svc));
const job = await su(`update public.photos set wow_count = 4 where id = $1 returning wow_count`, [p]);
check('I-11 migrations / the owner connection can still write them', job.rows?.[0]?.wow_count === 4, JSON.stringify(job));

done('GUARD COUNTERS OK');
