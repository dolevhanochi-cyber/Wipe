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
 * 'unconfigured' (503): CRON_SECRET is missing or shorter than 32 characters, nothing is allowed.
 * 'unauthorized' (401): the header is missing or wrong. 'ok': it matches.
 * `headers` is anything with get(name), for example Request.headers.
 */
export function cronAuthStatus(headers, expectedSecret) {
  if (typeof expectedSecret !== 'string' || expectedSecret.length < MIN_CRON_SECRET_LENGTH) return 'unconfigured';
  const given = headers?.get?.(CRON_HEADER);
  return constantTimeEqual(given ?? '', expectedSecret) && given ? 'ok' : 'unauthorized';
}
