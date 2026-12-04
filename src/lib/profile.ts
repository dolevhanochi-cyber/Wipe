import { getSupabase } from '@/lib/supabase';
import type { Profile } from '@/lib/types';

export async function fetchProfile(userId: string): Promise<Profile | null> {
  const supabase = getSupabase();
  if (!supabase) return null;

  const columns = 'id, username, avatar_url, is_admin, created_at, updated_at';
  const { data, error } = await supabase
    .from('profiles')
    .select(columns)
    .eq('id', userId)
    .maybeSingle();

  if (!error && data) return data as unknown as Profile;

  // The public badge column arrives with 20261204170400. Until then, load the rest.
  const fallback = await supabase
    .from('profiles')
    .select('id, username, avatar_url, created_at, updated_at')
    .eq('id', userId)
    .maybeSingle();
  if (fallback.error || !fallback.data) return null;
  return { ...(fallback.data as Omit<Profile, 'is_admin'>), is_admin: false };
}
