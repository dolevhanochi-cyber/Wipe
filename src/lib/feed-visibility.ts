import { t } from '@/i18n';
import { thresholdsColumnMissing } from '@/lib/thresholds-schema';
import { deletionDeadline, photoDetailVisibility, type PhotoStage } from '@/lib/photo-rules';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { parseThresholds, type Thresholds } from '@/lib/thresholds';

/** The owner’s own feed card is not a ballot. No swipe and no vote. */
export function feedCardAcceptsVote(viewerId: string | null, ownerId: string): boolean {
  return viewerId !== null && viewerId !== ownerId;
}

/** Own photos stay in the feed. Only those rows may read downs and grace (decision 16a). */
export function feedPrivateIds(
  rows: { id: string; owner_id: string }[],
  viewerId: string,
): string[] {
  return rows
    .filter((row) => photoDetailVisibility(viewerId, row.owner_id).showDowns)
    .map((row) => row.id);
}

export type PrivateCounts = {
  downs_count: number;
  grace_until: string | null;
  /** Decision 23: S, B, R, gold, star and M locked at upload. Owner only. */
  thresholds?: Thresholds | null;
};

export function withFeedVisibility(
  viewerId: string,
  row: { owner_id: string; likes_count: number | null },
  hidden: PrivateCounts | undefined,
): {
  likes_count: number;
  downs_count: number | null;
  grace_until: string | null;
  thresholds: Thresholds | null;
} {
  const owner = photoDetailVisibility(viewerId, row.owner_id);
  return {
    likes_count: row.likes_count ?? 0,
    downs_count: owner.showDowns ? (hidden?.downs_count ?? 0) : null,
    grace_until: owner.showDanger ? (hidden?.grace_until ?? null) : null,
    thresholds: owner.showProgress ? (hidden?.thresholds ?? null) : null,
  };
}

/** Owner-only photo_private columns. thresholds joins only once its migration is applied. */
export function privateColumns(options?: { withoutThresholds?: boolean }): string {
  return !options?.withoutThresholds && !thresholdsColumnMissing() && PRODUCT_CONFIG.adjustableThresholdsEnabled
    ? 'photo_id, downs_count, grace_until, thresholds'
    : 'photo_id, downs_count, grace_until';
}

type PrivateCountRow = {
  photo_id: string;
  downs_count: number;
  grace_until: string | null;
  thresholds?: unknown;
};

/** A failed photo_private read must surface. Callers show an error and a retry, not zeros. */
export function requirePrivateCounts(
  error: { message?: string } | null,
  rows: PrivateCountRow[] | null,
): Map<string, PrivateCounts> {
  if (error) throw new Error(t('err.private_counts'));
  const counts = new Map<string, PrivateCounts>();
  for (const row of rows ?? []) {
    counts.set(row.photo_id, {
      downs_count: row.downs_count,
      grace_until: row.grace_until,
      thresholds: parseThresholds(row.thresholds),
    });
  }
  return counts;
}

/**
 * F10 (usability review): a photo whose time ran out no longer shows in other people's feed (it
 * waits for deletion, or for the bin tab when that is on). The owner still sees their own card,
 * and gold / star photos have no deadline.
 */
export function feedShowsCard(
  photo: { owner_id: string; stage: PhotoStage; expires_at: string | null; grace_until: string | null; demo?: boolean },
  viewerId: string | null,
  nowMs: number,
  hideExpired: boolean = PRODUCT_CONFIG.feedHideExpiredEnabled,
): boolean {
  // v7.7.1: behind feedHideExpiredEnabled (off). Off, every card shows, as before F10.
  if (!hideExpired) return true;
  if (photo.demo || (viewerId !== null && viewerId === photo.owner_id)) return true;
  const deadline = deletionDeadline({ stage: photo.stage, expires_at: photo.expires_at, grace_until: null });
  if (!deadline) return true;
  const at = new Date(deadline.at).getTime();
  return !Number.isFinite(at) || at > nowMs;
}

/** F10: "לפני 7 ימים" from 48 hours on, hours before that. */
export function agedLabel(hours: number): string {
  return hours >= 48 ? t('notif.when_days', { n: Math.floor(hours / 24) }) : t('home.when_hours', { n: hours });
}
