/* eslint-disable import/first */
jest.mock('@/lib/supabase', () => ({
  getSupabase: () => {
    throw new Error('blocks table must not be queried');
  },
}));

import { blockUser, feedWithoutOwner, loadBlockList, unblockUser } from '@/lib/blocks';
import { PRODUCT_CONFIG } from '@/lib/product-config';

describe('blocking stays off the live schema', () => {
  test('a disabled flag never asks Supabase for the blocks table', async () => {
    expect(PRODUCT_CONFIG.blockingEnabled).toBe(false);
    await expect(blockUser('a', 'b')).rejects.toThrow('blocking_disabled');
    await expect(unblockUser('a', 'b')).rejects.toThrow('blocking_disabled');
    await expect(loadBlockList()).rejects.toThrow('blocking_disabled');
  });

  test('a block hides every photo from that person, and undo can put them back', () => {
    const photos = [
      { id: '1', owner_id: 'ada' },
      { id: '2', owner_id: 'bea' },
      { id: '3', owner_id: 'ada' },
    ];
    const split = feedWithoutOwner(photos, 'ada');
    expect(split.visible.map((item) => item.id)).toEqual(['2']);
    expect(split.hidden.map((item) => item.id)).toEqual(['1', '3']);
  });
});
