import { t } from '@/i18n';
import { fetchWithTimeout } from '@/lib/fetch-timeout';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { getSupabase } from '@/lib/supabase';

const DELETE_RETURN = 'wipe-delete-return';

/** The contact line, or null when no address is configured. Never a placeholder. */
export function deletionContactLine(email: string = PRODUCT_CONFIG.contactEmail): string | null {
  const value = email.trim();
  if (!value) return null;
  return t('account.email_fallback', { email: value });
}

/** Remember that sign-in should come back to the deletion request. */
export function armDeleteReturn(): void {
  if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(DELETE_RETURN, '1');
}

function deleteReturnArmed(): boolean {
  if (PRODUCT_CONFIG.accountDeletionEnabled !== true) return false;
  if (typeof sessionStorage === 'undefined') return false;
  return sessionStorage.getItem(DELETE_RETURN) === '1';
}

/** True when sign-in should open the deletion request. Does not clear the flag. */
export function peekDeleteReturn(): boolean {
  return deleteReturnArmed();
}

/** Read and clear the return flag. False when deletion is still switched off. */
export function takeDeleteReturn(): boolean {
  const armed = deleteReturnArmed();
  if (armed && typeof sessionStorage !== 'undefined') sessionStorage.removeItem(DELETE_RETURN);
  return armed;
}

const DELETION_PROBE_TIMEOUT_MS = 5000;

/** Permanent purge stays off until Dolev turns the flag on. No job calls this. */
export function purgeIsEnabled(flag: boolean = PRODUCT_CONFIG.accountPurgeEnabled): boolean {
  return flag === true;
}

export async function requestAccountDeletion(): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('missing config');
  const { error } = await supabase.rpc('request_account_deletion');
  if (error) throw error;
}

export function isMissingRpc(error: { message?: string; code?: string }): boolean {
  const text = `${error.code ?? ''} ${error.message ?? ''}`.toLowerCase();
  return (
    text.includes('pgrst202') ||
    text.includes('could not find') ||
    text.includes('schema cache')
  );
}

export function rpcListed(spec: { paths?: Record<string, unknown> }, name: string): boolean {
  return Object.keys(spec.paths ?? {}).some((path) => path.includes(`/rpc/${name}`));
}

/**
 * A capability probe is available only on an explicit 2xx with the expected payload.
 * 401, 403, 404, 5xx, a network error, a timeout, and malformed JSON are not available.
 */
export function capabilityFromHttp(status: number, body: unknown, rpcName: string): boolean {
  if (!Number.isInteger(status) || status < 200 || status >= 300) return false;
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return false;
  const paths = (body as { paths?: unknown }).paths;
  if (paths === null || typeof paths !== 'object' || Array.isArray(paths)) return false;
  return rpcListed({ paths: paths as Record<string, unknown> }, rpcName);
}

/** Looks at the live API schema. Anything other than an explicit success is not available. */
export async function accountDeletionReady(
  enabled: boolean = PRODUCT_CONFIG.accountDeletionEnabled,
): Promise<boolean> {
  if (enabled !== true) return false;
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !key) return false;
  try {
    const response = await fetchWithTimeout(
      `${url.replace(/\/$/, '')}/rest/v1/`,
      { headers: { apikey: key, Authorization: `Bearer ${key}` } },
      DELETION_PROBE_TIMEOUT_MS,
    );
    const body = await response.json().catch(() => null);
    return capabilityFromHttp(response.status, body, 'request_account_deletion');
  } catch {
    return false;
  }
}

export type DeletionOnSignIn = 'ask' | 'enter';

export function deletionOnSignIn(pending: boolean): DeletionOnSignIn {
  return pending ? 'ask' : 'enter';
}

/** When the deletion was requested, or null when it is not pending (or deletion is off). */
export async function accountDeletionRequestedAt(userId: string): Promise<string | null> {
  if (PRODUCT_CONFIG.accountDeletionEnabled !== true) return null;
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('deletion_requested_at')
    .eq('id', userId)
    .maybeSingle();
  if (error || !data) return null;
  const pending = (data as { deletion_requested_at?: string | null }).deletion_requested_at;
  return typeof pending === 'string' && pending !== '' ? pending : null;
}

/**
 * Whole days left in the grace period (spec 11.25), rounded up, never below 0. An unreadable
 * time shows the full grace, so the screen never claims less time than there is.
 */
export function deletionDaysLeft(
  requestedAt: string | null | undefined,
  nowMs: number,
  graceDays: number = PRODUCT_CONFIG.accountDeleteGraceDays,
): number {
  const at = requestedAt ? Date.parse(requestedAt) : Number.NaN;
  if (!Number.isFinite(at)) return graceDays;
  const left = Math.ceil((at + graceDays * 86400000 - nowMs) / 86400000);
  return Math.min(graceDays, Math.max(0, left));
}

export async function accountIsPendingDeletion(userId: string): Promise<boolean> {
  if (PRODUCT_CONFIG.accountDeletionEnabled !== true) return false;
  const supabase = getSupabase();
  if (!supabase) return false;
  const { data, error } = await supabase
    .from('profiles')
    .select('deletion_requested_at')
    .eq('id', userId)
    .maybeSingle();
  if (error || !data) return false;
  const pending = (data as { deletion_requested_at?: string | null }).deletion_requested_at;
  return pending != null && pending !== '';
}

/** The signed-in person chose restore. Any error stays on the choice screen. */
export async function restoreAccountOnSignIn(): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('missing config');
  const { error } = await supabase.rpc('restore_pending_deletion');
  if (error) throw error;
}
