import { getSupabase } from '@/lib/supabase';

export { adminBadgeLabel, adminScreenGate } from '@/lib/admin-gate';

export type ReportStatus = 'open' | 'reviewed' | 'dismissed';

export type ReportRow = {
  id: string;
  reporter_id: string;
  photo_id: string;
  reason: string;
  status: ReportStatus;
  created_at: string;
};

export async function fetchIsAdmin(userId: string): Promise<boolean> {
  const supabase = getSupabase();
  if (!supabase) return false;
  const { data, error } = await supabase.rpc('is_admin', { uid: userId });
  if (error) return false;
  return data === true;
}

export async function loadReports(): Promise<ReportRow[]> {
  const supabase = getSupabase();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('reports')
    .select('id, reporter_id, photo_id, reason, status, created_at')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as ReportRow[];
}
