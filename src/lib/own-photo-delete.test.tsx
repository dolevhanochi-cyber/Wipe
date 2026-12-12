// @ts-nocheck
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, create } from 'react-test-renderer';

import { OwnPhotoDeleteConfirm } from '@/components/OwnPhotoDelete';
import { BinOwnerCard } from '@/components/bin/BinOwnerCard';
import he from '@/i18n/he.json';
import en from '@/i18n/en.json';
import { canDeleteOwnPhoto, deleteOwnPhoto } from '@/lib/own-photo-delete';
import { PRODUCT_CONFIG } from '@/lib/product-config';

// jest.mock calls are hoisted above the imports.

jest.mock('@/lib/supabase', () => {
  const state = { rpc: [], answer: { data: null, error: null } };
  return {
    state,
    getSupabase: () => ({
      rpc: async (name, args) => {
        state.rpc.push({ name, args });
        return state.answer;
      },
      storage: { from: () => ({ getPublicUrl: (path) => ({ data: { publicUrl: `https://x.test/${path}` } }) }) },
    }),
  };
});
jest.mock('@/lib/env', () => ({
  ...jest.requireActual('@/lib/env'),
  getSupabaseConfigStatus: () => 'ok',
}));

const mocked = jest.requireMock('@/lib/supabase');
const root = join(__dirname, '../..');
const read = (file) => readFileSync(join(root, file), 'utf8');
const get = (catalog, key) => key.split('.').reduce((node, part) => node?.[part], catalog);
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
const setFlag = (on) => { PRODUCT_CONFIG.ownPhotoDeleteEnabled = on; };

const binItem = {
  photo: {
    id: 'p1', owner_id: 'me', storage_path: 'me/p1.jpg', stage: 'new', likes_count: 4, created_at: new Date().toISOString(),
    bin_entered_at: new Date().toISOString(), bin_ends_at: new Date(Date.now() + 3600000).toISOString(), username: 'me',
  },
  progress: { likesInBin: 1, goal: 5, missing: 4, ratio: 0.2 },
  frozenDowns: 2,
};

