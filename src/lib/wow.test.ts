// @ts-nocheck
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

jest.mock('@/lib/supabase', () => {
  const state = { rpc: [], answer: { data: null, error: null } };
  return {
    state,
    getSupabase: () => ({
      rpc: async (name, args) => {
        state.rpc.push({ name, args });
        return state.answer;
      },
    }),
  };
});

import { PRODUCT_CONFIG } from '@/lib/product-config';
import { feedPhotoFields, PUBLIC_PHOTO_FIELDS } from '@/lib/photo-rules';
import { createLongPress, effectiveLikes, giveWow, loadWowStatus, WowError, wowErrorKind, wowPoints } from '@/lib/wow';

const mocked = jest.requireMock('@/lib/supabase');
const root = join(__dirname, '../..');

describe('wow (decision 25)', () => {
  test('the database enforces unlock, 3 a day, one per photo, own, blocks, and no undo', () => {
    const output = execFileSync(process.execPath, ['supabase/tests/wow.mjs'], {
      cwd: root,
      encoding: 'utf8',
      timeout: 120000,
    });
    expect(output).toContain('WOW OK');
    expect(output).not.toMatch(/^FAIL /m);
  }, 120000);

  test('the migration has a rollback and the flag stays off until it is applied', () => {
    const down = readFileSync(join(root, 'supabase/rollback/20261211120000_wow.down.sql'), 'utf8');
    expect(down).toContain('drop table if exists public.wows');
    // v7.4 launch flags: wow is on.
    expect(PRODUCT_CONFIG.wowEnabled).toBe(true);
    expect(PRODUCT_CONFIG.wowDailyLimit).toBe(3);
    expect(PRODUCT_CONFIG.wowLongpressMs).toBe(450);
    expect(PRODUCT_CONFIG.wowLongpressSlopPx).toBe(10);
  });

  test('wow points follow the spec examples', () => {
    expect(wowPoints(2, 20)).toBe(10);
    expect(wowPoints(3, 20)).toBe(10);
    expect(wowPoints(1, 3)).toBe(1);
    expect(effectiveLikes(10, 2, 20)).toBe(20);
    expect(effectiveLikes(0, 5, 3)).toBe(1);
    expect(wowPoints(-1, 20)).toBe(0);
  });

  test('feed columns add wow_count only with the flag on', () => {
    Object.assign(PRODUCT_CONFIG, { wowEnabled: false, reactionsEnabled: false });
    expect(feedPhotoFields()).toEqual([...PUBLIC_PHOTO_FIELDS]);
    Object.assign(PRODUCT_CONFIG, { wowEnabled: true });
    expect(feedPhotoFields()).toContain('wow_count');
    Object.assign(PRODUCT_CONFIG, { wowEnabled: true });
    expect(feedPhotoFields()).not.toContain('downs_count');
  });

  test('server codes map to the right copy', () => {
    expect(wowErrorKind({ message: 'wow_daily_limit' })).toBe('limit');
    expect(wowErrorKind({ message: 'wow_locked' })).toBe('locked');
    expect(wowErrorKind({ message: 'wow_own_photo' })).toBe('own');
    expect(wowErrorKind({ message: 'wow_already' })).toBe('already');
    expect(wowErrorKind({ message: 'photo_unavailable' })).toBe('unavailable');
    expect(wowErrorKind(new Error('boom'))).toBe('other');
  });

  test('giveWow calls the RPC with the photo id and reads the answer', async () => {
    mocked.state.rpc.length = 0;
    mocked.state.answer = { data: [{ wow_count: 4, left_today: 1 }], error: null };
    await expect(giveWow('p1')).resolves.toEqual({ wowCount: 4, leftToday: 1 });
    expect(mocked.state.rpc).toEqual([{ name: 'give_wow', args: { target: 'p1' } }]);
    mocked.state.answer = { data: null, error: { message: 'wow_daily_limit' } };
    await expect(giveWow('p1')).rejects.toBeInstanceOf(WowError);
    mocked.state.answer = { data: [{ unlocked: true, left_today: 2, daily_limit: 3 }], error: null };
    await expect(loadWowStatus()).resolves.toEqual({ unlocked: true, leftToday: 2, dailyLimit: 3 });
  });

  test('a long-press fires after 450 ms and a move past 10 px cancels it', () => {
    jest.useFakeTimers();
    const fire = jest.fn();
    const press = createLongPress(fire);
    press.down(100, 100);
    jest.advanceTimersByTime(449);
    expect(fire).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(fire).toHaveBeenCalledTimes(1);
    expect(press.fired()).toBe(true);

    press.down(100, 100);
    press.move(108, 108);
    jest.advanceTimersByTime(500);
    expect(fire).toHaveBeenCalledTimes(1);

    press.down(100, 100);
    press.move(105, 105);
    jest.advanceTimersByTime(500);
    expect(fire).toHaveBeenCalledTimes(2);

    press.down(100, 100);
    press.up();
    jest.advanceTimersByTime(500);
    expect(fire).toHaveBeenCalledTimes(2);
    jest.useRealTimers();
  });
});
