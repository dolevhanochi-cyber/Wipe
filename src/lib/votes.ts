import type { PhotoStage } from '@/lib/photo-rules';

export type VoteValue = 'like' | 'down';

export function canCastVote(input: {
  voterId: string;
  ownerId: string;
  stage: PhotoStage;
  value: VoteValue;
}): string | null {
  if (!input.voterId || input.voterId === input.ownerId) {
    return 'אי אפשר להצביע על תמונה של עצמך';
  }
  if ((input.stage === 'gold' || input.stage === 'star') && input.value === 'down') {
    return 'בתמונה הזו אפשר רק wipe up';
  }
  return null;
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
