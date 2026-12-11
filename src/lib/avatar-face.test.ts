// @ts-nocheck
/* eslint-disable import/first */
const mockCalls: { table: string; op: string; args: unknown[] }[] = [];
let mockReply: { data: unknown; error: unknown } = { data: [], error: null };

jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    from: (table: string) => {
      const chain = {
        select: (...args) => {
          mockCalls.push({ table, op: 'select', args });
          return chain;
        },
        update: (...args) => {
          mockCalls.push({ table, op: 'update', args });
          return chain;
        },
        in: (...args) => {
          mockCalls.push({ table, op: 'in', args });
          return Promise.resolve(mockReply);
        },
        eq: (...args) => {
          mockCalls.push({ table, op: 'eq', args });
          return Promise.resolve(mockReply);
        },
      };
      return chain;
    },
  }),
}));

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import he from '@/i18n/he.json';
import en from '@/i18n/en.json';
import {
  AVATAR_FACES,
  DEFAULT_AVATAR_FACE,
  loadFaces,
  normalizeFace,
  saveAvatarFace,
} from '@/lib/avatar-face';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { withStarFaces } from '@/lib/weekly-stars';

const root = path.join(__dirname, '../..');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
const config = PRODUCT_CONFIG as { avatarFacesEnabled: boolean };

function withFaces<T>(run: () => Promise<T>): Promise<T> {
  config.avatarFacesEnabled = true;
  return run().finally(() => {
    config.avatarFacesEnabled = false;
  });
}

beforeEach(() => {
  mockCalls.length = 0;
  mockReply = { data: [], error: null };
});

