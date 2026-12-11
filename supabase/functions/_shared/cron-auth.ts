// @ts-nocheck
// מגן L-26: scheduled Edge Function calls (pg_cron + pg_net) authenticate with a CRON_SECRET, never with the
// service role key. The secret lives in two places that Dolev fills once (see supabase/README.md,
// "One-time Vault setup"): the Edge Function secret CRON_SECRET (supabase secrets set) and Supabase Vault
// (vault.decrypted_secrets, name wipe_cron_secret), which the database reads when it makes the call.
// No real secret is in the repo. The header is x-cron-secret.

export const CRON_HEADER = 'x-cron-secret';
/** A shorter secret is treated as "not configured" so a weak value cannot be used by mistake. */
export const MIN_CRON_SECRET_LENGTH = 32;

/** Compares without stopping at the first difference. */
export function constantTimeEqual(given, expected) {
  if (typeof given !== 'string' || typeof expected !== 'string') return false;
  let diff = given.length ^ expected.length;
  const size = Math.max(given.length, expected.length);
  for (let i = 0; i < size; i += 1) {
    diff |= (given.charCodeAt(i) || 0) ^ (expected.charCodeAt(i) || 0);
  }
  return diff === 0;
}

/**
 * 'unconfigured': CRON_SECRET is missing or shorter than 32 characters, nothing is allowed (answered as 401, see cronAuthRefusal).
 * 'unauthorized': the header is missing or wrong (401). 'ok': it matches.
 * `headers` is anything with get(name), for example Request.headers.
 */
export function cronAuthStatus(headers, expectedSecret) {
  if (typeof expectedSecret !== 'string' || expectedSecret.length < MIN_CRON_SECRET_LENGTH) return 'unconfigured';
  const given = headers?.get?.(CRON_HEADER);
  return constantTimeEqual(given ?? '', expectedSecret) && given ? 'ok' : 'unauthorized';
}

/**
 * בודק r24 (2): the HTTP answer must not tell a caller whether CRON_SECRET is set. Every refusal is the
 * same 401 'unauthorized'; a missing / short secret is only written to the function log (no value).
 * Returns null when the call may go on.
 */
export function cronAuthRefusal(status, log = console.error) {
  if (status === 'ok') return null;
  if (status === 'unconfigured') log(JSON.stringify({ event: 'cron_secret_unconfigured' }));
  return { status: 401, body: 'unauthorized' };
}
