// @ts-nocheck
// מגן M-10: removes every Storage object under <uid>/ in the buckets photos, avatars and quarantine for
// accounts that purge_expired_accounts() already deleted. Pure logic with an injected client, so it is
// tested in jest with a mocked Storage client.
//
// Rules, each one tested:
//  - it does nothing unless the database says both flags are on (account_purge_enabled and
//    account_file_purge_enabled): account_file_purge_enabled() must return exactly true;
//  - it only ever touches the prefix `<uid>/` of an id the database queued, and only in the four buckets photos, avatars, quarantine and upload-staging;
//  - it never trusts the Storage listing: every listed name must be a plain name (no slash, no ..), and
//    every key is built as `<uid>/...` and checked with startsWith(`<uid>/`) (the slash is part of the
//    prefix, so uid "abc" can never match "abcd/") before it is passed to remove();
//  - it is idempotent: a second run lists nothing and removes nothing; a file that is already gone is not
//    an error; a failed batch leaves the account queued for the next run;
//  - it logs counts only (never a file name, never a whole user id).

// v7.5.2 follow-up (Wipe, question 3): upload-staging too; the same flags and the same <uid>/ prefix.
export const PURGE_BUCKETS = ['photos', 'avatars', 'quarantine', 'upload-staging'];
export const PAGE_SIZE = 100;
export const REMOVE_BATCH = 100;
export const MAX_OBJECTS_PER_BUCKET = 5000;
export const MAX_PASSES = 5;
const MAX_DEPTH = 4;

const UID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validUid(uid) {
  return typeof uid === 'string' && UID_PATTERN.test(uid);
}

/** A name returned by a folder listing: one path segment, nothing that can climb or escape. */
export function safeSegment(name) {
  return (
    typeof name === 'string' &&
    name.length > 0 &&
    name.length <= 255 &&
    !name.includes('/') &&
    !name.includes('\\') &&
    name !== '.' &&
    name !== '..' &&
    // eslint-disable-next-line no-control-regex
    !/[\u0000-\u001f]/.test(name)
  );
}

/**
 * Lists every object key under `prefix` (which must end with "/"), following folders, page by page.
 * Returns { keys, truncated, unsafe }. `truncated` is true when MAX_OBJECTS_PER_BUCKET was reached.
 */
export async function listUnderPrefix(storage, bucket, prefix, limit = MAX_OBJECTS_PER_BUCKET) {
  if (typeof prefix !== 'string' || !prefix.endsWith('/') || prefix.length < 3) {
    throw new Error('prefix must be "<id>/"');
  }
  const keys = [];
  let unsafe = 0;
  let truncated = false;
  const walk = async (folder, depth) => {
    let offset = 0;
    for (;;) {
      const page = await storage.from(bucket).list(folder, {
        limit: PAGE_SIZE,
        offset,
        sortBy: { column: 'name', order: 'asc' },
      });
      if (page.error) throw new Error(`list failed: ${page.error.message ?? page.error}`);
      const entries = page.data ?? [];
      for (const entry of entries) {
        if (!safeSegment(entry?.name)) {
          unsafe += 1;
          continue;
        }
        const key = `${folder}/${entry.name}`;
        if (!key.startsWith(prefix)) {
          unsafe += 1;
          continue;
        }
        if (entry.id === null || entry.id === undefined) {
          // A folder (Storage returns folders without an id).
          if (depth < MAX_DEPTH) await walk(key, depth + 1);
          else unsafe += 1;
        } else {
          if (keys.length >= limit) {
            truncated = true;
            return;
          }
          keys.push(key);
        }
        if (truncated) return;
      }
      if (entries.length < PAGE_SIZE) return;
      offset += entries.length;
    }
  };
  await walk(prefix.slice(0, -1), 0);
  return { keys, truncated, unsafe };
}

/**
 * Removes everything under `prefix` in one bucket: list everything first, remove in batches, then list
 * again, up to MAX_PASSES (a delete changes the offsets, so one pass is never trusted). ok is true only
 * when the last listing was empty and nothing failed.
 */
