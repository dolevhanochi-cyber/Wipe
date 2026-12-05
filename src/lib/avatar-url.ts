import { getSupabase } from '@/lib/supabase';

/**
 * The previous avatar object, when it is this user's own file and is not the
 * file that just became current. A full public URL is reduced to its path.
 */
export function previousAvatarObject(
  userId: string,
  previous: string | null | undefined,
  next: string,
): string | null {
  if (!previous) return null;
  let path = previous.trim();
  const marker = '/storage/v1/object/public/avatars/';
  const at = path.indexOf(marker);
  if (at >= 0) {
    try {
      path = decodeURIComponent(path.slice(at + marker.length));
    } catch {
      return null;
    }
  }
  path = (path.split('?')[0] ?? path).split('#')[0] ?? path;
  if (!path.startsWith(`${userId}/`)) return null;
  if (path.includes('..') || path.includes('\\') || path.includes('//')) return null;
  const name = path.slice(userId.length + 1);
  if (!name || name.includes('/')) return null;
  if (path === next) return null;
  return path;
}

/** A stored path becomes a public URL. An older full URL is left as it is. */
export function avatarSource(value: string | null | undefined): string | null {
  if (!value) return null;
  if (value.startsWith('https://') || value.startsWith('http://')) return value;
  const supabase = getSupabase();
  if (!supabase) return null;
  const path = value.split('?')[0] ?? value;
  return supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;
}
