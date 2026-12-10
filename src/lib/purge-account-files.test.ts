// @ts-nocheck
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import {
  listUnderPrefix,
  MAX_PASSES,
  PAGE_SIZE,
  PURGE_BUCKETS,
  purgeAccountFiles,
  purgePrefix,
  safeSegment,
  validUid,
} from '../../supabase/functions/purge-account-files/purge-logic';

const UID = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

/**
 * A mocked Supabase Storage client. `objects` is { bucket: Set(keys) }.
 * list(path, { limit, offset }) follows the real semantics: the entries directly inside the folder
 * `path` (files have an id, folders do not). In `naive` mode it behaves like a broken listing that
 * matches by plain string prefix and returns full keys, to prove the code does not rely on the listing.
 */
function mockStorage(objects, { naive = false, removeFails = new Set(), listCalls = [], removeCalls = [] } = {}) {
  return {
    listCalls,
    removeCalls,
    from(bucket) {
      return {
        async list(path, options = {}) {
          listCalls.push({ bucket, path, offset: options.offset ?? 0, limit: options.limit });
          const keys = [...(objects[bucket] ?? [])].sort();
          let entries;
          if (naive) {
            entries = keys.filter((key) => key.startsWith(path)).map((key) => ({ name: key, id: 'x' }));
          } else {
            const seen = new Set();
            entries = [];
            for (const key of keys) {
              if (!key.startsWith(`${path}/`)) continue;
              const rest = key.slice(path.length + 1);
              const [first, ...more] = rest.split('/');
              if (more.length === 0) entries.push({ name: first, id: `id-${key}` });
              else if (!seen.has(first)) {
                seen.add(first);
                entries.push({ name: first, id: null });
              }
            }
          }
          const offset = options.offset ?? 0;
          return { data: entries.slice(offset, offset + (options.limit ?? 100)), error: null };
        },
        async remove(batch) {
          removeCalls.push({ bucket, keys: [...batch] });
          if (batch.some((key) => removeFails.has(key))) return { data: null, error: { message: 'boom' } };
          const removed = batch.filter((key) => objects[bucket]?.delete(key));
          return { data: removed.map((name) => ({ name })), error: null };
        },
      };
    },
  };
}

function mockClient({ enabled = true, queue = [UID], objects, storageOptions }) {
  const calls = { rpc: [], done: [], failed: [] };
  const storage = mockStorage(objects, storageOptions);
  const client = {
    storage,
    rpc: async (name, args) => {
      calls.rpc.push(name);
      if (name === 'account_file_purge_enabled') return { data: enabled, error: null };
      if (name === 'account_file_purge_claim') {
        const rows = enabled ? queue.map((id) => ({ user_id: id, attempts: 1 })) : [];
        return { data: rows, error: null };
      }
      if (name === 'account_file_purge_done') {
        calls.done.push(args);
        return { data: true, error: null };
      }
      if (name === 'account_file_purge_failed') {
        calls.failed.push(args);
        return { data: true, error: null };
      }
      return { data: null, error: { message: 'unknown rpc' } };
    },
  };
  return { client, calls, storage };
}

const fileSet = (...keys) => new Set(keys);
const many = (uid, n, folder = '') => Array.from({ length: n }, (_, i) => `${uid}/${folder}f${String(i).padStart(4, '0')}.jpg`);

