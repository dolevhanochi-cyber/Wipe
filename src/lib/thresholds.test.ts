// @ts-nocheck
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { binReturnGoal } from '@/lib/bin';
import { privateColumns, requirePrivateCounts, withFeedVisibility } from '@/lib/feed-visibility';
import { missingToNextLabel, nextGoal, ownerBarLabel, progressToNext, wipeDownShouldStartGrace } from '@/lib/photo-rules';
import { dangerMinDowns, PRODUCT_CONFIG } from '@/lib/product-config';
import {
  loadUploadThresholds,
  MAX_THRESHOLDS,
  parseThresholds,
  roundClamp,
  THRESHOLD_CONFIG,
  thresholdsFor,
} from '@/lib/thresholds';

const root = join(__dirname, '../..');
const pick = (x) => [x.s, x.b, x.r, x.gold, x.star];

describe('adjustable thresholds (decision 23)', () => {
  afterEach(() => Object.assign(PRODUCT_CONFIG, { adjustableThresholdsEnabled: false }));

  test('the spec table: A = 30 / 100 / 250 / 500', () => {
    expect(pick(thresholdsFor(30))).toEqual([10, 3, 3, 30, 150]);
    expect(pick(thresholdsFor(100))).toEqual([20, 6, 3, 60, 200]);
    expect(pick(thresholdsFor(250))).toEqual([50, 15, 8, 150, 500]);
    expect(pick(thresholdsFor(500))).toEqual([100, 30, 15, 300, 1000]);
    expect(pick(thresholdsFor(9000))).toEqual([100, 30, 15, 300, 1000]);
  });

  test('0.5 rounds up, then clamp', () => {
    expect(roundClamp(12.5, 10, 100)).toBe(13);
    expect(roundClamp(12.49, 10, 100)).toBe(12);
    expect(roundClamp(7.5, 3, 15)).toBe(8);
    expect(roundClamp(2, 3, 15)).toBe(3);
    expect(roundClamp(400, 10, 100)).toBe(100);
    expect(thresholdsFor(62.5).s).toBe(13);
  });

  test('M = clamp(round(0.2 × S), 5, 20), as the server', () => {
    expect(thresholdsFor(250).m).toBe(10);
    expect(thresholdsFor(30).m).toBe(5);
    expect(thresholdsFor(500).m).toBe(20);
    expect(thresholdsFor(140).m).toBe(6); // S 28 → 5.6 → 6
    expect(dangerMinDowns(28)).toBe(6);
    expect(dangerMinDowns(300)).toBe(20);
  });

  test('launch_mode off → the maxima', () => {
    expect(thresholdsFor(30, { launchMode: false, silverFactor: 0.2 })).toEqual(MAX_THRESHOLDS);
    expect(pick(MAX_THRESHOLDS)).toEqual([100, 30, 15, 300, 1000]);
  });

  test('config values mirror the server defaults; weekly tuning is off', () => {
    const sql = readFileSync(join(root, 'supabase/migrations/20261212120000_adjustable_thresholds.sql'), 'utf8');
    for (const [col, value] of [
      ['silver_factor', THRESHOLD_CONFIG.silverFactor],
      ['silver_min', THRESHOLD_CONFIG.silverMin],
      ['silver_max', THRESHOLD_CONFIG.silverMax],
      ['bar_factor', THRESHOLD_CONFIG.barFactor],
      ['bar_min', THRESHOLD_CONFIG.barMin],
      ['bar_max', THRESHOLD_CONFIG.barMax],
      ['gold_max', THRESHOLD_CONFIG.goldMax],
      ['star_min', THRESHOLD_CONFIG.starMin],
      ['star_max', THRESHOLD_CONFIG.starMax],
      ['silver_factor_low', THRESHOLD_CONFIG.silverFactorLow],
      ['silver_factor_high', THRESHOLD_CONFIG.silverFactorHigh],
    ]) {
      expect(sql).toMatch(new RegExp(`column if not exists ${col} \\w+ not null default ${value}\\b`));
    }
    expect(sql).toContain('silver_factor_tune boolean not null default false');
    expect(THRESHOLD_CONFIG.silverFactorTune).toBe(false);
  });

  test('locked thresholds drive the owner goals, missing and progress', () => {
    const locked = thresholdsFor(250);
    expect(nextGoal('new', locked)).toBe(50);
    expect(nextGoal('silver', locked)).toBe(150);
    expect(nextGoal('gold', locked)).toBe(500);
    expect(nextGoal('star', locked)).toBeNull();
    expect(progressToNext('new', 25, locked)).toEqual({ likes: 25, target: 50, ratio: 0.5 });
    expect(missingToNextLabel('new', 40, locked)).toContain('10');
    expect(missingToNextLabel('new', 50, locked)).toBeNull();
    // F-1: the 12-hour bar label is shown only when the bin / stage job is on.
    expect(ownerBarLabel('new', locked)).toBeNull();
    Object.assign(PRODUCT_CONFIG, { recycleBinEnabled: true });
    expect(ownerBarLabel('new', locked)).toContain('15');
    Object.assign(PRODUCT_CONFIG, { recycleBinEnabled: false });
    expect(ownerBarLabel('silver', locked)).toBeNull();
    expect(wipeDownShouldStartGrace('new', 0, 10, locked)).toBe(true);
    expect(wipeDownShouldStartGrace('new', 0, 9, locked)).toBe(false);
  });

  test('without locked thresholds the old fixed 100/300/1000 apply', () => {
    expect(nextGoal('new', null)).toBe(100);
    expect(nextGoal('silver', undefined)).toBe(300);
    expect(nextGoal('gold')).toBe(1000);
  });

  test('parseThresholds rejects anything malformed', () => {
    expect(parseThresholds({ s: 50, b: 15, r: 8, gold: 150, star: 500, m: 10, a: 250 })).toEqual({
      s: 50, b: 15, r: 8, gold: 150, star: 500, m: 10,
    });
    expect(parseThresholds({ s: 50 })).toBeNull();
    expect(parseThresholds({ s: -1, b: 15, r: 8, gold: 150, star: 500, m: 10 })).toBeNull();
    expect(parseThresholds('x')).toBeNull();
    expect(parseThresholds(null)).toBeNull();
  });

  test('bin R: the goal set at entry, else the locked R, else 15', () => {
    expect(binReturnGoal(8, null)).toBe(8);
    expect(binReturnGoal(null, { s: 50, b: 15, r: 8, gold: 150, star: 500, m: 10 })).toBe(8);
    expect(binReturnGoal(null, null)).toBe(15);
  });

  test('the thresholds column joins only with the flag; others never get it', () => {
    expect(privateColumns()).toBe('photo_id, downs_count, grace_until');
    PRODUCT_CONFIG.adjustableThresholdsEnabled = true;
    expect(privateColumns()).toContain('thresholds');
    const rows = requirePrivateCounts(null, [
      { photo_id: 'a', downs_count: 1, grace_until: null, thresholds: { s: 50, b: 15, r: 8, gold: 150, star: 500, m: 10 } },
    ]);
    const hidden = rows.get('a');
    expect(withFeedVisibility('owner', { owner_id: 'owner', likes_count: 3 }, hidden).thresholds?.s).toBe(50);
    expect(withFeedVisibility('other', { owner_id: 'owner', likes_count: 3 }, hidden).thresholds).toBeNull();
  });

  test('flag off: the upload screen shows the maxima without a network call', async () => {
    await expect(loadUploadThresholds()).resolves.toMatchObject({ s: 100, b: 30, newHours: 24, barHours: 12 });
  });

  test('the database computes, locks and hides them (PGlite)', () => {
    const output = execFileSync(process.execPath, ['supabase/tests/thresholds.mjs'], {
      cwd: root,
      encoding: 'utf8',
      timeout: 120000,
    });
    expect(output).toContain('THRESHOLDS OK');
    expect(output).not.toMatch(/^FAIL /m);
  }, 120000);

  test('the migration has a rollback; applying it schedules nothing (v7.8a: private.schedule_db_jobs() does)', () => {
    expect(existsSync(join(root, 'supabase/rollback/20261212120000_adjustable_thresholds.down.sql'))).toBe(true);
    const sql = readFileSync(join(root, 'supabase/migrations/20261212120000_adjustable_thresholds.sql'), 'utf8');
    expect(sql.replace(/--.*$/gm, '')).not.toMatch(/cron\.schedule|create extension/i);
    const explicit = readFileSync(join(root, 'supabase/migrations/20261218110000_db_jobs_schedule_explicit.sql'), 'utf8');
    expect(explicit).toContain("cron.schedule('wipe-active-voters', '7 * * * *'");
    expect(PRODUCT_CONFIG.adjustableThresholdsEnabled).toBe(false);
  });
});
