import { getSupabase } from '@/lib/supabase';

/** One open operational alert, as returned by public.admin_ops_alerts() (admins only, read-only). */
export type OpsAlert = {
  kind: string;
  detail: string | null;
  first_seen_at: string;
  last_seen_at: string;
  seen_count: number;
};

export const KNOWN_OPS_ALERT_KINDS = ['pg_net_missing', 'cron_secrets_missing', 'account_file_purge_stuck', 'account_file_purge_queue_old'] as const;

/** Catalog key for an alert kind; an unknown kind falls back to a generic label (never the raw kind). */
export function opsAlertKindKey(kind: string): string {
  return (KNOWN_OPS_ALERT_KINDS as readonly string[]).includes(kind) ? `ops.kind.${kind}` : 'ops.kind_unknown';
}

/**
 * The server decides: the RPC raises `ops_alerts_admin_only` unless the caller is an admin.
 * The app only reads; there is no call that changes an alert.
 */
export async function loadOpsAlerts(): Promise<OpsAlert[]> {
  const supabase = getSupabase();
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('admin_ops_alerts');
  if (error) throw error;
  return (data ?? []) as OpsAlert[];
}
