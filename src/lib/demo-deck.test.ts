import { applyDemoVote, demoCards, withDemoDeck } from './demo-deck';
import type { FeedPhoto } from './feed';

function photo(id: string, ownerId: string): FeedPhoto {
  return {
    id,
    owner_id: ownerId,
    storage_path: `${ownerId}/${id}.jpg`,
    caption: null,
    stage: 'new',
    likes_count: 1,
    downs_count: null,
    stage_reached_at: '2026-12-05T00:00:00Z',
    expires_at: null,
    grace_until: null,
    created_at: '2026-12-05T00:00:00Z',
    username: 'ada',
    avatar_url: null,
    my_vote: null,
  };
}

describe('demo deck', () => {
  test('fills an otherwise solo feed and steps aside once someone else is there', () => {
    const own = photo('mine', 'me');
    const filled = withDemoDeck([own], 'me', true);
    expect(filled.filter((item) => item.demo)).toHaveLength(5);
    expect(
      withDemoDeck([own, photo('theirs', 'other')], 'me', true).some((item) => item.demo),
    ).toBe(false);
    expect(withDemoDeck([own], 'me', false)).toEqual([own]);
  });

  test('a demo vote only changes the card in memory', () => {
    const [card] = demoCards();
    expect(applyDemoVote(card, 'like').my_vote).toBe('like');
    expect(card.my_vote).toBeNull();
  });
});
