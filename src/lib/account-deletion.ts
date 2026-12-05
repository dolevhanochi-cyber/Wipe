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

/** Signing in clears a pending deletion. A missing function means the migration is not applied. */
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