describe('item 62: the avatar is one of the 8 roll faces (decision 24)', () => {
  test('the flag ships off', () => {
    expect(PRODUCT_CONFIG.avatarFacesEnabled).toBe(false);
  });

  test('8 faces, Classic is the default, anything else falls back to it', () => {
    expect([...AVATAR_FACES]).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(DEFAULT_AVATAR_FACE).toBe(1);
    expect(normalizeFace(5)).toBe(5);
    expect(normalizeFace('8')).toBe(8);
    for (const bad of [null, undefined, 0, 9, 2.5, 'x', '', -1]) expect(normalizeFace(bad)).toBe(1);
  });

  test('the same face files as the reactions, all 8 on disk', () => {
    const lib = read('src/lib/avatar-face.ts');
    const names = ['classic', 'smile', 'cool', 'love', 'laugh', 'calm', 'wow', 'star'];
    names.forEach((name, index) => {
      const file = `assets/brand/faces/face-${index + 1}-${name}.webp`;
      expect(lib).toContain(`@/${file}`);
      expect(fs.existsSync(path.join(root, file))).toBe(true);
    });
  });

  test('faces off: no profiles read, no write', async () => {
    expect((await loadFaces(['a'])).size).toBe(0);
    await expect(saveAvatarFace('a', 3)).rejects.toThrow('avatar_faces_disabled');
    expect(mockCalls).toEqual([]);
  });

  test('faces on: one read for the ids, bad values become Classic, an error is an empty map', async () => {
    mockReply = { data: [{ id: 'a', avatar_face: 4 }, { id: 'b', avatar_face: 42 }], error: null };
    const faces = await withFaces(() => loadFaces(['a', 'b', 'a', '']));
    expect([...faces]).toEqual([
      ['a', 4],
      ['b', 1],
    ]);
    expect(mockCalls[0]).toEqual({ table: 'profiles', op: 'select', args: ['id, avatar_face'] });
    expect(mockCalls[1].args).toEqual(['id', ['a', 'b']]);
    mockReply = { data: null, error: { code: '42703', message: 'column profiles.avatar_face does not exist' } };
    expect((await withFaces(() => loadFaces(['a']))).size).toBe(0);
  });

  test('faces on: the owner saves 1..8 only', async () => {
    await withFaces(() => saveAvatarFace('me', 6));
    expect(mockCalls).toEqual([
      { table: 'profiles', op: 'update', args: [{ avatar_face: 6 }] },
      { table: 'profiles', op: 'eq', args: ['id', 'me'] },
    ]);
    mockCalls.length = 0;
    await expect(withFaces(() => saveAvatarFace('me', 9))).rejects.toThrow('avatar_face_invalid');
    expect(mockCalls).toEqual([]);
  });

  test('weekly stars rows get the owner face; an empty map changes nothing', () => {
    const stars = {
      photos: [{ photoId: 'p', rank: 1, likes: 3, ownerId: 'a', username: 'a', displayName: null, avatarUrl: null, storagePath: 'a/p.jpg' }],
      creators: [{ ownerId: 'b', rank: 1, likes: 3, username: 'b', displayName: null, avatarUrl: null }],
      me: null,
    };
    expect(withStarFaces(stars, new Map())).toBe(stars);
    const faced = withStarFaces(stars, new Map([['a', 7]]));
    expect(faced.photos[0].avatarFace).toBe(7);
    expect(faced.creators[0].avatarFace).toBe(1);
  });

  test('every place a person is shown uses UserFace', () => {
    for (const file of [
      'src/components/feed/PhotoCard.tsx',
      'src/app/(app)/(tabs)/stars.tsx',
      'src/app/(app)/(tabs)/profile.tsx',
      'src/app/(app)/(tabs)/settings/blocked.tsx',
    ]) {
      expect(read(file)).toContain('<UserFace');
    }
    expect(read('src/lib/feed.ts')).toContain('loadFaces(ownerIds)');
    expect(read('src/lib/bin.ts')).toContain('loadFaces(ids)');
    expect(read('src/lib/blocks.ts')).toContain('loadFaces(');
    expect(read('src/lib/profile.ts')).toContain('loadFaces([userId])');
  });

  test('onboarding and "החלפת פרצוף" both open the face picker', () => {
    const screen = read('src/app/(app)/avatar.tsx');
    expect(screen).toContain("t(change ? 'avatar.title' : 'onb.avatar_title')");
    expect(screen).toContain('<FacePicker');
    expect(screen).toContain('saveAvatarFace(session.user.id, face)');
    expect(read('src/app/(app)/(tabs)/settings/index.tsx')).toContain("'/avatar?change=1'");
  });

  test('strings in both catalogs', () => {
    for (const catalog of [he, en]) {
      for (const key of ['title', 'sub', 'default_note', 'change', 'my_face', 'choose', 'this_is_me', 'saved', 'aria_option', 'aria_selected']) {
        expect(typeof catalog.avatar[key]).toBe('string');
      }
      expect(typeof catalog.onb.avatar_title).toBe('string');
      expect(typeof catalog.onb.avatar_sub).toBe('string');
      for (const n of AVATAR_FACES) expect(typeof catalog.face[String(n)]).toBe('string');
    }
  });

  test('migration: smallint 1..8, default 1, with a rollback', () => {
    const up = read('supabase/migrations/20261217130000_avatar_face.sql');
    expect(up).toContain('avatar_face smallint not null default 1');
    expect(up).toContain('check (avatar_face between 1 and 8)');
    expect(up).not.toMatch(/storage\.|cron\.|create extension/);
    expect(read('supabase/rollback/20261217130000_avatar_face.down.sql')).toContain('drop column if exists avatar_face');
  });
});

describe('item 62 migration on PGlite', () => {
  test('default 1, owner-only, 1..8, rollback and re-apply', () => {
    const output = execFileSync(process.execPath, ['supabase/tests/avatar-face.mjs'], {
      cwd: root,
      encoding: 'utf8',
      timeout: 120000,
    });
    expect(output).toContain('AVATAR FACE OK');
    expect(output).not.toMatch(/^FAIL /m);
  }, 120000);
});
