import { t } from '@/i18n';
import { loadFaces } from '@/lib/avatar-face';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { getSupabase } from '@/lib/supabase';

export type BlockedPerson = {
  blocked_id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  /** Decision 24 roll face, attached only while avatarFacesEnabled. */
  avatar_face?: number;
};

function readError(error: unknown): string {
  if (typeof error === 'string') return error;
  if (typeof error === 'object' && error !== null) {
    const record = error as { message?: unknown; code?: unknown };
    return `${typeof record.code === 'string' ? record.code : ''} ${
      typeof record.message === 'string' ? record.message : ''
    }`;
  }
  return '';
}

export function isBlockLimit(error: unknown): boolean {
  const text = readError(error).toLowerCase();
  return text.includes('block_daily_limit') || text.includes('block_burst_limit');
}

export function blockErrorMessage(error: unknown): string {
  const text = readError(error).toLowerCase();
  if (text.includes('block_self')) return t('blocked.cannot_self');
  if (isBlockLimit(error)) return t('blocked.limit_title');
  if (text.includes('email_unverified')) return t('err.email_unverified');
  return t('err.generic');
}

function blocksAreOff(): boolean {
  return PRODUCT_CONFIG.blockingEnabled !== true;
}

/** Photos of one person leave the feed together. Undo puts the same set back. */
export function feedWithoutOwner<T extends { owner_id: string }>(
  photos: T[],
  ownerId: string,
): { visible: T[]; hidden: T[] } {
  return {
    visible: photos.filter((item) => item.owner_id !== ownerId),
    hidden: photos.filter((item) => item.owner_id === ownerId),
  };
}

export async function blockUser(blockerId: string, blockedId: string): Promise<void> {
  if (blocksAreOff()) throw new Error('blocking_disabled');
  const supabase = getSupabase();
  if (!supabase) throw new Error('missing config');
  const { error } = await supabase.from('blocks').upsert(
    {
      blocker_id: blockerId,
      blocked_id: blockedId,
    },
    { onConflict: 'blocker_id,blocked_id', ignoreDuplicates: true },
  );
  if (error) throw error;
}

export async function unblockUser(blockerId: string, blockedId: string): Promise<void> {
  if (blocksAreOff()) throw new Error('blocking_disabled');
  const supabase = getSupabase();
  if (!supabase) throw new Error('missing config');
  const { error } = await supabase
    .from('blocks')
    .delete()
    .eq('blocker_id', blockerId)
    .eq('blocked_id', blockedId);
  if (error) throw error;
}

export async function loadBlockList(): Promise<BlockedPerson[]> {
  if (blocksAreOff()) throw new Error('blocking_disabled');
  const supabase = getSupabase();
  if (!supabase) throw new Error('missing config');
  const { data, error } = await supabase.rpc('my_block_list');
  if (error) throw error;
  const people = (data ?? []) as BlockedPerson[];
  const faces = await loadFaces(people.filter((row) => row.username).map((row) => row.blocked_id));
  if (faces.size === 0) return people;
  return people.map((row) => (faces.has(row.blocked_id) ? { ...row, avatar_face: faces.get(row.blocked_id) } : row));
}

export async function loadBlockPeer(peerId: string): Promise<BlockedPerson | null> {
  if (blocksAreOff()) throw new Error('blocking_disabled');
  const supabase = getSupabase();
  if (!supabase) throw new Error('missing config');
  const { data, error } = await supabase.rpc('block_peer', { peer: peerId });
  if (error) throw error;
  const row = (data ?? [])[0] as Omit<BlockedPerson, 'blocked_id'> | undefined;
  if (!row) return null;
  return { blocked_id: peerId, ...row };
}
