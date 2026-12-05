import { t } from '@/i18n';
import type { PhotoStage } from '@/lib/photo-rules';

export type VoteValue = 'like' | 'down';

export function canCastVote(input: {
  voterId: string;
  ownerId: string;
  stage: PhotoStage;
  value: VoteValue;
}): string | null {
  if (!input.voterId || input.voterId === input.ownerId) {
    return t('err.vote_own');
  }
  if ((input.stage === 'gold' || input.stage === 'star') && input.value === 'down') {
    return t('err.vote_down_closed');
  }
  return null;
}

export type VoteOp = 'INSERT' | 'UPDATE' | 'DELETE';

/** Mirrors public.vote_counters: a repeated upsert is an UPDATE with the same value. */
export function afterVoteCounters(
  likes: number,
  downs: number,
  op: VoteOp,
  from: VoteValue | null,
  to: VoteValue | null,
): { likes: number; downs: number } {
  if (op === 'INSERT') return applyCounters(likes, downs, null, to);
  if (op === 'DELETE') return applyCounters(likes, downs, from, null);
  if (from === to) return { likes, downs };
  return applyCounters(likes, downs, from, to);
}

export function applyCounters(
  likes: number,
  downs: number,
  from: VoteValue | null,
  to: VoteValue | null,
): { likes: number; downs: number } {
  if (from === to) return { likes, downs };
  let nextLikes = likes;
  let nextDowns = downs;
  if (from === 'like') nextLikes -= 1;
  if (from === 'down') nextDowns -= 1;
  if (to === 'like') nextLikes += 1;
  if (to === 'down') nextDowns += 1;
  return { likes: Math.max(0, nextLikes), downs: Math.max(0, nextDowns) };
}
