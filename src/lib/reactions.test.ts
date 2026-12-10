// @ts-nocheck
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

jest.mock('@/lib/supabase', () => {
  const state = { rpc: [], answer: { data: null, error: null }, rows: { data: [], error: null } };
  return {
    state,
    getSupabase: () => ({
      rpc: async (name, args) => {
        state.rpc.push({ name, args });
        return state.answer;
      },
      from: (table) => ({
        select: () => ({ in: async () => ({ ...state.rows, table }) }),
      }),
    }),
  };
});

import { PRODUCT_CONFIG } from '@/lib/product-config';
import { feedPhotoFields } from '@/lib/photo-rules';
import { applyReaction, loadMyReactions, nextReaction, reactionChips, setReaction } from '@/lib/reactions';

const mocked = jest.requireMock('@/lib/supabase');
const root = join(__dirname, '../..');

describe('reactions (decision 27)', () => {
  test('the database keeps one per user, no names, no own photo, 30 a minute, and no face 7', () => {
    const output = execFileSync(process.execPath, ['supabase/tests/reactions.mjs'], {
      cwd: root,
      encoding: 'utf8',
      timeout: 120000,
    });
    expect(output).toContain('REACTIONS OK');
    expect(output).not.toMatch(/^FAIL /m);
  }, 120000);

  test('the migration has a rollback and the client flag waits for it', () => {
    const down = readFileSync(join(root, 'supabase/rollback/20261211130000_reactions.down.sql'), 'utf8');
    expect(down).toContain('drop table if exists public.reactions');
    // v7.4 launch flags: reactions are on.
    expect(PRODUCT_CONFIG.reactionsEnabled).toBe(true);
    expect(PRODUCT_CONFIG.reactionFaces).toEqual([1, 2, 3, 4, 5, 6, 8]);
    Object.assign(PRODUCT_CONFIG, { reactionsEnabled: false });
    expect(feedPhotoFields()).not.toContain('reaction_counts');
    Object.assign(PRODUCT_CONFIG, { reactionsEnabled: true });
    expect(feedPhotoFields()).toContain('reaction_counts');
  });

  test('same face removes, another face switches', () => {
    expect(nextReaction(null, 4)).toBe(4);
    expect(nextReaction(4, 4)).toBeNull();
    expect(nextReaction(4, 2)).toBe(2);
  });

  test('counts drop zero and face 7, and sort biggest first', () => {
    expect(reactionChips({ 2: 6, 4: 12, 7: 50, 1: 0, 8: 3 })).toEqual([
      { face: 4, n: 12 },
      { face: 2, n: 6 },
      { face: 8, n: 3 },
    ]);
    expect(applyReaction({ 4: 1, 2: 3 }, 4, 2)).toEqual({ 2: 4 });
    expect(applyReaction({}, null, 1)).toEqual({ 1: 1 });
  });

  test('setReaction sends null to remove and reads the server counts', async () => {
    mocked.state.rpc.length = 0;
    mocked.state.answer = { data: [{ reaction_counts: { 2: 1 }, my_face: null }], error: null };
    await expect(setReaction('p1', null)).resolves.toEqual({ counts: { 2: 1 }, myFace: null });
    expect(mocked.state.rpc[0]).toEqual({ name: 'set_reaction', args: { target: 'p1', chosen: null } });
    mocked.state.answer = { data: null, error: { message: 'reaction_own_photo' } };
    await expect(setReaction('p1', 1)).rejects.toThrow();
  });

  test('own faces load from the reactions table, and a failure only hides the ring', async () => {
    mocked.state.rows = { data: [{ photo_id: 'p1', face: 5 }], error: null };
    expect((await loadMyReactions(['p1'])).get('p1')).toBe(5);
    mocked.state.rows = { data: null, error: { message: 'relation does not exist' } };
    expect((await loadMyReactions(['p1'])).size).toBe(0);
  });
});
