import { getSupabase } from '@/lib/supabase';

/** A stored path becomes a public URL. An older full URL is left as it is. */
export function avatarSource(value: string | null | undefined): string | null {
  if (!value) return null;
  if (value.startsWith('https://') || value.startsWith('http://')) return value;
  const supabase = getSupabase();
  if (!supabase) return null;
  const path = value.split('?')[0] ?? value;
  return supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;
}
