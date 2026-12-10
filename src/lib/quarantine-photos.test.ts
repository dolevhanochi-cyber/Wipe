// @ts-nocheck
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  authorized,
  movableKey,
  QUARANTINE_BUCKET,
  quarantineBatch,
  sameSecret,
  SOURCE_BUCKET,
} from '../../supabase/functions/quarantine-photos/quarantine-logic';

const UID = '11111111-1111-4111-8111-111111111111';

function fakeClient({ pending, moveFails = [], existsIn = [], markResult = true }) {
  const calls = { move: [], mark: [], rpc: [] };
  const client = {
    rpc: async (name, args) => {
      calls.rpc.push(name);
      if (name === 'photos_pending_quarantine') return { data: pending, error: null };
      calls.mark.push(args);
      return { data: markResult, error: null };
    },
    storage: {
      from: (bucket) => ({
        move: async (from, to, options) => {
          calls.move.push({ bucket, from, to, options });
          return moveFails.includes(from) ? { error: { message: 'boom' } } : { error: null };
        },
        exists: async (key) => ({ data: existsIn.includes(key), error: null }),
      }),
    },
  };
  return { client, calls };
}

describe('quarantine-photos (M-9)', () => {
  it('only accepts a plain jpeg key of the public bucket', () => {
    expect(movableKey(`${UID}/abc_DEF-1.jpg`)).toBe(true);
    expect(movableKey(`${UID}/abc.jpeg`)).toBe(true);
    expect(movableKey(`quarantine/${UID}/abc.jpg`)).toBe(false);
    expect(movableKey(`${UID}/../x.jpg`)).toBe(false);
    expect(movableKey(`${UID}/a/b.jpg`)).toBe(false);
    expect(movableKey('abc.jpg')).toBe(false);
    expect(movableKey(`${UID}/abc.png`)).toBe(false);
    expect(movableKey(null)).toBe(false);
  });

  it('accepts only the exact service key', () => {
    expect(sameSecret('abc', 'abc')).toBe(true);
    expect(sameSecret('abd', 'abc')).toBe(false);
    expect(sameSecret('ab', 'abc')).toBe(false);
    expect(sameSecret('', '')).toBe(false);
    expect(authorized('Bearer service-key', 'service-key')).toBe(true);
    expect(authorized('Bearer other', 'service-key')).toBe(false);
    expect(authorized('service-key', 'service-key')).toBe(false);
    expect(authorized(null, 'service-key')).toBe(false);
    expect(authorized('Bearer ', '')).toBe(false);
  });

  it('moves each file to the private bucket under the same key, then marks the row', async () => {
    const key = `${UID}/one.jpg`;
    const { client, calls } = fakeClient({ pending: [{ photo_id: 'p1', owner_id: UID, storage_path: key }] });
    const result = await quarantineBatch(client);
    expect(result).toEqual({ moved: 1, already: 0, failed: 0, skipped: 0 });
    expect(calls.move).toEqual([
      { bucket: SOURCE_BUCKET, from: key, to: key, options: { destinationBucket: QUARANTINE_BUCKET } },
    ]);
    expect(calls.mark).toEqual([{ target: 'p1', moved_key: key }]);
  });

  it('does not mark a row when the move failed and the file is not in quarantine', async () => {
    const key = `${UID}/one.jpg`;
    const { client, calls } = fakeClient({
      pending: [{ photo_id: 'p1', owner_id: UID, storage_path: key }],
      moveFails: [key],
    });
    expect(await quarantineBatch(client)).toEqual({ moved: 0, already: 0, failed: 1, skipped: 0 });
    expect(calls.mark).toEqual([]);
  });

  it('finishes a half-done move (file already in quarantine) and skips unsafe keys', async () => {
    const key = `${UID}/one.jpg`;
    const { client, calls } = fakeClient({
      pending: [
        { photo_id: 'p1', owner_id: UID, storage_path: key },
        { photo_id: 'p2', owner_id: UID, storage_path: `${UID}/../evil.jpg` },
      ],
      moveFails: [key],
      existsIn: [key],
    });
    expect(await quarantineBatch(client)).toEqual({ moved: 1, already: 1, failed: 0, skipped: 1 });
    expect(calls.mark).toEqual([{ target: 'p1', moved_key: key }]);
    expect(calls.move).toHaveLength(1);
  });

  it('counts a refused row update as failed and a list error throws', async () => {
    const key = `${UID}/one.jpg`;
    const refused = fakeClient({ pending: [{ photo_id: 'p1', owner_id: UID, storage_path: key }], markResult: false });
    expect((await quarantineBatch(refused.client)).failed).toBe(1);
    const broken = { rpc: async () => ({ data: null, error: { message: 'denied' } }), storage: {} };
    await expect(quarantineBatch(broken)).rejects.toThrow('list failed');
  });

  it('never deletes: no remove, delete or bucket call in the function sources', () => {
    for (const file of ['quarantine-logic.ts', 'index.ts']) {
      const source = readFileSync(join(__dirname, '../../supabase/functions/quarantine-photos', file), 'utf8');
      const code = source
        .split('\n')
        .filter((line) => !line.trim().startsWith('//'))
        .join('\n');
      expect(code).not.toMatch(/\.remove\(|\.delete\(|deleteBucket|emptyBucket|\.update\(|\.upsert\(/);
    }
  });
});
