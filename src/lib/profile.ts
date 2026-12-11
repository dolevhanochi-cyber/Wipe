import type { LocaleChoice } from '@/i18n/locale';
import { DEFAULT_AVATAR_FACE, loadFaces } from '@/lib/avatar-face';
import { getSupabase } from '@/lib/supabase';
import type { Profile } from '@/lib/types';

export async function fetchProfile(userId: string): Promise<Profile | null> {
  const profile = await fetchProfileRow(userId);
  if (!profile) return null;
  const faces = await loadFaces([userId]);
  return faces.size > 0 ? { ...profile, avatar_face: faces.get(userId) ?? DEFAULT_AVATAR_FACE } : profile;
}

async function fetchProfileRow(userId: string): Promise<Profile | null> {
  const supabase = getSupabase();
  if (!supabase) return null;

  const columns = 'id, username, avatar_url, is_admin, locale, created_at, updated_at';
  const { data, error } = await supabase
    .from('profiles')
    .select(columns)
    .eq('id', userId)
    .maybeSingle();

  if (!error && data) return data as unknown as Profile;

  const withBadge = await supabase
    .from('profiles')
    .select('id, username, avatar_url, is_admin, created_at, updated_at')
    .eq('id', userId)
    .maybeSingle();
  if (!withBadge.error && withBadge.data) {
    return { ...(withBadge.data as Omit<Profile, 'locale'>), locale: null };
  }

  // The public badge column arrives with 20261204170400. Until then, load the rest.
  const fallback = await supabase
    .from('profiles')
    .select('id, username, avatar_url, created_at, updated_at')
    .eq('id', userId)
    .maybeSingle();
  if (fallback.error || !fallback.data) return null;
  return {
    ...(fallback.data as Omit<Profile, 'is_admin' | 'locale'>),
    is_admin: false,
    locale: null,
  };
}

export async function saveProfileLocale(userId: string, choice: LocaleChoice): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) return;
  const locale = choice === 'auto' ? null : choice;
  await supabase.from('profiles').update({ locale }).eq('id', userId);
}
