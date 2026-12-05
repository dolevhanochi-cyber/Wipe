// @ts-nocheck
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

describe('service worker cache', () => {
  test('activate keeps the current shell and falls back to the cached root', () => {
    const source = readFileSync(join(__dirname, '../../public/sw.js'), 'utf8');
    expect(source).toContain("const CACHE = 'wipe-shell-v59'");
    expect(source).toContain("key !== CACHE");
    expect(source).toContain("cache.put('/', response.clone())");
    expect(source).toContain("cache.put('/index.html', response.clone())");
    expect(source).toContain('if (keep.has(path)) return Promise.resolve()');
    expect(source).toContain("caches.match('/index.html')");
    expect(source).toContain("caches.match('/')");
    expect(source).not.toContain('stale.map((request) => cache.delete(request))');
  });
});
