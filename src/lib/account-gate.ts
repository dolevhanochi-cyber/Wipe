import { PRODUCT_CONFIG } from '@/lib/product-config';

/** Supabase sets this only after the person confirms the email. */
export function emailIsVerified(emailConfirmedAt: string | null | undefined): boolean {
  return typeof emailConfirmedAt === 'string' && emailConfirmedAt.length > 0;
}

/** The first display name is free. The next change waits the configured interval. */
export function displayNameChangeAllowed(
  changedAt: string | null | undefined,
  nowMs: number,
): boolean {
  if (!changedAt) return true;
  const at = new Date(changedAt).getTime();
  if (!Number.isFinite(at)) return true;
  const waitMs = PRODUCT_CONFIG.displayNameChangeIntervalDays * 24 * 60 * 60 * 1000;
  return nowMs - at >= waitMs;
}
