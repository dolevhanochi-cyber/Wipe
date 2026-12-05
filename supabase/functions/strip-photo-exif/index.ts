// @ts-nocheck
// Free Supabase Edge Function. Re-strips EXIF and XMP from a JPEG the caller owns.
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are injected
// by Supabase when the function is deployed. Do not put them in the repo.
// Deploy is on the free tier. If the function is not deployed, the app still works:
// the client already stripped the file before upload.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.120.0';

const SOI = 0xd8;
const SOS = 0xda;
const APP1 = 0xe1;

function textAt(bytes: Uint8Array, start: number, length: number): string {
  let text = '';
  const end = Math.min(bytes.length, start + length);
  for (let index = start; index < end; index += 1) {
    text += String.fromCharCode(bytes[index] ?? 0);
  }
  return text;
}

function stripJpegExif(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== SOI) return bytes;
  const kept: Uint8Array[] = [bytes.subarray(0, 2)];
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

Deno.serve(async (request: Request) => {
  if (request.method !== 'POST') return new Response('method', { status: 405 });
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const anon = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!url || !anon || !service) return new Response('unconfigured', { status: 503 });

  const authorization = request.headers.get('Authorization') ?? '';
  const userClient = createClient(url, anon, {
    global: { headers: { Authorization: authorization } },
  });
  const { data: userData } = await userClient.auth.getUser();
  const user = userData.user;
  if (!user) return new Response('unauthorized', { status: 401 });

  const body = (await request.json().catch(() => ({}))) as { path?: string; bucket?: string };
  const path = typeof body.path === 'string' ? body.path : '';
  const bucket = body.bucket === 'avatars' ? 'avatars' : 'photos';
  if (!path.startsWith(`${user.id}/`)) return new Response('forbidden', { status: 403 });

  const admin = createClient(url, service);
  const downloaded = await admin.storage.from(bucket).download(path);
  if (downloaded.error || !downloaded.data) return new Response('missing', { status: 404 });
  const raw = new Uint8Array(await downloaded.data.arrayBuffer());
  const stripped = stripJpegExif(raw);
  if (stripped.length === raw.length) return new Response('ok');
  const uploaded = await admin.storage.from(bucket).upload(path, stripped, {
    contentType: 'image/jpeg',
    upsert: true,
  });
  if (uploaded.error) return new Response('upload', { status: 500 });
  return new Response('stripped');
});
