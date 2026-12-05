import { t } from '@/i18n';
import { fetchWithTimeout } from '@/lib/fetch-timeout';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { getSupabase } from '@/lib/supabase';

/** Email fallback for deletion. An empty config value is not rendered as a blank address. */
export function deletionEmailFallback(email: string = PRODUCT_CONFIG.contactEmail): string {
  const value = email.trim();
  if (!value) return t('account.email_fallback_app');
  return t('account.email_fallback', { email: value });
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

export async function accountIsPendingDeletion(userId: string): Promise<boolean> {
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
