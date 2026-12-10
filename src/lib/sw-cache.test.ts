// @ts-nocheck
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

describe('service worker cache', () => {
  test('activate keeps the current shell and falls back to the cached root', () => {
    const source = readFileSync(join(__dirname, '../../public/sw.js'), 'utf8');
    expect(source).toContain("const CACHE = 'wipe-shell-v65a'");
    expect(source).toContain('const PRECACHE = [];');
    expect(source).toContain("key !== CACHE");
    expect(source).toContain("cache.put('/', response.clone())");
    expect(source).toContain("cache.put('/index.html', response.clone())");
    expect(source).toContain("caches.match('/index.html')");
    expect(source).toContain("caches.match('/')");
    expect(source).not.toContain('cache.delete(request)');
  });

  test('the precache manifest includes lazy route chunks', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'wipe-precache-'));
    const chunk = join(tmp, '_expo', 'static', 'js', 'web');
    mkdirSync(chunk, { recursive: true });
    writeFileSync(join(chunk, '_layout-5fc18aaf.js'), 'lazy');
    writeFileSync(join(tmp, 'sw.js'), readFileSync(join(__dirname, '../../public/sw.js'), 'utf8'));
    execFileSync(process.execPath, ['scripts/precache-manifest.mjs', tmp], {
      cwd: join(__dirname, '../..'),
    });
    const written = readFileSync(join(tmp, 'sw.js'), 'utf8');
    rmSync(tmp, { recursive: true, force: true });
    expect(written).toContain('/_expo/static/js/web/_layout-5fc18aaf.js');
  });
});
