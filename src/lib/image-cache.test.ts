// @ts-nocheck
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PUBLIC_IMAGE_CACHE_SECONDS } from './image-cache';

const root = join(__dirname, '../..');

describe('r24 (4) direct uploads set an explicit image cache', () => {
  test('same value as the server strip path (L-27), well under the 3600 Storage default', () => {
    const server = readFileSync(join(root, 'supabase/functions/strip-photo-exif/strip-bytes.ts'), 'utf8');
    const value = Number(/export const IMAGE_CACHE_SECONDS = (\d+);/.exec(server)?.[1]);
    expect(PUBLIC_IMAGE_CACHE_SECONDS).toBe(value);
    expect(PUBLIC_IMAGE_CACHE_SECONDS).toBeLessThan(3600);
  });

  test.each([
    ['src/lib/feed.ts', "from('photos')"],
    ['src/lib/auth-actions.ts', "from('avatars')"],
  ])('%s: every upload sets cacheControl', (file, bucket) => {
    const source = readFileSync(join(root, file), 'utf8');
    const calls = source.split('.upload(').slice(1).map((rest) => rest.slice(0, rest.indexOf('})')));
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) expect(call).toMatch(/cacheControl: /);
    const direct = calls.filter((call) => !call.includes("cacheControl: '0'"));
    expect(direct.length).toBeGreaterThan(0);
    for (const call of direct) expect(call).toContain('cacheControl: String(PUBLIC_IMAGE_CACHE_SECONDS)');
    expect(source).toContain(bucket);
  });
});
