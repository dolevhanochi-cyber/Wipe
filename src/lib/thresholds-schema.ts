import { isMissingSchemaError } from '@/lib/social-schema';

/**
 * QA round 21 (a): adjustableThresholdsEnabled may be turned on before migration
 * 20261212120000_adjustable_thresholds.sql is applied, when photo_private.thresholds does not exist.
 * Same idea as M-8: the first read that fails with an explicit missing-column code is retried once
 * without `thresholds`, and the session asks without it until the next page load. The owner then sees
 * the progress with the maximum thresholds instead of "לא הצלחנו לטעון את פרטי התמונה".
 * No text matching; PGRST002 / 503 are never "missing" (the helper decides). Other errors stay errors.
 */
let missing = false;

export function thresholdsColumnMissing(): boolean {
  return missing;
}

export function markThresholdsColumnMissing(): void {
  missing = true;
}

/** True when the error is an explicit missing column / table / function and names `thresholds`. */
export function isThresholdsColumnError(error: unknown): boolean {
  if (!isMissingSchemaError(error)) return false;
  const e = error as { message?: unknown; details?: unknown; hint?: unknown };
  const text = [e.message, e.details, e.hint].filter((part): part is string => typeof part === 'string').join(' ');
  return /\bthresholds\b/.test(text);
}

/**
 * Runs a photo_private select that may include `thresholds`. On a missing-thresholds error (and only
 * then) it marks the session and retries once without it. Never retries more than once.
 */
export async function selectPrivateWithThresholdsFallback<R extends { error: unknown }>(
  run: (withoutThresholds: boolean) => PromiseLike<R>,
  wantsThresholds: boolean,
): Promise<R> {
  const first = await run(missing);
  if (!first.error || !wantsThresholds || missing || !isThresholdsColumnError(first.error)) return first;
  markThresholdsColumnMissing();
  return run(true);
}

/** Tests only. */
export function resetThresholdsSchemaForTests(): void {
  missing = false;
}
