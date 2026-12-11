// @ts-nocheck
// מגן M-9. Edge Function: moves soft-deleted photos' files from the public bucket to the private
// `quarantine` bucket. It only moves; it never deletes a file, a row or a bucket.
//
// NOT DEPLOYED by this change. Deploying it needs Dolev's approval:
//   supabase functions deploy quarantine-photos --project-ref zzrmqcyciiucdwgyehfn --no-verify-jwt
// (--no-verify-jwt because the caller is pg_cron, which has no user JWT; the function checks the
// CRON_SECRET itself, L-26). The schedule is 20261214120000_cron_secret_invocations.sql, which calls it
// every 5 minutes only while photo_quarantine_enabled is on, with the secret read from Supabase Vault,
// not the service role key. SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are injected by Supabase for
// Storage access inside the function; they are never stored in the database or the repo.
// One-time setup for Dolev: supabase/README.md, "One-time Vault setup".
// Turn product_config.photo_quarantine_enabled on only after it is deployed and scheduled.

import { createClient } from 'npm:@supabase/supabase-js@2.120.0';

import { cronAuthRefusal, cronAuthStatus } from '../_shared/cron-auth.ts';
import { DEFAULT_BATCH, quarantineBatch } from './quarantine-logic.ts';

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
    const result = await quarantineBatch(admin, DEFAULT_BATCH);
    return new Response(JSON.stringify(result), { status: 200, headers: { 'Content-Type': 'application/json' } });
  } catch {
    return new Response('failed', { status: 500 });
  }
});