describe('M-10 purge account files', () => {
  test('validates ids and listed names', () => {
    expect(validUid(UID)).toBe(true);
    expect(validUid('abc')).toBe(false);
    expect(validUid(`${UID}/`)).toBe(false);
    expect(validUid(`${UID}x`)).toBe(false);
    expect(validUid(null)).toBe(false);
    for (const bad of ['', '.', '..', 'a/b', 'a\\b', 'a\nb', null, 5]) expect(safeSegment(bad)).toBe(false);
    expect(safeSegment('photo_1-2.jpg')).toBe(true);
  });

  test('pagination: more than one page, nested folders, everything under the prefix is removed', async () => {
    const photos = fileSet(...many(UID, 250), ...many(UID, 30, 'sub/'), `${UID}/sub/deeper/x.jpg`);
    const objects = { photos, avatars: fileSet(), quarantine: fileSet() };
    const storage = mockStorage(objects);
    const result = await purgePrefix(storage, 'photos', `${UID}/`);
    expect(result.ok).toBe(true);
    expect(result.counts.removed).toBe(281);
    expect(photos.size).toBe(0);
    const offsets = storage.listCalls.filter((c) => c.path === UID).map((c) => c.offset);
    expect(offsets.slice(0, 3)).toEqual([0, 100, 200]);
    expect(storage.listCalls.some((c) => c.path === `${UID}/sub/deeper`)).toBe(true);
    // batches of at most 100 keys
    expect(Math.max(...storage.removeCalls.map((c) => c.keys.length))).toBeLessThanOrEqual(100);
    // exactly PAGE_SIZE entries on a page ends with one more (empty) page, not an endless loop
    expect(PAGE_SIZE).toBe(100);
  });

  test('a page that is exactly full is followed by one more list call, then stops', async () => {
    const objects = { photos: fileSet(...many(UID, 100)) };
    const storage = mockStorage(objects);
    const listed = await listUnderPrefix(storage, 'photos', `${UID}/`);
    expect(listed.keys).toHaveLength(100);
    expect(storage.listCalls.map((c) => c.offset)).toEqual([0, 100]);
  });

  test('all four buckets are purged; other buckets and other users are not touched', async () => {
    const objects = {
      photos: fileSet(`${UID}/a.jpg`, `${OTHER}/a.jpg`),
      avatars: fileSet(`${UID}/avatar.jpg`, `${OTHER}/avatar.jpg`),
      quarantine: fileSet(`${UID}/q.jpg`, `${OTHER}/q.jpg`),
      'upload-staging': fileSet(`${UID}/staged.jpg`, `${UID}/sub/staged2.png`, `${OTHER}/staged.jpg`),
      other: fileSet(`${UID}/x.jpg`),
    };
    const { client, calls, storage } = mockClient({ objects });
    const result = await purgeAccountFiles(client);
    expect(PURGE_BUCKETS).toEqual(['photos', 'avatars', 'quarantine', 'upload-staging']);
    expect(result).toMatchObject({ accounts: 1, done: 1, failed: 0 });
    expect(result.counts.removed).toBe(5);
    expect([...objects.photos]).toEqual([`${OTHER}/a.jpg`]);
    expect([...objects.avatars]).toEqual([`${OTHER}/avatar.jpg`]);
    expect([...objects.quarantine]).toEqual([`${OTHER}/q.jpg`]);
    expect([...objects['upload-staging']]).toEqual([`${OTHER}/staged.jpg`]);
    expect([...objects.other]).toEqual([`${UID}/x.jpg`]);
    expect([...new Set(storage.listCalls.map((c) => c.bucket))].sort()).toEqual(['avatars', 'photos', 'quarantine', 'upload-staging']);
    expect(storage.removeCalls.every((c) => c.keys.every((key) => key.startsWith(`${UID}/`)))).toBe(true);
    expect(calls.done).toHaveLength(1);
    expect(calls.done[0].target).toBe(UID);
    expect(Object.keys(calls.done[0].removed_counts).sort()).toEqual(['avatars', 'photos', 'quarantine', 'upload-staging']);
  });

  test('flag off: no claim, no list, no remove', async () => {
    const objects = { photos: fileSet(`${UID}/a.jpg`), avatars: fileSet(), quarantine: fileSet() };
    for (const enabled of [false, null, 'true', 1]) {
      const { client, calls, storage } = mockClient({ enabled, objects });
      const result = await purgeAccountFiles(client);
      expect(result).toEqual({ skipped: 'disabled' });
      expect(calls.rpc).toEqual(['account_file_purge_enabled']);
      expect(storage.listCalls).toHaveLength(0);
      expect(storage.removeCalls).toHaveLength(0);
    }
    expect(objects.photos.size).toBe(1);
  });

  test('prefix boundary: uid "abc" never matches "abcd/" (even if the listing is wrong)', async () => {
    const make = () => ({
      photos: fileSet('abc/1.jpg', 'abc/sub/2.jpg', 'abcd/3.jpg', 'abcd/sub/4.jpg', 'ab/5.jpg', 'abc.jpg'),
    });
    // a correct listing
    let objects = make();
    let storage = mockStorage(objects);
    let result = await purgePrefix(storage, 'photos', 'abc/');
    expect(result.ok).toBe(true);
    expect([...objects.photos].sort()).toEqual(['ab/5.jpg', 'abc.jpg', 'abcd/3.jpg', 'abcd/sub/4.jpg']);
    // a broken listing that matches by plain string prefix and returns full keys
    objects = make();
    storage = mockStorage(objects, { naive: true });
    result = await purgePrefix(storage, 'photos', 'abc/');
    for (const call of storage.removeCalls) {
      expect(call.keys.every((key) => key.startsWith('abc/'))).toBe(true);
      expect(call.keys.some((key) => key.startsWith('abcd/'))).toBe(false);
    }
    expect(objects.photos.has('abcd/3.jpg')).toBe(true);
    expect(objects.photos.has('abcd/sub/4.jpg')).toBe(true);
    // a prefix without the slash is refused outright
    await expect(listUnderPrefix(storage, 'photos', 'abc')).rejects.toThrow('prefix');
  });

  test('prefix boundary in upload-staging: uid "abc" never matches "abcd/" (even if the listing is wrong)', async () => {
    for (const naive of [false, true]) {
      const objects = {
        'upload-staging': fileSet('abc/1.jpg', 'abc/sub/2.jpg', 'abcd/3.jpg', 'abcd/sub/4.jpg', 'ab/5.jpg', 'abc.jpg'),
      };
      const storage = mockStorage(objects, { naive });
      await purgePrefix(storage, 'upload-staging', 'abc/');
      for (const call of storage.removeCalls) {
        expect(call.keys.every((key) => key.startsWith('abc/'))).toBe(true);
        expect(call.keys.some((key) => key.startsWith('abcd/'))).toBe(false);
      }
      expect(objects['upload-staging'].has('abcd/3.jpg')).toBe(true);
      expect(objects['upload-staging'].has('abcd/sub/4.jpg')).toBe(true);
      if (!naive) {
        expect([...objects['upload-staging']].sort()).toEqual(['ab/5.jpg', 'abc.jpg', 'abcd/3.jpg', 'abcd/sub/4.jpg']);
      }
    }
  });

  test('flag off: upload-staging is not listed or removed either', async () => {
    const objects = { photos: fileSet(), avatars: fileSet(), quarantine: fileSet(), 'upload-staging': fileSet(`${UID}/s.jpg`) };
    const { client, storage } = mockClient({ enabled: false, objects });
    expect(await purgeAccountFiles(client)).toEqual({ skipped: 'disabled' });
    expect(storage.listCalls).toHaveLength(0);
    expect(storage.removeCalls).toHaveLength(0);
    expect(objects['upload-staging'].size).toBe(1);
  });

  test('idempotent: a second run lists nothing, removes nothing, and still finishes', async () => {
    const objects = { photos: fileSet(`${UID}/a.jpg`), avatars: fileSet(`${UID}/b.jpg`), quarantine: fileSet() };
    const first = mockClient({ objects });
    await purgeAccountFiles(first.client);
    const second = mockClient({ objects });
    const result = await purgeAccountFiles(second.client);
    expect(result).toMatchObject({ accounts: 1, done: 1, failed: 0 });
    expect(result.counts).toEqual({ listed: 0, removed: 0, failed: 0 });
    expect(second.storage.removeCalls).toHaveLength(0);
  });

  test('retry-safe: a failed remove leaves the account queued, the next run finishes it', async () => {
    const objects = { photos: fileSet(`${UID}/a.jpg`, `${UID}/b.jpg`), avatars: fileSet(), quarantine: fileSet(`${UID}/q.jpg`) };
    const broken = mockClient({ objects, storageOptions: { removeFails: new Set([`${UID}/a.jpg`]) } });
    const first = await purgeAccountFiles(broken.client);
    expect(first).toMatchObject({ done: 0, failed: 1 });
    expect(broken.calls.done).toHaveLength(0);
    expect(broken.calls.failed).toHaveLength(1);
    expect(broken.calls.failed[0].target).toBe(UID);
    expect(broken.calls.failed[0].reason).toContain('photos');
    expect(objects.quarantine.size).toBe(0); // the other buckets were still cleaned
    const retry = mockClient({ objects });
    const second = await purgeAccountFiles(retry.client);
    expect(second).toMatchObject({ done: 1, failed: 0 });
    expect(objects.photos.size).toBe(0);
  });

  test('a list error fails that account only; the others go on', async () => {
    const objects = { photos: fileSet(`${OTHER}/a.jpg`), avatars: fileSet(), quarantine: fileSet() };
    const { client, calls, storage } = mockClient({ objects, queue: [UID, OTHER] });
    const original = storage.from.bind(storage);
    storage.from = (bucket) => {
      const api = original(bucket);
      return {
        ...api,
        list: async (path, options) =>
          path.startsWith(UID) ? { data: null, error: { message: 'storage down' } } : api.list(path, options),
      };
    };
    const result = await purgeAccountFiles(client);
    expect(result).toMatchObject({ accounts: 2, done: 1, failed: 1 });
    expect(calls.failed[0].target).toBe(UID);
    expect(calls.done[0].target).toBe(OTHER);
  });

  test('an invalid user id from the queue is failed without touching Storage', async () => {
    const objects = { photos: fileSet('abc/1.jpg'), avatars: fileSet(), quarantine: fileSet() };
    const { client, calls, storage } = mockClient({ objects, queue: ['abc'] });
    const result = await purgeAccountFiles(client);
    expect(result).toMatchObject({ failed: 1, done: 0 });
    expect(calls.failed[0].reason).toBe('invalid_user_id');
    expect(storage.listCalls).toHaveLength(0);
    expect(objects.photos.size).toBe(1);
  });

  test('stops after MAX_PASSES if a bucket never empties (left queued, no endless loop)', async () => {
    const objects = { photos: fileSet(`${UID}/a.jpg`) };
    const storage = mockStorage(objects);
    const original = storage.from('photos').remove;
    storage.from = (bucket) => ({ ...mockStorage(objects).from(bucket), remove: async (batch) => ({ data: [], error: null }) });
    const result = await purgePrefix(storage, 'photos', `${UID}/`);
    expect(result.ok).toBe(false);
    expect(typeof original).toBe('function');
    expect(MAX_PASSES).toBe(5);
  });

  test('logs counts only: no file name and no whole user id', async () => {
    const objects = { photos: fileSet(`${UID}/secret-name.jpg`), avatars: fileSet(), quarantine: fileSet() };
    const { client } = mockClient({ objects });
    const lines = [];
    await purgeAccountFiles(client, { log: (line) => lines.push(JSON.stringify(line)) });
    const text = lines.join('\n');
    expect(lines.length).toBeGreaterThan(0);
    expect(text).toContain('"removed":1');
    expect(text).not.toContain('secret-name');
    expect(text).not.toContain(UID);
  });

  test('source: only the four buckets, no service key header, retention is config only', () => {
    const root = join(__dirname, '../..');
    const logic = readFileSync(join(root, 'supabase/functions/purge-account-files/purge-logic.ts'), 'utf8');
    expect(logic).toContain("export const PURGE_BUCKETS = ['photos', 'avatars', 'quarantine', 'upload-staging'];");
    const index = readFileSync(join(root, 'supabase/functions/purge-account-files/index.ts'), 'utf8');
    expect(index).toContain('cronAuthStatus');
    expect(index).not.toMatch(/Authorization/);
    // nothing but the migration and the docs mentions the retention value: no code deletes by age
    const walk = (dir) =>
      readdirSync(dir).flatMap((name) => {
        const full = join(dir, name);
        if (name === 'node_modules' || name === '.git') return [];
        return statSync(full).isDirectory() ? walk(full) : [full];
      });
    const users = [...walk(join(root, 'src')), ...walk(join(root, 'supabase/functions')), ...walk(join(root, 'scripts'))].filter(
      (file) => !/\.test\.tsx?$/.test(file) && readFileSync(file, 'utf8').includes('quarantine_retention_days'),
    );
    expect(users).toEqual([]);
  });

  // L-31: fail closed
  test('L-31: an unusual name under the prefix removes nothing in that bucket and fails the account', async () => {
    const objects = {
      photos: fileSet(`${UID}/ok.jpg`, `${UID}/..`, `${UID}/a\\b.jpg`),
      avatars: fileSet(),
      quarantine: fileSet(),
      'upload-staging': fileSet(),
    };
    const { client, calls, storage } = mockClient({ objects });
    const result = await purgeAccountFiles(client);
    expect(result).toMatchObject({ accounts: 1, done: 0, failed: 1 });
    expect(storage.removeCalls.filter((c) => c.bucket === 'photos')).toHaveLength(0);
    expect(objects.photos.size).toBe(3);
    expect(calls.done).toHaveLength(0);
    expect(calls.failed[0].reason).toBe('photos_unsafe_path');
  });

  test('L-31: a folder deeper than MAX_DEPTH removes nothing and fails the account', async () => {
    const deep = `${UID}/a/b/c/d/e/f.jpg`;
    const objects = { photos: fileSet(`${UID}/ok.jpg`, deep), avatars: fileSet(), quarantine: fileSet(), 'upload-staging': fileSet() };
    const { client, calls, storage } = mockClient({ objects });
    const result = await purgeAccountFiles(client);
    expect(result).toMatchObject({ done: 0, failed: 1 });
    expect(storage.removeCalls).toHaveLength(0);
    expect(calls.failed[0].reason).toBe('photos_unsafe_path');
  });

  test('L-31: a normal nested folder (within the depth) is still purged', async () => {
    const objects = { photos: fileSet(`${UID}/a/b/c.jpg`), avatars: fileSet(), quarantine: fileSet(), 'upload-staging': fileSet() };
    const { client } = mockClient({ objects });
    expect(await purgeAccountFiles(client)).toMatchObject({ done: 1, failed: 0 });
    expect(objects.photos.size).toBe(0);
  });
});
