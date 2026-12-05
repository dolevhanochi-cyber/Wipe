import { t } from '@/i18n';
import { getSupabase } from '@/lib/supabase';

export type BlockedPerson = {
  blocked_id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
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

export async function blockUser(blockerId: string, blockedId: string): Promise<void> {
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
  const supabase = getSupabase();
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('my_block_list');
  if (error) throw error;
  return (data ?? []) as BlockedPerson[];
}

export async function loadBlockPeer(peerId: string): Promise<BlockedPerson | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('block_peer', { peer: peerId });
  if (error) throw error;
  const row = (data ?? [])[0] as Omit<BlockedPerson, 'blocked_id'> | undefined;
  if (!row) return null;
  return { blocked_id: peerId, ...row };
}