describe('v7.8a item 1: delete one of my own photos (gap X2)', () => {
  afterEach(() => {
    setFlag(false);
    mocked.state.rpc = [];
    mocked.state.answer = { data: null, error: null };
  });

  test('the database: owner only, soft delete, no upload or live slot comes back (PGlite)', () => {
    const output = execFileSync(process.execPath, ['supabase/tests/own-photo-delete.mjs'], {
      cwd: root,
      encoding: 'utf8',
      timeout: 120000,
    });
    expect(output).toContain('OWN PHOTO DELETE OK');
    expect(output).not.toMatch(/^FAIL /m);
  }, 120000);

  test('the migration has a rollback in the chain, and the flag waits for it', () => {
    expect(existsSync(join(root, 'supabase/rollback/20261218120000_own_photo_delete.down.sql'))).toBe(true);
    expect(read('supabase/tests/rollback-chain.mjs')).toContain("'20261218120000_own_photo_delete.down.sql'");
    const sql = read('supabase/migrations/20261218120000_own_photo_delete.sql').replace(/--.*$/gm, '');
    expect(sql).not.toMatch(/\bdelete\s+from\b/i);
    expect(sql).not.toMatch(/storage\./);
    expect(PRODUCT_CONFIG.ownPhotoDeleteEnabled).toBe(false);
  });

  test('who may delete: only the owner, never a demo, a preview, or a photo hidden for review', () => {
    expect(canDeleteOwnPhoto('me', { owner_id: 'me' })).toBe(false); // flag off
    setFlag(true);
    expect(canDeleteOwnPhoto('me', { owner_id: 'me' })).toBe(true);
    expect(canDeleteOwnPhoto('other', { owner_id: 'me' })).toBe(false);
    expect(canDeleteOwnPhoto(null, { owner_id: 'me' })).toBe(false);
    expect(canDeleteOwnPhoto('preview', { owner_id: 'preview' })).toBe(false);
    expect(canDeleteOwnPhoto('me', { owner_id: 'me', demo: true })).toBe(false);
    expect(canDeleteOwnPhoto('me', { owner_id: 'me', hidden_at: '2026-12-12T10:00:00Z' })).toBe(false);
  });

  test('no request while the flag is off; with it on, one RPC with the photo id', async () => {
    await expect(deleteOwnPhoto('p1')).rejects.toThrow();
    expect(mocked.state.rpc).toEqual([]);
    setFlag(true);
    await deleteOwnPhoto('p1');
    expect(mocked.state.rpc).toEqual([{ name: 'delete_own_photo', args: { target: 'p1' } }]);
  });

  test('confirm: cancel sends nothing; delete sends once and reports back; a failure stays with a message', async () => {
    setFlag(true);
    let deleted = 0;
    let cancelled = 0;
    let tree;
    act(() => {
      tree = create(<OwnPhotoDeleteConfirm photoId="p1" onDeleted={() => (deleted += 1)} onCancel={() => (cancelled += 1)} />);
    });
    const find = (id) => tree.root.findAll((node) => node.props.testID === id && node.props.onPress)[0];
    act(() => find('own-delete-cancel-p1').props.onPress());
    expect(cancelled).toBe(1);
    expect(mocked.state.rpc).toEqual([]);
    act(() => find('own-delete-yes-p1').props.onPress());
    await flush();
    expect(mocked.state.rpc).toHaveLength(1);
    expect(deleted).toBe(1);

    mocked.state.answer = { data: null, error: { message: 'photo_under_review' } };
    act(() => find('own-delete-yes-p1').props.onPress());
    await flush();
    expect(deleted).toBe(1);
    expect(tree.root.findAll((node) => node.props.testID === 'own-delete-error-p1').length).toBeGreaterThan(0);
  });

  test('bin: the owner card has "הסרה עכשיו" only with the flag on (spec 3, point 9)', async () => {
    let tree;
    act(() => {
      tree = create(<BinOwnerCard item={binItem} nowMs={Date.now()} onRemoved={() => {}} />);
    });
    expect(tree.root.findAll((node) => node.props.testID === 'bin-remove-now')).toHaveLength(0);
    setFlag(true);
    let removed = 0;
    act(() => {
      tree.update(<BinOwnerCard item={binItem} nowMs={Date.now()} onRemoved={() => (removed += 1)} />);
    });
    const open = tree.root.findAll((node) => node.props.testID === 'bin-remove-now' && node.props.onPress)[0];
    act(() => open.props.onPress());
    const yes = tree.root.findAll((node) => node.props.testID === 'own-delete-yes-p1' && node.props.onPress)[0];
    act(() => yes.props.onPress());
    await flush();
    expect(mocked.state.rpc).toEqual([{ name: 'delete_own_photo', args: { target: 'p1' } }]);
    expect(removed).toBe(1);
  });

  test('feed card: the owner "···" opens delete, others keep report; the feed drops the photo and says so', () => {
    const card = read('src/components/feed/PhotoCard.tsx');
    expect(card).toContain('testID={`own-menu-open-${photo.id}`}');
    expect(card).toContain('const canDelete = canDeleteOwnPhoto(viewerId, photo);');
    expect(card).toContain('onDeleted?.(photo);');
    const home = read('src/app/(app)/(tabs)/index.tsx');
    expect(home).toContain("t('toast.photo_deleted')");
    expect(home).toContain('current.filter((item) => item.id !== deleted.id)');
    expect(home).toContain('current.filter((item) => item.photo.id !== removed.photo.id)');
  });

  test('wording: existing keys plus three new ones, in both languages', () => {
    for (const key of ['common.delete', 'common.cancel', 'toast.photo_deleted', 'photo.delete_confirm_title', 'photo.delete_confirm_sub', 'bin.remove_now']) {
      expect(typeof get(he, key)).toBe('string');
      expect(typeof get(en, key)).toBe('string');
    }
    expect(he.bin.remove_now).toBe('הסרה עכשיו');
  });
});
