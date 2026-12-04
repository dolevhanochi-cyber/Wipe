/* eslint-disable import/first */
jest.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
  },
}));

import { act, create } from 'react-test-renderer';

import { PhotoCard } from '@/components/feed/PhotoCard';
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
  expires_at: '2026-01-02T00:00:00Z',
  grace_until: null,
  created_at: '2026-01-01T00:00:00Z',
  username: 'ada',
  avatar_url: null,
  my_vote: 'down',
};

describe('PhotoCard undo wiring', () => {
  test('the undo button restores the vote from before this one', () => {
    const onVote = jest.fn();
    const onUndo = jest.fn();
    let tree: ReturnType<typeof create>;
    act(() => {
      tree = create(
        <PhotoCard
          photo={photo}
          viewerId="voter"
          nowMs={Date.parse('2026-01-01T00:00:00Z')}
          busy={false}
          ownerView={false}
          onVote={onVote}
          onUndo={onUndo}
        />,
      );
    });
    act(() => {
      tree.root.findByProps({ testID: 'roll-up' }).props.onPress();
    });
    expect(onVote).toHaveBeenCalledWith('like');
    act(() => {
      tree.root.findByProps({ testID: 'vote-undo' }).props.onPress();
    });
    expect(onUndo).toHaveBeenCalledWith('down');
  });
});
