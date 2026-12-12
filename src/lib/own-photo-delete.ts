import { t } from '@/i18n';
import { configMessage, getSupabaseConfigStatus } from '@/lib/env';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { getSupabase } from '@/lib/supabase';

/**
 * v7.8a item 1 (gap X2): the owner deletes one of their own photos. Soft delete through
 * public.delete_own_photo (20261218120000_own_photo_delete.sql, not applied): the server checks the owner,
 * refuses a photo hidden for review, and keeps the live slot and today's upload counted.
 * Off until that migration is applied (PRODUCT_CONFIG.ownPhotoDeleteEnabled).
 */

type Deletable = { owner_id: string; demo?: boolean; hidden_at?: string | null; deleted_at?: string | null };

export function canDeleteOwnPhoto(viewerId: string | null | undefined, photo: Deletable): boolean {
  if (!PRODUCT_CONFIG.ownPhotoDeleteEnabled) return false;
  if (!viewerId || viewerId === 'preview') return false;
  if (photo.demo || viewerId !== photo.owner_id) return false;
  // Hidden for review: the admin still needs it (the server refuses too).
  if (photo.hidden_at || photo.deleted_at) return false;
  return true;
}

export async function deleteOwnPhoto(photoId: string): Promise<void> {
  if (!PRODUCT_CONFIG.ownPhotoDeleteEnabled) throw new Error(t('err.generic'));
  const supabase = getSupabase();
  if (!supabase) throw new Error(configMessage(getSupabaseConfigStatus()));
  const { error } = await supabase.rpc('delete_own_photo', { target: photoId });
  if (error) throw new Error(t('err.generic'));
}
