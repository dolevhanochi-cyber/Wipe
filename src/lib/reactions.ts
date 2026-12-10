import { t } from '@/i18n';
import { configMessage, getSupabaseConfigStatus } from '@/lib/env';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { isMissingSchemaError, markSocialSchemaMissing, socialSchemaMissing } from '@/lib/social-schema';
import { getSupabase } from '@/lib/supabase';

/**
 * Decision 27 (spec 11.18). public.set_reaction owns the rules (one per photo,
 * not own, not blocked, 30 a minute, faces 1-6 and 8). Reactions never feed a
 * like, wow, stage, danger or bin number.
 */

export const REACTION_FACE_NAMES: Record<number, string> = {
  1: 'classic',
  2: 'smile',
  3: 'cool',
  4: 'love',
  5: 'laugh',
  6: 'calm',
  8: 'star',
};

/** Tap the same face to remove it, another face to switch. */
export function nextReaction(current: number | null | undefined, tapped: number): number | null {
  return current === tapped ? null : tapped;
}

/** Counts for the row under the photo: allowed faces only, biggest first, zero dropped. */
export function reactionChips(counts: Record<string, number> | null | undefined) {
  const allowed = new Set(PRODUCT_CONFIG.reactionFaces);
  return Object.entries(counts ?? {})
    .map(([face, n]) => ({ face: Number(face), n: Math.max(0, Math.floor(Number(n) || 0)) }))
    .filter((chip) => allowed.has(chip.face) && chip.n > 0)
    .sort((a, b) => b.n - a.n || a.face - b.face);
}

/** Optimistic counts after a change. The server answer replaces them. */
export function applyReaction(
  counts: Record<string, number> | null | undefined,
  previous: number | null | undefined,
  next: number | null,
): Record<string, number> {
  const out: Record<string, number> = { ...(counts ?? {}) };
  if (previous) {
    const left = (out[String(previous)] ?? 0) - 1;
    if (left > 0) out[String(previous)] = left;
    else delete out[String(previous)];
  }
  if (next) out[String(next)] = (out[String(next)] ?? 0) + 1;
  return out;
}

export function reactionErrorMessage(error: unknown): string {
  const text =
    error && typeof error === 'object' && 'message' in error
      ? String((error as { message: unknown }).message)
      : String(error ?? '');
  if (text.includes('reaction_own_photo')) return t('reaction.err_own');
  if (text.includes('email_unverified')) return t('err.email_unverified');
  if (text.includes('photo_unavailable')) return t('blocked.content_unavailable_title');
  return t('err.generic');
}

export async function setReaction(
  photoId: string,
  face: number | null,
): Promise<{ counts: Record<string, number>; myFace: number | null }> {
  const supabase = getSupabase();
  if (!supabase) throw new Error(configMessage(getSupabaseConfigStatus()));
  // M-8: no write once this session knows the reactions schema is missing.
  if (socialSchemaMissing()) throw new Error(t('err.generic'));
  const { data, error } = await supabase.rpc('set_reaction', { target: photoId, chosen: face });
  if (error) {
    if (isMissingSchemaError(error)) markSocialSchemaMissing();
    throw new Error(reactionErrorMessage(error));
  }
  const row = (Array.isArray(data) ? data[0] : data) as
    | { reaction_counts: Record<string, number>; my_face: number | null }
    | undefined;
  return { counts: row?.reaction_counts ?? {}, myFace: row?.my_face ?? null };
}

/** The viewer's own faces. RLS returns only their rows, so no one else's choice is read. */
export async function loadMyReactions(photoIds: string[]): Promise<Map<string, number>> {
  const mine = new Map<string, number>();
  const supabase = getSupabase();
  if (!supabase || photoIds.length === 0 || socialSchemaMissing()) return mine;
  const { data, error } = await supabase.from('reactions').select('photo_id, face').in('photo_id', photoIds);
  if (error) return mine;
  for (const row of (data ?? []) as { photo_id: string; face: number }[]) mine.set(row.photo_id, row.face);
  return mine;
}
