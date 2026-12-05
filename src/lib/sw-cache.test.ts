// @ts-nocheck
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

describe('service worker cache', () => {
  test('activate drops other cache names and the stale files inside the current one', () => {
    const source = readFileSync(join(__dirname, '../../public/sw.js'), 'utf8');
    expect(source).toContain("const CACHE = 'wipe-shell-v58'");
    expect(source).toContain('caches.delete');
    expect(source).toContain('cache.keys()');
    expect(source).toContain('cache.delete');
    expect(source).toContain("key !== CACHE");
  });
});
