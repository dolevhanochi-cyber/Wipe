import { PRODUCT_CONFIG } from '@/lib/product-config';
import { getSupabase } from '@/lib/supabase';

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

/** Looks at the live API schema. A failed lookup does not pretend the feature is off. */
export async function accountDeletionReady(): Promise<boolean> {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !key) return true;
  try {
    const response = await fetch(`${url.replace(/\/$/, '')}/rest/v1/`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
    });
    if (!response.ok) return true;
    const spec = (await response.json()) as { paths?: Record<string, unknown> };
    return rpcListed(spec, 'request_account_deletion');
  } catch {
    return true;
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

/** The signed-in person chose restore. A missing function means the migration is not applied. */
export async function restoreAccountOnSignIn(): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) return;
  const { error } = await supabase.rpc('restore_pending_deletion');
  if (!error) return;
  const text = error.message.toLowerCase();
  if (
    text.includes('could not find') ||
    text.includes('schema cache') ||
    text.includes('pgrst202')
  ) {
    return;
  }
}
