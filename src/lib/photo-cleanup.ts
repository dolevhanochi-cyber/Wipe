import { getSupabase } from '@/lib/supabase';

/**
 * L-14. Best-effort removal of a file this client just put in a public bucket,
 * for when the next step (the database row) failed and nothing points at it.
 *
 * It never throws and never returns the failure to the caller, so the caller's
 * own error (daily limit, caption too long, network) is the one the user sees.
 * A file that cannot be removed here is left for the orphan sweep
 * (scripts/cleanup-orphan-photos.mjs), which is not scheduled.
 *
 * Returns true only when the storage API confirmed the removal.
 */
export async function removeUploadedObject(
  bucket: 'photos' | 'avatars',
  path: string,
): Promise<boolean> {
  try {
    const supabase = getSupabase();
    if (!supabase) {
      console.warn(`[wipe] Could not remove the unsaved ${bucket} file: no client.`);
      return false;
    }
    const { error } = await supabase.storage.from(bucket).remove([path]);
    if (error) {
      console.warn(`[wipe] Could not remove the unsaved ${bucket} file: ${error.message}`);
      return false;
    }
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[wipe] Could not remove the unsaved ${bucket} file: ${message}`);
    return false;
  }
}
