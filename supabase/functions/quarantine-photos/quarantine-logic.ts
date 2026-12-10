// @ts-nocheck
// מגן M-9: moves the files of soft-deleted photos from the public `photos` bucket into the private
// `quarantine` bucket. Pure logic with an injected client, so it is tested in jest without Deno.
//
// It NEVER removes a file, a row or a bucket: the client interface below has no remove call and
// the tests check the source for one. Real file deletion needs Dolev's approval and is not built.

export const SOURCE_BUCKET = 'photos';
export const QUARANTINE_BUCKET = 'quarantine';
export const DEFAULT_BATCH = 50;

/** A key the function is willing to move: <uuid>/<name>.jpg inside the source bucket, nothing else. */
export function movableKey(key) {
  return (
    typeof key === 'string' &&
    /^[0-9a-f-]{36}\/[A-Za-z0-9_-]+\.jpe?g$/i.test(key) &&
    !key.includes('..') &&
    !key.startsWith('quarantine/')
  );
}

/** Constant-time comparison for the service key check. */
export function sameSecret(given, expected) {
  if (typeof given !== 'string' || typeof expected !== 'string' || expected.length === 0) return false;
  const a = `${given}`;
  const b = `${expected}`;
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

/** Only the service role key may call the function. The key itself is never logged or returned. */
export function authorized(authorizationHeader, serviceKey) {
  const match = /^Bearer\s+(.+)$/i.exec(authorizationHeader ?? '');
  return Boolean(match) && sameSecret(match[1], serviceKey);
}

/**
 * client: { rpc(name, args), storage: { from(bucket): { move(from, to, { destinationBucket }), exists(key) } } }
 * Returns { moved, already, failed, skipped } and never throws for a single bad file.
 */
export async function quarantineBatch(client, batch = DEFAULT_BATCH) {
  const out = { moved: 0, already: 0, failed: 0, skipped: 0 };
  const listed = await client.rpc('photos_pending_quarantine', { max_rows: batch });
  if (listed.error) throw new Error(`list failed: ${listed.error.message ?? listed.error}`);
  for (const item of listed.data ?? []) {
    const key = item.storage_path;
    if (!movableKey(key)) {
      out.skipped += 1;
      continue;
    }
    let inQuarantine = false;
    try {
      const moved = await client.storage
        .from(SOURCE_BUCKET)
        .move(key, key, { destinationBucket: QUARANTINE_BUCKET });
      inQuarantine = !moved.error;
      if (moved.error) {
        // A repeat run after a crash between the move and the row update: the file may already be there.
        const there = await client.storage.from(QUARANTINE_BUCKET).exists(key);
        if (there.data === true) {
          inQuarantine = true;
          out.already += 1;
        }
      }
    } catch {
      inQuarantine = false;
    }
    if (!inQuarantine) {
      out.failed += 1;
      continue;
    }
    const marked = await client.rpc('photo_quarantined', { target: item.photo_id, moved_key: key });
    if (marked.error || marked.data !== true) {
      out.failed += 1;
      continue;
    }
    out.moved += 1;
  }
  return out;
}
