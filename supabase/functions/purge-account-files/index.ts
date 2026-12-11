// @ts-nocheck
// מגן M-10. Edge Function: after purge_expired_accounts() deleted an account, removes every Storage object
// under <uid>/ in the buckets photos, avatars, quarantine and upload-staging (list, paginate, remove; idempotent; logs counts).
//
// NOT DEPLOYED by this change. It does nothing unless the database says product_config.account_purge_enabled
// AND account_file_purge_enabled are both true (both are false, and no account is purged, until Dolev
// approves). Deploying and enabling needs Dolev's approval:
//   supabase functions deploy purge-account-files --project-ref zzrmqcyciiucdwgyehfn --no-verify-jwt
// The caller is pg_cron through 20261214120000_cron_secret_invocations.sql, authenticated with the
// CRON_SECRET (L-26), not the service role key. One-time setup: supabase/README.md, "One-time Vault setup".

import { createClient } from 'npm:@supabase/supabase-js@2.120.0';

import { cronAuthRefusal, cronAuthStatus } from '../_shared/cron-auth.ts';
import { purgeAccountFiles } from './purge-logic.ts';

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response('method', { status: 405 });
  // The secret is checked first and every refusal looks the same (401), so an unauthenticated caller
  // cannot tell whether CRON_SECRET or the injected keys are set (בודק r24).
  const refusal = cronAuthRefusal(cronAuthStatus(request.headers, Deno.env.get('CRON_SECRET')));
  if (refusal) return new Response(refusal.body, { status: refusal.status });
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!url || !service) return new Response('failed', { status: 500 });
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    // Counts only are logged (Supabase function logs): never a file name or a whole user id.
    const result = await purgeAccountFiles(admin, { log: (line) => console.log(JSON.stringify(line)) });
    return new Response(JSON.stringify(result), { status: 200, headers: { 'Content-Type': 'application/json' } });
  } catch {
    return new Response('failed', { status: 500 });
  }
});
