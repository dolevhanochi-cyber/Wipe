import { getSupabase } from '@/lib/supabase';

export { adminBadgeLabel, adminScreenGate } from '@/lib/admin-gate';

export type ReportStatus = 'open' | 'reviewed' | 'dismissed';

export type ReportRow = {
  id: string;
  reporter_id: string;
  /** Null for a profile report (bug 5, migration 20261217150000). */
  photo_id: string | null;
  reported_user_id?: string | null;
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

/** Bug 5: report the person, not a photo. Needs migration 20261217150000. */
export async function fileUserReport(input: {
  reporterId: string;
  reportedUserId: string;
  reason: string;
}): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('missing config');
  const { error } = await supabase.from('reports').insert({
    reporter_id: input.reporterId,
    reported_user_id: input.reportedUserId,
    reason: input.reason,
  });
  if (error) throw error;
}

/** The server has no reports.reported_user_id yet (migration not applied). */
export function profileReportsMissing(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const record = error as { code?: unknown; message?: unknown };
  const code = typeof record.code === 'string' ? record.code : '';
  const message = typeof record.message === 'string' ? record.message : '';
  return (
    ((code === 'PGRST204' || code === '42703') && message.includes('reported_user_id')) ||
    (code === '23502' && message.includes('photo_id'))
  );
}

/**
 * Bug 5: report a profile. The person is reported directly; before the migration is applied the
 * report falls back to their newest photo (`fallbackPhotoId`, read before any block hides it).
 * With neither, it throws `no_photo`.
 */
export async function fileProfileReport(input: {
  reporterId: string;
  ownerId: string;
  reason: string;
  fallbackPhotoId?: string | null;
}): Promise<void> {
  try {
    await fileUserReport({ reporterId: input.reporterId, reportedUserId: input.ownerId, reason: input.reason });
  } catch (error) {
    if (!profileReportsMissing(error)) throw error;
    const photoId = input.fallbackPhotoId ?? (await captureOwnerPhotoId(input.ownerId).catch(() => null));
    if (!photoId) throw new Error('no_photo');
    await fileReport({ reporterId: input.reporterId, photoId, reason: input.reason });
  }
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
    // '*' so the list works before and after 20261217150000 adds reported_user_id.
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as ReportRow[];
}
