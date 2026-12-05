import { getSupabase } from '@/lib/supabase';

/** Ask the free edge function to strip the stored object again. A missing function does not fail the upload. */
export async function stripStoredExif(bucket: 'photos' | 'avatars', path: string): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) return;
  try {
    await supabase.functions.invoke('strip-photo-exif', { body: { bucket, path } });
  } catch {
    // The bytes were already stripped on the device.
  }
}