export async function purgePrefix(storage, bucket, prefix) {
  const counts = { listed: 0, removed: 0, failed: 0 };
  for (let pass = 0; pass < MAX_PASSES; pass += 1) {
    const { keys, truncated, unsafe } = await listUnderPrefix(storage, bucket, prefix);
    // L-31: fail closed. An unusual name or a folder deeper than MAX_DEPTH means the listing cannot be
    // trusted to be complete: remove nothing in this bucket and report the account as failed (it stays
    // queued for a human; after 10 attempts it is 'stuck' and L-33 raises an alert).
    if (unsafe > 0) {
      counts.unsafe = unsafe;
      return { ok: false, counts, reason: 'unsafe_path' };
    }
    if (keys.length === 0 && !truncated) return { ok: counts.failed === 0, counts };
    counts.listed += keys.length;
    for (let i = 0; i < keys.length; i += REMOVE_BATCH) {
      const batch = keys.slice(i, i + REMOVE_BATCH);
      // Last line of defense: never hand remove() a key outside the account's prefix.
      if (!batch.every((key) => key.startsWith(prefix))) throw new Error('key outside the account prefix');
      const result = await storage.from(bucket).remove(batch);
      if (result.error) counts.failed += batch.length;
      else counts.removed += Array.isArray(result.data) ? result.data.length : batch.length;
    }
  }
  // Still not empty after MAX_PASSES: leave it queued, the next run continues.
  return { ok: false, counts };
}

function shortId(uid) {
  return typeof uid === 'string' ? `${uid.slice(0, 8)}…` : 'invalid';
}

/**
 * client: { rpc(name, args), storage }. Returns { skipped } or { accounts, done, failed, counts }.
 * Never throws for one bad account.
 */
export async function purgeAccountFiles(client, { maxAccounts = 20, log = () => undefined } = {}) {
  const enabled = await client.rpc('account_file_purge_enabled');
  if (enabled.error) throw new Error(`status failed: ${enabled.error.message ?? enabled.error}`);
  if (enabled.data !== true) {
    log({ event: 'account_file_purge', skipped: 'disabled' });
    return { skipped: 'disabled' };
  }
  const claimed = await client.rpc('account_file_purge_claim', { max_rows: maxAccounts });
  if (claimed.error) throw new Error(`claim failed: ${claimed.error.message ?? claimed.error}`);
  const summary = { accounts: 0, done: 0, failed: 0, counts: { listed: 0, removed: 0, failed: 0 } };
  for (const row of claimed.data ?? []) {
    summary.accounts += 1;
    const uid = row.user_id;
    if (!validUid(uid)) {
      summary.failed += 1;
      await client.rpc('account_file_purge_failed', { target: uid, reason: 'invalid_user_id' });
      continue;
    }
    const prefix = `${uid}/`;
    const perBucket = {};
    let ok = true;
    let reason = '';
    for (const bucket of PURGE_BUCKETS) {
      try {
        const result = await purgePrefix(client.storage, bucket, prefix);
        perBucket[bucket] = result.counts;
        for (const key of Object.keys(summary.counts)) summary.counts[key] += result.counts[key];
        if (!result.ok) {
          ok = false;
          reason ||= result.reason ? `${bucket}_${result.reason}` : `${bucket}_incomplete`;
        }
      } catch (error) {
        ok = false;
        perBucket[bucket] = { error: true };
        reason ||= `${bucket}_error: ${error instanceof Error ? error.message : 'unknown'}`;
      }
    }
    log({ event: 'account_file_purge', user: shortId(uid), ok, buckets: perBucket });
    if (ok) {
      const marked = await client.rpc('account_file_purge_done', { target: uid, removed_counts: perBucket });
      if (marked.error) summary.failed += 1;
      else summary.done += 1;
    } else {
      summary.failed += 1;
      await client.rpc('account_file_purge_failed', { target: uid, reason });
    }
  }
  return summary;
}
