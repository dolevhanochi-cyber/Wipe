import { PRODUCT_CONFIG } from '@/lib/product-config';
import { configMessage, getSupabaseConfigStatus } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';

/**
 * Decision 23 (spec 3): adjustable thresholds. The server owns them:
 * private.thresholds_for() in supabase/migrations/20261212120000_adjustable_thresholds.sql
 * computes them from A (active voters) and locks them onto photo_private.thresholds at upload.
 * This file mirrors the formula for display and tests, and reads the locked values.
 * Change a number in public.product_config and here together.
 */
export const THRESHOLD_CONFIG = {
  launchMode: true,
  activeVotersWindowDays: 7,
  activeVotersRecomputeHour: 4,
  activeVotersTimezone: 'Asia/Jerusalem',
  silverFactor: 0.2,
  silverMin: 10,
  silverMax: 100,
  barHours: 12,
  barFactor: 0.3,
  barMin: 3,
  barMax: 30,
  returnFactor: PRODUCT_CONFIG.binReturnFactor,
  returnMin: PRODUCT_CONFIG.binReturnMin,
  returnMax: PRODUCT_CONFIG.binReturnMax,
  goldMultiplier: 3,
  goldMin: 30,
  goldMax: 300,
  starMultiplier: 10,
  starMin: 150,
  starMax: 1000,
  dangerWindowHours: 2,
  rounding: 'half_up_then_clamp',
  // Weekly tuning of silverFactor is config only and off (README: not approved to run).
  silverFactorTune: false,
  tuneLowRate: 0.25,
  tuneHighRate: 0.6,
  silverFactorLow: 0.15,
  silverFactorHigh: 0.25,
} as const;

export type Thresholds = {
  /** Silver goal (24 hours). */
  s: number;
  /** 12-hour bar. */
  b: number;
  /** Likes to return from the bin. Owner-only. */
  r: number;
  gold: number;
  star: number;
  /** Danger minimum (decision 37). */
  m: number;
};

/** 0.5 rounds up, then clamp. */
export function roundClamp(raw: number, lo: number, hi: number): number {
  const value = Number.isFinite(raw) ? Math.floor(raw + 0.5) : 0;
  return Math.min(hi, Math.max(lo, value));
}

/** Photos from before the migration, and launch_mode off: every threshold at its maximum. */
export const MAX_THRESHOLDS: Thresholds = {
  s: THRESHOLD_CONFIG.silverMax,
  b: THRESHOLD_CONFIG.barMax,
  r: THRESHOLD_CONFIG.returnMax,
  gold: THRESHOLD_CONFIG.goldMax,
  star: THRESHOLD_CONFIG.starMax,
  m: PRODUCT_CONFIG.dangerMinCap,
};

/** Mirror of private.thresholds_for(A). */
export function thresholdsFor(
  activeVoters: number,
  config: { launchMode: boolean; silverFactor: number } = THRESHOLD_CONFIG,
): Thresholds {
  if (!config.launchMode) return { ...MAX_THRESHOLDS };
  const c = THRESHOLD_CONFIG;
  const s = roundClamp(config.silverFactor * Math.max(0, activeVoters || 0), c.silverMin, c.silverMax);
  const b = roundClamp(c.barFactor * s, c.barMin, c.barMax);
  return {
    s,
    b,
    r: roundClamp(c.returnFactor * b, c.returnMin, c.returnMax),
    gold: roundClamp(c.goldMultiplier * s, c.goldMin, c.goldMax),
    star: roundClamp(c.starMultiplier * s, c.starMin, c.starMax),
    m: roundClamp(PRODUCT_CONFIG.dangerMinFactor * s, PRODUCT_CONFIG.dangerMinFloor, PRODUCT_CONFIG.dangerMinCap),
  };
}

function positiveInt(value: unknown): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

/** Reads photo_private.thresholds. Anything malformed returns null so callers fall back. */
export function parseThresholds(raw: unknown): Thresholds | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const s = positiveInt(row.s);
  const b = positiveInt(row.b);
  const r = positiveInt(row.r);
  const gold = positiveInt(row.gold);
  const star = positiveInt(row.star);
  const m = positiveInt(row.m);
  if (s === null || b === null || r === null || gold === null || star === null || m === null) return null;
  return { s, b, r, gold, star, m };
}

/** The locked thresholds, or the maxima a photo without them was uploaded under. */
export function thresholdsOrMax(locked: Thresholds | null | undefined): Thresholds {
  return locked ?? MAX_THRESHOLDS;
}

export type UploadThresholds = {
  s: number;
  b: number;
  gold: number;
  star: number;
  newHours: number;
  barHours: number;
};

/** Before the migration is applied, the upload screen shows the fixed maxima. */
export function defaultUploadThresholds(): UploadThresholds {
  return {
    s: MAX_THRESHOLDS.s,
    b: MAX_THRESHOLDS.b,
    gold: MAX_THRESHOLDS.gold,
    star: MAX_THRESHOLDS.star,
    newHours: 24,
    barHours: THRESHOLD_CONFIG.barHours,
  };
}

/** S and B a photo uploaded now would lock (public.upload_thresholds). Flag off: the maxima. */
export async function loadUploadThresholds(): Promise<UploadThresholds> {
  if (!PRODUCT_CONFIG.adjustableThresholdsEnabled) return defaultUploadThresholds();
  const supabase = getSupabase();
  if (!supabase) throw new Error(configMessage(getSupabaseConfigStatus()));
  const { data, error } = await supabase.rpc('upload_thresholds');
  if (error) throw error;
  const row = (data ?? {}) as Record<string, unknown>;
  const fallback = defaultUploadThresholds();
  return {
    s: positiveInt(row.s) ?? fallback.s,
    b: positiveInt(row.b) ?? fallback.b,
    gold: positiveInt(row.gold) ?? fallback.gold,
    star: positiveInt(row.star) ?? fallback.star,
    newHours: positiveInt(row.new_hours) ?? fallback.newHours,
    barHours: positiveInt(row.bar_hours) ?? fallback.barHours,
  };
}
