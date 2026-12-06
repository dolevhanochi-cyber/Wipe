// @ts-nocheck
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { acceptedPublicPath } from './strip-stored';

describe('private upload staging', () => {
  test('the storage policies match the staging bucket', () => {
    const output = execFileSync(process.execPath, ['supabase/tests/upload-staging.mjs'], {
      cwd: join(__dirname, '../..'),
      encoding: 'utf8',
      timeout: 120000,
    });
    expect(output).toContain('UPLOAD STAGING OK');
    expect(output).not.toMatch(/^FAIL /m);
  }, 120000);

  test('a published path is never the staging object', () => {
    const uid = '11111111-1111-4111-8111-111111111111';
    expect(acceptedPublicPath(uid, `${uid}/new.jpg`)).toBe(`${uid}/new.jpg`);
    expect(acceptedPublicPath(uid, `${uid}/staging.jpg`)).toBe(`${uid}/staging.jpg`);
    expect(acceptedPublicPath(uid, `upload-staging/${uid}/a.jpg`)).toBeNull();
    expect(acceptedPublicPath(uid, `pending/${uid}/a.jpg`)).toBeNull();
    expect(acceptedPublicPath(uid, `other/a.jpg`)).toBeNull();
    const root = join(__dirname, '..');
    const feed = readFileSync(join(root, 'lib/feed.ts'), 'utf8');
    const avatar = readFileSync(join(root, 'lib/auth-actions.ts'), 'utf8');
    expect(feed).toContain("from('upload-staging')");
    expect(feed).toContain('storage_path: path');
    expect(feed).not.toContain('storage_path: stagingPath');
    expect(avatar).toContain("from('upload-staging')");
    expect(avatar).toContain('avatar_url: path');
    expect(avatar).not.toContain('avatar_url: stagingPath');
    expect(feed).toContain("cacheControl: '0'");
    expect(avatar).toContain("cacheControl: '0'");
  });
});
