import { t } from '@/i18n';
import { TABBAR } from '@/constants/tabbar';
import { binUiEnabled } from '@/lib/bin-schema';
import { socialSchemaMissing } from '@/lib/social-schema';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { STAGE_CONFIG } from '@/lib/stage-config';
import { thresholdsOrMax, type Thresholds } from '@/lib/thresholds';

export type PhotoStage = 'new' | 'silver' | 'gold' | 'star';

export const PHOTO_MAX_EDGE = STAGE_CONFIG.photoMaxEdge;
export const PHOTO_MAX_BYTES = STAGE_CONFIG.photoMaxBytes;

export const STAGE_RULES = {
  newLikeGoal: STAGE_CONFIG.newLikeGoal,
  newWindowHours: STAGE_CONFIG.newWindowHours,
  silverLikeGoal: STAGE_CONFIG.silverLikeGoal,
  silverWindowHours: STAGE_CONFIG.silverWindowHours,
  starLikeGoal: STAGE_CONFIG.starLikeGoal,
  graceHours: STAGE_CONFIG.graceHours,
  graceMinDowns: STAGE_CONFIG.graceMinDowns,
} as const;

/** Public photo columns. Likes stay here. Downs and grace do not. */
export const PUBLIC_PHOTO_FIELDS = [
  'id',
  'owner_id',
  'storage_path',
  'caption',
  'stage',
  'likes_count',
  'stage_reached_at',
  'expires_at',
  'created_at',
] as const;

/**
 * Feed columns. Social counts join only when their flag is on, so the app keeps
 * working against a database where those migrations are not applied yet.
 */
export function feedPhotoFields(options?: { withoutSocial?: boolean }): string[] {
  const fields: string[] = [...PUBLIC_PHOTO_FIELDS];
  const social = !options?.withoutSocial && !socialSchemaMissing();
  if (social && PRODUCT_CONFIG.wowEnabled) fields.push('wow_count');
  if (social && PRODUCT_CONFIG.reactionsEnabled) fields.push('reaction_counts');
  if (binUiEnabled()) fields.push('bin_entered_at', 'bin_ends_at');
  return fields;
}

/** Decision 16a: everyone sees likes. Only the owner sees downs, progress, and danger. */
export function photoDetailVisibility(viewerId: string | null, ownerId: string) {
  const owner = viewerId !== null && viewerId === ownerId;
  return {
    showLikes: true,
    showDowns: owner,
    showProgress: owner,
    showMissing: owner,
    showDanger: owner,
  };
}

export function stageBadge(stage: PhotoStage): string {
  return t(`stage.${stage}`);
}

