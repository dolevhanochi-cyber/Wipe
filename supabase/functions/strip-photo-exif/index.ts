// @ts-nocheck
// Free Supabase Edge Function. Strips location metadata from a JPEG, PNG, or WebP the caller owns.
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are injected
// by Supabase when the function is deployed. Do not put them in the repo.
// Deploy is on the free tier and is not part of this round:
//   supabase functions deploy strip-photo-exif --project-ref zzrmqcyciiucdwgyehfn
// Supabase injects SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY.
// Do not copy those into the repo. The function reads a private upload-staging
// object, writes a new public path, and deletes the staging object.
// Leave exifServerStripRequired false until that function is deployed and
// 20261205220000_upload_staging.sql is applied. Those two ship together.

// Deno resolves this specifier. Node ESLint does not.
// eslint-disable-next-line import/no-unresolved
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';

import {
  freshPublicPath,
  originAllowed,
  ownedStoragePath,
  publishPathAllowed,
  resolveBucket,
  stripImageBytes,
} from './strip-bytes.ts';

// Production browser origin is https://wipe.dlvhawk.workers.dev.
// Extra dev origins come only from ALLOWED_DEV_ORIGINS, which is empty unless set.

const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 20;
// Per instance. A new isolate starts with an empty map, so this is not a global limit.
const hits = new Map();

function devOrigins() {
  return Deno.env.get('ALLOWED_DEV_ORIGINS') ?? '';
}

function corsHeaders(request) {
  const origin = request.headers.get('Origin') ?? '';
  if (!origin || !originAllowed(origin, devOrigins())) return null;
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

function rateLimited(userId) {
  const now = Date.now();
  const recent = (hits.get(userId) ?? []).filter((at) => now - at < WINDOW_MS);
  if (recent.length >= MAX_PER_WINDOW) {
    hits.set(userId, recent);
    return true;
  }
  recent.push(now);
  hits.set(userId, recent);
  return false;
}

function reply(request, body, status) {
  const headers = corsHeaders(request) ?? {};
  return new Response(body, { status, headers });
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    const headers = corsHeaders(request);
    if (!headers) return new Response('origin', { status: 403 });
    return new Response(null, { status: 204, headers });
  }
  if (request.method !== 'POST') return reply(request, 'method', 405);

  const origin = request.headers.get('Origin');
  if (!originAllowed(origin, devOrigins())) return new Response('origin', { status: 403 });

  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const anon = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!url || !anon || !service) return reply(request, 'unconfigured', 503);

  const authorization = request.headers.get('Authorization') ?? '';
  const userClient = createClient(url, anon, {
    global: { headers: { Authorization: authorization } },
  });
  const { data: userData } = await userClient.auth.getUser();
  const user = userData.user;
  if (!user) return reply(request, 'unauthorized', 401);
  if (rateLimited(user.id)) return reply(request, 'rate', 429);

  const body = await request.json().catch(() => ({}));
  const path = typeof body.path === 'string' ? body.path : '';
  const finalize = typeof body.finalize === 'string' ? body.finalize : '';
  const bucket = resolveBucket(body.bucket);
  if (!bucket) return reply(request, 'bucket', 400);
  if (!ownedStoragePath(user.id, path)) return reply(request, 'forbidden', 403);
  if (finalize && !publishPathAllowed(user.id, finalize)) {
    return reply(request, 'forbidden', 403);
  }

  const admin = createClient(url, service);
  const downloaded = await admin.storage.from('upload-staging').download(path);
  if (downloaded.error || !downloaded.data) {
    await admin.storage.from('upload-staging').remove([path]);
    return reply(request, 'missing', 404);
  }
  const raw = new Uint8Array(await downloaded.data.arrayBuffer());
  const stripped = stripImageBytes(raw);
  if (stripped.outcome === 'unsupported' || stripped.outcome === 'unclean') {
    await admin.storage.from('upload-staging').remove([path]);
    return reply(
      request,
      stripped.outcome === 'unsupported' ? 'unsupported' : 'unclean',
      stripped.outcome === 'unsupported' ? 415 : 422,
    );
  }
  const extension =
    stripped.contentType === 'image/png' ? 'png' : stripped.contentType === 'image/webp' ? 'webp' : 'jpg';
  const finalPath = freshPublicPath(user.id, extension, crypto.randomUUID());
  // This path has never been served, so the platform cacheControl is left as it is.
  const uploaded = await admin.storage.from(bucket).upload(finalPath, stripped.bytes, {
    contentType: stripped.contentType,
    upsert: false,
  });
  if (uploaded.error) {
    await admin.storage.from('upload-staging').remove([path]);
    return reply(request, 'upload', 500);
  }
  const removed = await admin.storage.from('upload-staging').remove([path]);
  if (removed.error) {
    await admin.storage.from(bucket).remove([finalPath]);
    return reply(request, 'pending', 500);
  }
  return reply(request, finalPath, 200);
});
