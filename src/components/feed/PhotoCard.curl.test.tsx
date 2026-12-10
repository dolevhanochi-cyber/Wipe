import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import { PhotoCard } from '@/components/feed/PhotoCard';
import type { FeedPhoto } from '@/lib/feed';

const base: FeedPhoto = {
  id: 'p1',
  owner_id: 'owner',
  storage_path: 'owner/p1.jpg',
  caption: null,
  stage: 'new',
  likes_count: 3,
  downs_count: null,
  stage_reached_at: '2026-01-01T00:00:00Z',
  expires_at: '2026-01-02T00:00:00Z',
  grace_until: null,
  created_at: '2026-01-01T00:00:00Z',
  username: 'ada',
  avatar_url: null,
  my_vote: null,
};

function render(floating: boolean, extra: Partial<Parameters<typeof PhotoCard>[0]> = {}) {
  let tree: ReactTestRenderer;
  act(() => {
    tree = create(
      <PhotoCard
        photo={base}
        viewerId="voter"
        nowMs={Date.parse('2026-01-01T00:00:00Z')}
        busy={false}
        ownerView={false}
        floating={floating}
        onVote={jest.fn()}
        onUndo={jest.fn()}
        {...extra}
      />,
    );
  });
  const host = (id: string) =>
    tree!.root.findAll((n) => n.props.testID === id && typeof n.type === 'string');
  return { tree: tree!, host };
}

describe('PhotoCard page curl wiring (decision 54)', () => {
  test('the floating voting card is the page: no roll on the photo, buttons stay', () => {
    const { host } = render(true, { nextPhoto: { ...base, id: 'p2', username: 'bo' } });
    expect(host('overlay-like-mild')).toHaveLength(0);
    expect(host('feed-card')).toHaveLength(1);
    expect(host('vote-row')).toHaveLength(1);
  });

  test('the profile card keeps the decision-20 roll on the photo', () => {
    const { host } = render(false);
    expect(host('overlay-like-mild')).toHaveLength(1);
  });

  test('the owner never gets the curl', () => {
    const { host } = render(true, { ownerView: true, viewerId: 'owner' });
    expect(host('curl-underlay')).toHaveLength(0);
    expect(host('curl-canvas')).toHaveLength(0);
  });
});
