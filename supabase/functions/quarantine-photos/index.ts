// @ts-nocheck
// מגן M-9. Edge Function: moves soft-deleted photos' files from the public bucket to the private
// `quarantine` bucket. It only moves; it never deletes a file, a row or a bucket.
//
// NOT DEPLOYED and NOT SCHEDULED by this change. Deploying it and calling it on a timer (every 5
// minutes) needs Dolev's approval, because the caller needs the service role key as a secret:
//   supabase functions deploy quarantine-photos --project-ref zzrmqcyciiucdwgyehfn --no-verify-jwt
// (the function checks the service role key itself). SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are
// injected by Supabase. Do not copy them into the repo.
// Turn product_config.photo_quarantine_enabled on only after it is deployed and scheduled.

import { createClient } from 'npm:@supabase/supabase-js@2.120.0';

import { authorized, DEFAULT_BATCH, quarantineBatch } from './quarantine-logic.ts';

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response('method', { status: 405 });
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!url || !service) return new Response('unconfigured', { status: 503 });
  if (!authorized(request.headers.get('Authorization'), service)) {
    return new Response('unauthorized', { status: 401 });
  }
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const result = await quarantineBatch(admin, DEFAULT_BATCH);
    return new Response(JSON.stringify(result), { status: 200, headers: { 'Content-Type': 'application/json' } });
  } catch {
    return new Response('failed', { status: 500 });
  }
});
