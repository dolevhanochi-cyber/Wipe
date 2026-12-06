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

/** Caller only. The RPC is is_admin() with no user id argument. */
export async function fetchIsAdmin(): Promise<boolean> {
  const supabase = getSupabase();
  if (!supabase) return false;
  const { data, error } = await supabase.rpc('is_admin');
  if (error) return false;
  return data === true;
}

/**
 * Insert a report without asking the row back. Only an admin can SELECT
 * reports, so a RETURNING clause would fail for the person who filed it.
 */
/** The newest photo id, read before a block hides that person's photos. */
export async function captureOwnerPhotoId(ownerId: string): Promise<string | null> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('missing config');
  const { data, error } = await supabase
    .from('photos')
    .select('id')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false })
    .limit(1);
  if (error) throw error;
  return (data as { id: string }[] | null)?.[0]?.id ?? null;
}

/** A profile report is stored on that person's newest photo. Reports have no user-only row. */
export async function fileReportOnOwnersPhoto(
  reporterId: string,
  ownerId: string,
  reason: string,
): Promise<void> {
  const photoId = await captureOwnerPhotoId(ownerId);
  if (!photoId) throw new Error('no_photo');
  await fileReport({ reporterId, photoId, reason });
}

export async function fileReport(input: {
  reporterId: string;
  photoId: string;
  reason: string;
}): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('missing config');
  const { error } = await supabase.from('reports').insert({
    reporter_id: input.reporterId,
    photo_id: input.photoId,
    reason: input.reason,
  });
  if (error) throw error;
}

export function restoreVisible(hiddenAt: string | null | undefined): boolean {
  return typeof hiddenAt === 'string' && hiddenAt.length > 0;
}

export async function hiddenPhotoIds(photoIds: string[]): Promise<string[]> {
  if (photoIds.length === 0) return [];
  const supabase = getSupabase();
  if (!supabase) return [];
  const { data, error } = await supabase.from('photos').select('id, hidden_at').in('id', photoIds);
  if (error || !data) return [];
  return (data as { id: string; hidden_at: string | null }[])
    .filter((row) => restoreVisible(row.hidden_at))
    .map((row) => row.id);
}

export async function restoreHiddenPhoto(photoId: string): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('missing config');
  const { error } = await supabase.rpc('restore_hidden_photo', { target: photoId });
  if (error) throw error;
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
