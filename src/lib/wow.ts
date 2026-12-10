import { t } from '@/i18n';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { isMissingSchemaError, markSocialSchemaMissing, socialSchemaMissing } from '@/lib/social-schema';
import { getSupabase } from '@/lib/supabase';
import { configMessage, getSupabaseConfigStatus } from '@/lib/env';

/**
 * Decision 25 (spec 11.17). The server (public.give_wow) owns every rule:
 * unlock, 3 a day by Israel midnight, one per photo, not own, not blocked.
 * This file only calls it and turns its error codes into copy.
 */

/** min(wows * wow_value, floor(wow_max_share * T)). Owner-side display only. */
export function wowPoints(wows: number, threshold: number): number {
  const safeWows = Math.max(0, Math.floor(wows || 0));
  const safeThreshold = Math.max(0, threshold || 0);
  return Math.min(
    safeWows * PRODUCT_CONFIG.wowValue,
    Math.floor(PRODUCT_CONFIG.wowMaxShare * safeThreshold),
  );
}

/** likes + wow_points(T). Only the owner's own card may show this. */
export function effectiveLikes(likes: number, wows: number, threshold: number): number {
  return Math.max(0, likes || 0) + wowPoints(wows, threshold);
}

export type WowStatus = { unlocked: boolean; leftToday: number; dailyLimit: number };

export type WowErrorKind = 'locked' | 'limit' | 'own' | 'already' | 'unverified' | 'unavailable' | 'other';

export class WowError extends Error {
  kind: WowErrorKind;
  constructor(kind: WowErrorKind, message: string) {
    super(message);
    this.kind = kind;
  }
}

export function wowErrorKind(error: unknown): WowErrorKind {
  const text =
    error && typeof error === 'object' && 'message' in error
      ? String((error as { message: unknown }).message)
      : String(error ?? '');
  if (text.includes('wow_locked')) return 'locked';
  if (text.includes('wow_daily_limit')) return 'limit';
  if (text.includes('wow_own_photo')) return 'own';
  if (text.includes('wow_already')) return 'already';
  if (text.includes('email_unverified')) return 'unverified';
  if (text.includes('photo_unavailable')) return 'unavailable';
  return 'other';
}

export function wowErrorMessage(kind: WowErrorKind): string {
  switch (kind) {
    case 'locked':
      return t('wow.locked_title');
    case 'limit':
      return t('wow.limit_title');
    case 'own':
      return t('wow.err_own');
    case 'already':
      return t('wow.err_already');
    case 'unverified':
      return t('err.email_unverified');
    case 'unavailable':
      return t('blocked.content_unavailable_title');
    default:
      return t('err.generic');
  }
}

function client() {
  const supabase = getSupabase();
  if (!supabase) throw new Error(configMessage(getSupabaseConfigStatus()));
  return supabase;
}

export async function loadWowStatus(): Promise<WowStatus> {
  // M-8: no request once this session knows the wow schema is missing.
  if (socialSchemaMissing()) throw new WowError('other', t('err.generic'));
  const { data, error } = await client().rpc('wow_status');
  if (error) throw new WowError(wowErrorKind(error), wowErrorMessage(wowErrorKind(error)));
  const row = (Array.isArray(data) ? data[0] : data) as
    | { unlocked: boolean; left_today: number; daily_limit: number }
    | undefined;
  return {
    unlocked: Boolean(row?.unlocked),
    leftToday: Math.max(0, row?.left_today ?? 0),
    dailyLimit: row?.daily_limit ?? PRODUCT_CONFIG.wowDailyLimit,
  };
}

export async function giveWow(photoId: string): Promise<{ wowCount: number; leftToday: number }> {
  if (socialSchemaMissing()) throw new WowError('other', t('err.generic'));
  const { data, error } = await client().rpc('give_wow', { target: photoId });
  if (error) {
    if (isMissingSchemaError(error)) markSocialSchemaMissing();
    const kind = wowErrorKind(error);
    throw new WowError(kind, wowErrorMessage(kind));
  }
  const row = (Array.isArray(data) ? data[0] : data) as
    | { wow_count: number; left_today: number }
    | undefined;
  return { wowCount: row?.wow_count ?? 0, leftToday: Math.max(0, row?.left_today ?? 0) };
}

/**
 * Long-press tracker. A press opens the dialog after wow_longpress_ms unless the
 * finger moves more than wow_longpress_slop_px first. Any move past the slop is a
 * normal swipe and cancels the wow for that touch.
 */
export function createLongPress(onFire: () => void) {
  // Looked up per press, so a timer swap (tests, polyfills) after creation still applies.
  const schedule = (fn: () => void, ms: number) => setTimeout(fn, ms);
  const cancel = (id: ReturnType<typeof setTimeout>) => clearTimeout(id);
  let timer: ReturnType<typeof setTimeout> | null = null;
  let start: { x: number; y: number } | null = null;
  let fired = false;
  const stop = () => {
    if (timer !== null) cancel(timer);
    timer = null;
    start = null;
  };
  return {
    down(x: number, y: number) {
      stop();
      fired = false;
      start = { x, y };
      timer = schedule(() => {
        timer = null;
        fired = true;
        onFire();
      }, PRODUCT_CONFIG.wowLongpressMs);
    },
    move(x: number, y: number) {
      if (!start) return;
      if (Math.hypot(x - start.x, y - start.y) > PRODUCT_CONFIG.wowLongpressSlopPx) stop();
    },
    up() {
      stop();
    },
    /** True when the last press opened the dialog, so the release must not count as a tap. */
    fired() {
      return fired;
    },
  };
}
