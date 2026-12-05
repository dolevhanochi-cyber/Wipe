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

/** A path that may be stored and shown. Staging names and anything outside {user id}/ are refused. */
export function acceptedPublicPath(userId: string, value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const path = value.trim();
  if (!path.startsWith(`${userId}/`)) return null;
  if (path.includes('..') || path.includes('upload-staging') || path.includes('pending/')) return null;
  const name = path.slice(userId.length + 1);
  if (!/^[A-Za-z0-9._-]+$/.test(name)) return null;
  return path;
}

/**
 * Upload is already in the private upload-staging bucket. The function returns
 * the new public path. The caller stores only that path.
 */
export async function publishStrippedObject(
  bucket: 'photos' | 'avatars',
  userId: string,
  stagingPath: string,
): Promise<string> {
  const supabase = getSupabase();
  if (!supabase) throw new StripStoredError();
  const result = await supabase.functions.invoke('strip-photo-exif', {
    body: { bucket, path: stagingPath },
  });
  if (stripInvokeFailed(result)) throw new StripStoredError();
  const published = acceptedPublicPath(userId, result.data);
  if (!published || published === stagingPath) throw new StripStoredError();
  return published;
}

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