export function resizeToMaxEdge(
  width: number,
  height: number,
  maxEdge = PHOTO_MAX_EDGE,
): { width: number; height: number } | null {
  if (width <= 0 || height <= 0 || maxEdge <= 0) return null;
  const edge = Math.max(width, height);
  if (edge <= maxEdge) return { width: Math.round(width), height: Math.round(height) };
  const scale = maxEdge / edge;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * The like goal for the next stage. Decision 23: the thresholds locked on the photo at upload.
 * Without them (flag off, or a photo from before the migration) the maxima 100 / 300 / 1000 apply,
 * which are the fixed numbers those photos were uploaded under.
 */
export function nextGoal(stage: PhotoStage, thresholds?: Thresholds | null): number | null {
  const locked = thresholdsOrMax(thresholds);
  if (stage === 'new') return locked.s;
  if (stage === 'silver') return locked.gold;
  if (stage === 'gold') return locked.star;
  return null;
}

export function likesUntilGoal(
  stage: PhotoStage,
  likes: number,
  thresholds?: Thresholds | null,
): number | null {
  const goal = nextGoal(stage, thresholds);
  return goal === null ? null : likes - goal;
}

/** Likes still needed. Star, and a goal already met, return null. */
export function missingToNextLabel(
  stage: PhotoStage,
  likes: number,
  thresholds?: Thresholds | null,
): string | null {
  const target = nextGoal(stage, thresholds);
  if (target === null) return null;
  const missing = target - Math.max(0, likes);
  if (missing <= 0) return null;
  const key =
    stage === 'new'
      ? 'card.owner_missing_silver'
      : stage === 'silver'
        ? 'card.owner_missing_gold'
        : 'card.owner_missing_star';
  return t(key, { n: `\u2066${missing}\u2069` });
}

/**
 * QA F-1: the 12-hour bar and the Recycle Bin copy only exist once the bin / stage job is live.
 * The client has no separate stage-job flag: by L-22 the client bin flag and the stage job are on
 * only together, so binUiEnabled() (the bin flag, false for the session if the schema is missing) is it.
 */
export function binBarCopyVisible(): boolean {
  return binUiEnabled();
}

export const BIN_BAR_HOURS = 12;

/**
 * Owner only, new photos: the 12-hour bar B (decision 23). Hidden when the bin / stage job is off
 * (F-1) and once the photo is 12 hours old (the bar is checked at 12 hours). Unknown age: hidden.
 */
export function ownerBarLabel(
  stage: PhotoStage,
  thresholds?: Thresholds | null,
  age?: { createdAt: string | null | undefined; nowMs: number },
): string | null {
  if (stage !== 'new' || !binBarCopyVisible()) return null;
  if (age) {
    const created = age.createdAt ? new Date(age.createdAt).getTime() : NaN;
    if (!Number.isFinite(created) || age.nowMs - created >= BIN_BAR_HOURS * 3600000) return null;
  }
  return t('card.owner_bar_12h', { n: `\u2066${thresholdsOrMax(thresholds).b}\u2069` });
}

export const FEED_TOP_BAR = 56;
export const FEED_TAB_ICON = 48;
export const FEED_TAB_PADDING = 8;

/** Height of one feed card so the votes sit above the tab bar. */
export function feedCardHeight(
  windowHeight: number,
  topInset: number,
  bottomInset: number,
): number {
  void bottomInset;
  return Math.max(320, Math.round(windowHeight - topInset - FEED_TOP_BAR - TABBAR.listPaddingBottom));
}

/** Progress toward the next stage. Star is complete and has no bar. Ratio stays within 0..1. */
export function progressToNext(
  stage: PhotoStage,
  likes: number,
  thresholds?: Thresholds | null,
): { likes: number; target: number | null; ratio: number } {
  const safeLikes = Math.max(0, likes);
  const target = nextGoal(stage, thresholds);
  if (target === null) return { likes: safeLikes, target: null, ratio: 1 };
  return { likes: safeLikes, target, ratio: Math.min(1, safeLikes / target) };
}

/** The server runs this rule. Downs beating likes, with at least M downs (locked), opens a 2h window. */
export function wipeDownShouldStartGrace(
  stage: PhotoStage,
  likes: number,
  downs: number,
  thresholds?: Thresholds | null,
): boolean {
  if (stage === 'gold' || stage === 'star') return false;
  const m = thresholds ? thresholds.m : STAGE_RULES.graceMinDowns;
  return downs > likes && downs >= m;
}

export function deletionDeadline(photo: {
  stage: PhotoStage;
  expires_at: string | null;
  grace_until: string | null;
}): { at: string; danger: boolean } | null {
  if (photo.stage === 'gold' || photo.stage === 'star') return null;
  if (photo.grace_until) return { at: photo.grace_until, danger: true };
  if (photo.expires_at) return { at: photo.expires_at, danger: false };
  return null;
}

export function formatRemaining(deadlineIso: string, nowMs: number): string | null {
  const ms = new Date(deadlineIso).getTime() - nowMs;
  if (!Number.isFinite(ms)) return null;
  if (ms <= 0) return t('time.up');
  const minutes = Math.ceil(ms / 60000);
  if (minutes < 60) {
    return minutes === 1 ? t('time.minute_left') : t('time.minutes_left', { count: minutes });
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours < 48) {
    if (rest === 0) {
      return hours === 1 ? t('time.hour_left') : t('time.hours_left', { count: hours });
    }
    return t('time.hours_minutes_left', { hours, minutes: rest });
  }
  const days = Math.ceil(hours / 24);
  return days === 1 ? t('time.day_left') : t('time.days_left', { count: days });
}

/**
 * Owner bin card timer (B-1). One complete sentence per unit, so the unit words
 * are never added twice: "נשארו 36 שעות בסל" / "36 hours left in the bin".
 * Whole hours (floored) from one hour up; under an hour, minutes (rounded up).
 */
export function binTimeLeft(endsIso: string, nowMs: number): string | null {
  const ms = new Date(endsIso).getTime() - nowMs;
  if (!Number.isFinite(ms)) return null;
  if (ms <= 0) return t('time.up');
  const hours = Math.floor(ms / 3600000);
  if (hours >= 2) return t('bin.owner_time_hours', { count: hours });
  if (hours === 1) return t('bin.owner_time_hour');
  const minutes = Math.ceil(ms / 60000);
  return minutes <= 1 ? t('bin.owner_time_minute') : t('bin.owner_time_minutes', { count: minutes });
}

export function mixFeed<T extends { id: string; created_at: string }>(
  photos: T[],
  limit = 20,
  random: () => number = Math.random,
): T[] {
  const sorted = [...photos].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  const seen = new Set<string>();
  const unique: T[] = [];
  for (const photo of sorted) {
    if (seen.has(photo.id)) continue;
    seen.add(photo.id);
    unique.push(photo);
  }
  const capped = unique.slice(0, Math.max(limit, 0));
  const headCount = Math.ceil(capped.length / 2);
  return [...capped.slice(0, headCount), ...shuffle(capped.slice(headCount), random)];
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    const current = copy[index];
    copy[index] = copy[swap] as T;
    copy[swap] = current as T;
  }
  return copy;
}
