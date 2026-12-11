/**
 * v7.7 item 62 (decision 24, spec 11.16): the avatar is one of the 8 roll faces, the same
 * assets as the reactions. profiles.avatar_face (1..8, default 1) arrives with
 * supabase/migrations/20261217130000_avatar_face.sql, which is not applied, so nothing here
 * reads or writes the column while PRODUCT_CONFIG.avatarFacesEnabled is false.
 */
import type { ImageSourcePropType } from 'react-native';

import { PRODUCT_CONFIG } from '@/lib/product-config';
import { getSupabase } from '@/lib/supabase';

export const AVATAR_FACES = [1, 2, 3, 4, 5, 6, 7, 8] as const;
export type AvatarFace = (typeof AVATAR_FACES)[number];
export const DEFAULT_AVATAR_FACE: AvatarFace = 1;

const FACE_SOURCES: Record<AvatarFace, ImageSourcePropType> = {
  1: require('@/assets/brand/faces/face-1-classic.webp'),
  2: require('@/assets/brand/faces/face-2-smile.webp'),
  3: require('@/assets/brand/faces/face-3-cool.webp'),
  4: require('@/assets/brand/faces/face-4-love.webp'),
  5: require('@/assets/brand/faces/face-5-laugh.webp'),
  6: require('@/assets/brand/faces/face-6-calm.webp'),
  7: require('@/assets/brand/faces/face-7-wow.webp'),
  8: require('@/assets/brand/faces/face-8-star.webp'),
};

export function avatarFacesEnabled(flag: boolean = PRODUCT_CONFIG.avatarFacesEnabled): boolean {
  return flag === true;
}

/** Anything outside 1..8 (null, a string, 0, 9, 2.5) is the Classic face. */
export function normalizeFace(value: unknown): AvatarFace {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 8
    ? (n as AvatarFace)
    : DEFAULT_AVATAR_FACE;
}

export function faceSource(face: unknown): ImageSourcePropType {
  return FACE_SOURCES[normalizeFace(face)];
}

/**
 * Faces for a set of users. Flag off, no server, or any error: an empty map, and every
 * caller falls back to the Classic face. A missing face never fails a feed.
 */
export async function loadFaces(ids: readonly string[]): Promise<Map<string, AvatarFace>> {
  const faces = new Map<string, AvatarFace>();
  const unique = [...new Set(ids.filter(Boolean))];
  if (!avatarFacesEnabled() || unique.length === 0) return faces;
  const supabase = getSupabase();
  if (!supabase) return faces;
  try {
    const { data, error } = await supabase.from('profiles').select('id, avatar_face').in('id', unique);
    if (error) return faces;
    for (const row of (data ?? []) as { id: string; avatar_face: unknown }[]) {
      faces.set(row.id, normalizeFace(row.avatar_face));
    }
  } catch {
    return faces;
  }
  return faces;
}

/** Saves the owner's face. Rejects a value outside 1..8 before any request. */
export async function saveAvatarFace(userId: string, face: number): Promise<void> {
  if (!avatarFacesEnabled()) throw new Error('avatar_faces_disabled');
  if (!AVATAR_FACES.includes(face as AvatarFace)) throw new Error('avatar_face_invalid');
  const supabase = getSupabase();
  if (!supabase) throw new Error('missing config');
  const { error } = await supabase.from('profiles').update({ avatar_face: face }).eq('id', userId);
  if (error) throw error;
}
