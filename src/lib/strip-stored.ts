import { t } from '@/i18n';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { getSupabase } from '@/lib/supabase';

/** A non-2xx strip, including 415 unsupported, is a failure when the server strip is required. */
export function stripInvokeFailed(result: { data?: unknown; error?: unknown }): boolean {
  if (result.error) return true;
  return result.data === 'unsupported' || result.data === 'unclean';
}

export class StripStoredError extends Error {
  constructor() {
    super(t('err.exif_strip'));
    this.name = 'StripStoredError';
  }
}

/**
 * Asks the free edge function to strip the stored object again.
 * While exifServerStripRequired is false, a missing function does not fail the upload.
 * When the flag is on, any failure throws and the caller removes the object it just stored.
 */
export async function stripStoredExif(
  bucket: 'photos' | 'avatars',
  path: string,
  options?: { finalize?: string },
): Promise<void> {
  const required = PRODUCT_CONFIG.exifServerStripRequired === true;
  const supabase = getSupabase();
  if (!supabase) {
    if (required) throw new StripStoredError();
    return;
  }
  try {
    const result = await supabase.functions.invoke('strip-photo-exif', {
      body: { bucket, path, ...(options?.finalize ? { finalize: options.finalize } : {}) },
    });
    if (stripInvokeFailed(result)) throw result.error ?? new Error(String(result.data));
  } catch (error) {
    if (required) {
      if (error instanceof StripStoredError) throw error;
      throw new StripStoredError();
    }
  }
}
