// @ts-nocheck
// Free Supabase Edge Function. Re-strips EXIF and XMP from a JPEG the caller owns.
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are injected
// by Supabase when the function is deployed. Do not put them in the repo.
// Deploy is on the free tier and is not part of this round:
//   supabase functions deploy strip-photo-exif --project-ref zzrmqcyciiucdwgyehfn
// Supabase injects SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY.
// Do not copy those into the repo. Leave exifServerStripRequired false until a
// call to this function returns 200. If the function is not deployed, the app
// still works: the client already stripped the file before upload.

import { createClient } from 'npm:@supabase/supabase-js@2.120.0';

const SOI = 0xd8;
const SOS = 0xda;
const APP1 = 0xe1;
const ORIGINS = new Set([
  'https://wipe.dlvhawk.workers.dev',
  'http://localhost:8081',
  'http://127.0.0.1:8081',
]);
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 20;
const hits = new Map();

function textAt(bytes, start, length) {
  let text = '';
  const end = Math.min(bytes.length, start + length);
  for (let index = start; index < end; index += 1) {
    text += String.fromCharCode(bytes[index] ?? 0);
  }
  return text;
}

function stripJpegExif(bytes) {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== SOI) return bytes;
  const kept = [bytes.subarray(0, 2)];
  let index = 2;
  while (index + 1 < bytes.length) {
    if (bytes[index] !== 0xff) {
      kept.push(bytes.subarray(index));
      break;
    }
    const marker = bytes[index + 1] ?? 0;
    if (marker === SOS || marker === 0xd9) {
      kept.push(bytes.subarray(index));
      break;
    }
    if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) {
      kept.push(bytes.subarray(index, index + 2));
      index += 2;
      continue;
    }
    if (index + 3 >= bytes.length) {
      kept.push(bytes.subarray(index));
      break;
    }
    const length = ((bytes[index + 2] ?? 0) << 8) | (bytes[index + 3] ?? 0);
    const next = index + 2 + length;
    if (length < 2 || next > bytes.length) {
      kept.push(bytes.subarray(index));
      break;
    }
    const header = textAt(bytes, index + 4, 6);
    const drop = marker === APP1 && (header.startsWith('Exif\u0000') || header.startsWith('http:'));
    if (!drop) kept.push(bytes.subarray(index, next));
    index = next;
  }
  const size = kept.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(size);
  let offset = 0;
  for (const part of kept) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function corsHeaders(request) {
  const origin = request.headers.get('Origin') ?? '';
  if (!ORIGINS.has(origin)) return null;
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

function ownedPath(userId, path) {
  if (typeof path !== 'string' || path.length === 0 || path.length > 200) return false;
  if (path.includes('..') || path.includes('\\') || path.includes('://') || path.startsWith('/')) {
    return false;
  }
  if (!path.startsWith(`${userId}/`)) return false;
  const name = path.slice(userId.length + 1);
  return /^[A-Za-z0-9._-]+$/.test(name);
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
  if (origin && !ORIGINS.has(origin)) return new Response('origin', { status: 403 });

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
  const bucket = body.bucket === 'avatars' ? 'avatars' : 'photos';
  if (!ownedPath(user.id, path)) return reply(request, 'forbidden', 403);

  const admin = createClient(url, service);
  const downloaded = await admin.storage.from(bucket).download(path);
  if (downloaded.error || !downloaded.data) return reply(request, 'missing', 404);
  const raw = new Uint8Array(await downloaded.data.arrayBuffer());
  const stripped = stripJpegExif(raw);
  if (stripped.length === raw.length) return reply(request, 'ok', 200);
  const uploaded = await admin.storage.from(bucket).upload(path, stripped, {
    contentType: 'image/jpeg',
    upsert: true,
  });
  if (uploaded.error) return reply(request, 'upload', 500);
  return reply(request, 'stripped', 200);
});
