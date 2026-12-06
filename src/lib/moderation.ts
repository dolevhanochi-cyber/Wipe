import { PRODUCT_CONFIG } from '@/lib/product-config';

/** Distinct people, not repeated reports from the same person. */
export function shouldAutoHide(reporterIds: readonly string[]): boolean {
  const count = PRODUCT_CONFIG.reportAutohideDistinctReporters
    ? new Set(reporterIds).size
    : reporterIds.length;
  return count >= PRODUCT_CONFIG.reportAutohideThreshold;
}

export type PausedClock = {
  timerRemainingMs: number | null;
  graceRemainingMs: number | null;
};

function remaining(iso: string | null, nowMs: number): number | null {
  if (!iso) return null;
  const at = new Date(iso).getTime();
  if (!Number.isFinite(at)) return null;
  return at - nowMs;
}

/** Freeze the stage clock and the danger clock. The photo stays. */
export function pauseClock(
  input: { expiresAt: string | null; graceUntil: string | null },
  nowMs: number,
): PausedClock {
  return {
    timerRemainingMs: remaining(input.expiresAt, nowMs),
    graceRemainingMs: remaining(input.graceUntil, nowMs),
  };
}

export function resumeClock(
  paused: PausedClock,
  nowMs: number,
): { expiresAt: string | null; graceUntil: string | null } {
  const at = (ms: number | null) => (ms === null ? null : new Date(nowMs + ms).toISOString());
  return {
    expiresAt: at(paused.timerRemainingMs),
    graceUntil: at(paused.graceRemainingMs),
  };
}

/** What the owner is told. No reporter id and no reporter name. */
export function ownerNotice(kind: 'photo_hidden' | 'photo_restored', photoId: string) {
  return { kind, photoId };
}
