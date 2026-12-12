// v7.7.1 B28-4 (F18): after a vote the undo shows "אהבת" / "לא אהבת".
import { act, create } from 'react-test-renderer';

import { PhotoCard } from '@/components/feed/PhotoCard';
import { t } from '@/i18n';
import type { FeedPhoto } from '@/lib/feed';

const photo: FeedPhoto = {
  id: 'p1',
  owner_id: 'owner',
  storage_path: 'owner/p1.jpg',
  caption: null,
  stage: 'new',
  likes_count: 3,
  downs_count: null,
  stage_reached_at: '2026-01-01T00:00:00Z',
  expires_at: '2099-01-02T00:00:00Z',
  grace_until: null,
  created_at: '2026-01-01T00:00:00Z',
  username: 'ada',
  avatar_url: null,
  my_vote: null,
};

function render() {
  let tree: ReturnType<typeof create>;
  act(() => {
    tree = create(
      <PhotoCard
        photo={photo}
        viewerId="voter"
        nowMs={Date.parse('2026-01-01T00:00:00Z')}
        busy={false}
        ownerView={false}
        onVote={jest.fn()}
        onUndo={jest.fn()}
      />,
    );
  });
  return tree!;
}

const texts = (tree: ReturnType<typeof create>, id: string) =>
  tree.root
    .findAll((node) => node.props.testID === id && typeof node.type === 'string')
    .map((node) => JSON.stringify(node.props.children))
    .join(' ');

describe('B28-4: vote feedback (F18)', () => {
  test('before a vote there is no undo and no feedback', () => {
    const tree = render();
    expect(tree.root.findAll((n) => n.props.testID === 'vote-undo').length).toBe(0);
    act(() => tree.unmount());
  });

  test('a like shows "אהבת" next to undo', () => {
    const tree = render();
    act(() => {
      tree.root.findByProps({ testID: 'roll-up' }).props.onPress();
    });
    expect(texts(tree, 'vote-feedback')).toContain(t('home.voted_up'));
    expect(texts(tree, 'vote-feedback')).not.toContain(t('home.voted_down'));
    expect(JSON.stringify(tree.toJSON())).toContain(t('home.undo'));
    act(() => tree.unmount());
  });

  test('a down vote shows "לא אהבת" next to undo', () => {
    const tree = render();
    act(() => {
      tree.root.findByProps({ testID: 'roll-down' }).props.onPress();
    });
    expect(texts(tree, 'vote-feedback')).toContain(t('home.voted_down'));
    expect(JSON.stringify(tree.toJSON())).toContain(t('home.undo'));
    act(() => tree.unmount());
  });
});
