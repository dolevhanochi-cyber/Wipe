// @ts-nocheck
/* eslint-disable import/first */
// B29-2: a swipe vote handed off to the next card must show the same "אהבת" / "לא אהבת" as a button vote.
jest.mock('@/components/i18n/LocaleProvider', () => ({
  useLocale: () => ({ ready: true, locale: 'he', choice: 'auto', setChoice: async () => undefined }),
}));
// The curl animation is replaced by an immediate hand-off, so the test does not wait for frames.
jest.mock('@/components/feed/PageCurl', () => {
  const React = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const actual = jest.requireActual('@/components/feed/PageCurl');
  const MockPageCurl = React.forwardRef((props, ref) => {
      React.useImperativeHandle(ref, () => ({
        commit: (fromDx, handOff) => handOff(fromDx >= 0 ? 'like' : 'down'),
        snapBack: () => undefined,
        busy: () => false,
      }));
      return <View>{props.children}</View>;
  });
  MockPageCurl.displayName = 'MockPageCurl';
  return { ...actual, PageCurl: MockPageCurl };
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, create } from 'react-test-renderer';

import { PhotoCard } from '@/components/feed/PhotoCard';

const photo = {
  id: 'p1', owner_id: 'owner', storage_path: 'owner/p1.jpg', caption: null, stage: 'new', likes_count: 3,
  downs_count: null, stage_reached_at: '2026-01-01T00:00:00Z', expires_at: '2099-01-02T00:00:00Z', grace_until: null,
  created_at: '2026-01-01T00:00:00Z', username: 'ada', avatar_url: null, my_vote: null,
};
const next = { ...photo, id: 'p2', storage_path: 'owner/p2.jpg' };

function swipe(tree, dx) {
  const hosts = tree.root.findAll((n) => typeof n.type === 'string' && n.props.onResponderRelease);
  const host = hosts.find((n) => n.props.onMoveShouldSetResponder) ?? hosts[0];
  if (!host) throw new Error('no responder');
  const ev = (pageX, startX = 200) => ({
    nativeEvent: { pageX, touches: [{ pageX }] },
    touchHistory: {
      touchBank: [{ touchActive: true, startPageX: startX, startPageY: 300, currentPageX: pageX, currentPageY: 300, previousPageX: startX, previousPageY: 300, currentTimeStamp: 2, previousTimeStamp: 1, startTimeStamp: 1 }],
      numberActiveTouches: 1,
      indexOfSingleActiveTouch: 0,
      mostRecentTimeStamp: 2,
    },
    persist: () => undefined,
  });
  act(() => {
    host.props.onStartShouldSetResponderCapture?.(ev(200));
    host.props.onResponderGrant?.(ev(200));
    host.props.onResponderMove?.(ev(200 + dx), { dx, dy: 0 });
    host.props.onResponderRelease(ev(200 + dx), { dx, dy: 0 });
  });
}

describe('B29-2: swipe votes pass their value to the feed toast', () => {
  test.each([
    ['right (like)', 200, 'like'],
    ['left (down)', -200, 'down'],
  ])('a swipe %s hands off with the vote value', (_label, dx, expected) => {
    const handOff = jest.fn(() => true);
    let tree;
    act(() => {
      tree = create(
        <PhotoCard photo={photo} viewerId="voter" nowMs={Date.parse('2026-01-01T00:00:00Z')} busy={false} ownerView={false}
          floating nextPhoto={next} onVote={jest.fn()} onUndo={jest.fn()} onSwipeHandOff={handOff} />,
      );
    });
    swipe(tree, dx);
    expect(handOff).toHaveBeenCalledTimes(1);
    expect(handOff.mock.calls[0][2]).toBe(expected);
    act(() => tree.unmount());
  });

  test('the feed forwards the third argument to handOff, which stores it for the toast', () => {
    const feed = readFileSync(join(__dirname, '../app/(app)/(tabs)/index.tsx'), 'utf8');
    expect(feed).toContain('onSwipeHandOff={(side, previous, value) => handOff(photo, next, side, previous, value)}');
    expect(feed).toContain('setSwipeUndo({ photo, previous, value, deadlineMs: openUndo(at).deadlineMs });');
    expect(feed).toContain('testID="swipe-vote-feedback"');
  });
});
