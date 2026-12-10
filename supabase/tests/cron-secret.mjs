// מגן L-26 (database side): the Vault-secret invoker for the scheduled Edge Function calls. net and vault
// are stubbed; nothing here touches a real Supabase project.
import { setup } from './social-harness.mjs';

const { db, check, query, as, su, user, done } = await setup();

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
  await db.exec('set role service_role');
  const out = await query(sql, params);
  await clearClaims();
  return out;
};
const asJob = async (sql, params) => {
  await clearClaims();
  return query(sql, params);
};

const stays = await user('cron_user');

// --- L-26: the Vault-secret invoker (net and vault are stubbed; the real ones are in Supabase) ---
await db.exec(`reset role;
  create schema if not exists vault;
  create table if not exists vault.secrets_stub (name text primary key, decrypted_secret text);
  create or replace view vault.decrypted_secrets as select name, decrypted_secret from vault.secrets_stub;
  create schema if not exists net;
  create table if not exists net.calls (url text, body jsonb, headers jsonb, timeout_milliseconds integer);
  create or replace function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds integer default 5000)
  returns bigint language plpgsql as $$
  begin
    insert into net.calls values (url, body, headers, timeout_milliseconds);
    return (select count(*) from net.calls);
  end;
  $$;
`);
const calls = async () => (await su(`select * from net.calls order by url`)).rows;
const SECRET = 'test-secret-not-real-0123456789abcdefghij';

check('no Vault secret: no call is made and nothing fails', (await asJob(`select private.call_edge_function('quarantine-photos') as r`)).rows?.[0]?.r === null && (await calls()).length === 0);
await su(`insert into vault.secrets_stub values ('wipe_cron_secret', 'short'), ('wipe_functions_base_url', 'https://example.supabase.co/functions/v1')`);
check('a short secret is not used', (await asJob(`select private.call_edge_function('quarantine-photos') as r`)).rows?.[0]?.r === null && (await calls()).length === 0);
await su(`update vault.secrets_stub set decrypted_secret = $1 where name = 'wipe_cron_secret'`, [SECRET]);
await su(`update vault.secrets_stub set decrypted_secret = 'http://insecure.example/functions/v1' where name = 'wipe_functions_base_url'`);
check('a non-https or malformed base URL is not used', (await asJob(`select private.call_edge_function('quarantine-photos') as r`)).rows?.[0]?.r === null && (await calls()).length === 0);
await su(`update vault.secrets_stub set decrypted_secret = 'https://example.supabase.co/functions/v1' where name = 'wipe_functions_base_url'`);
const unknown = await asJob(`select private.call_edge_function('delete-everything')`);
check('only the two known functions can be named', (unknown.error || '').includes('unknown_function'), unknown.error || 'ran');
const sent = await asJob(`select private.call_edge_function('quarantine-photos') as r`);
const rows = await calls();
check('with Vault configured it posts to the function with x-cron-secret', sent.rows?.[0]?.r !== null && rows.length === 1 && rows[0].url === 'https://example.supabase.co/functions/v1/quarantine-photos' && rows[0].headers['x-cron-secret'] === SECRET, JSON.stringify(rows));
check('it never sends an Authorization header or a service key', !('Authorization' in rows[0].headers) && !('authorization' in rows[0].headers));
await su(`delete from net.calls`);

// wrappers follow the feature flags
await su(`update public.product_config set photo_quarantine_enabled = false`);
check('quarantine call: flag off, no call', (await asJob(`select private.run_quarantine_photos_call() as r`)).rows?.[0]?.r === null && (await calls()).length === 0);
await su(`update public.product_config set photo_quarantine_enabled = true`);
check('quarantine call: flag on, one call', (await asJob(`select private.run_quarantine_photos_call() as r`)).rows?.[0]?.r !== null && (await calls()).length === 1);
await su(`delete from net.calls`);
await su(`update public.product_config set account_purge_enabled = false`);
check('purge call: purge flag off, no call', (await asJob(`select private.run_account_file_purge_call() as r`)).rows?.[0]?.r === null && (await calls()).length === 0);
await su(`update public.product_config set account_purge_enabled = true, account_file_purge_enabled = true`);
const pc = await asJob(`select private.run_account_file_purge_call() as r`);
const pcRows = await calls();
check('purge call: both flags on, one call to purge-account-files', pc.rows?.[0]?.r !== null && pcRows.length === 1 && pcRows[0].url.endsWith('/functions/v1/purge-account-files'), JSON.stringify(pcRows));
await su(`update public.product_config set account_purge_enabled = false`);
await su(`update public.product_config set account_file_purge_enabled = false`);
for (const fn of ['private.call_edge_function(\'quarantine-photos\')', 'private.run_quarantine_photos_call()', 'private.run_account_file_purge_call()']) {
  for (const who of ['authenticated', 'anon']) {
    const out = await as(who === 'anon' ? null : stays, `select ${fn}`);
    check(`${who} cannot call ${fn.split('(')[0]}`, Boolean(out.error), out.error || 'ran');
  }
}
const svc = await asService(`select private.run_quarantine_photos_call()`);
check('even service_role cannot call the private invokers through the API (not granted)', Boolean(svc.error), svc.error || 'ran');

done('CRON SECRET OK');
