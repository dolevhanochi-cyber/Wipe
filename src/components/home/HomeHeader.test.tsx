/* eslint-disable import/first */
jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
}));

import { act, create } from 'react-test-renderer';

import { i18n } from '@/i18n';
import type { FeedPhoto } from '@/lib/feed';

import { HomeHeader } from './HomeHeader';

function photo(stage: FeedPhoto['stage'], likes: number): FeedPhoto {
  return {
    id: 'mine',
    owner_id: 'me',
    storage_path: 'me/mine.jpg',
    caption: null,
    stage,
    likes_count: likes,
    downs_count: null,
    stage_reached_at: '2026-12-05T00:00:00Z',
    expires_at: '2026-12-06T00:00:00Z',
    grace_until: null,
    created_at: '2026-12-05T00:00:00Z',
    username: 'dolev',
    avatar_url: null,
    my_vote: null,
  };
}

function textOf(tree: ReturnType<typeof create>): string {
  return tree.root
    .findAll((node) => typeof node.props.children === 'string')
    .map((node) => node.props.children)
    .join('\n');
}

describe('owner card', () => {
  test('a new photo is on its way to silver, with the private card details', async () => {
    await i18n.changeLanguage('en');
    let tree: ReturnType<typeof create>;
    act(() => {
      tree = create(
        <HomeHeader
          photos={[photo('new', 4)]}
          viewerId="me"
          tab="public"
          onTab={() => undefined}
          nowMs={Date.parse('2026-12-05T12:00:00Z')}
          onRetry={() => undefined}
        />,
      );
    });
    const text = textOf(tree!);
    expect(text).toContain('Your photo is on its way to Silver');
    expect(text).not.toContain('on its way to Gold');
    expect(text).toContain('Only you can see this');
    expect(text).not.toContain('Following');
    expect(tree!.root.findByProps({ testID: 'owner-thumb' })).toBeTruthy();
    expect(tree!.root.findByProps({ testID: 'owner-timer' })).toBeTruthy();
    expect(tree!.root.findByProps({ testID: 'owner-progress' })).toBeTruthy();
    expect(tree!.root.findByProps({ testID: 'owner-lock' })).toBeTruthy();
    tree!.unmount();
  });

  test('a failed owner read offers try again', async () => {
    await i18n.changeLanguage('he');
    const onRetry = jest.fn();
    let tree: ReturnType<typeof create>;
    act(() => {
      tree = create(
        <HomeHeader
          photos={[{ ...photo('new', 4), privateUnavailable: true }]}
          viewerId="me"
          tab="public"
          onTab={() => undefined}
          nowMs={Date.parse('2026-12-05T12:00:00Z')}
          onRetry={onRetry}
        />,
      );
    });
    expect(textOf(tree!)).toContain('התמונה שלך בדרך לכסף');
    await act(async () => {
      tree!.root.findByProps({ testID: 'feed-retry' }).props.onPress();
    });
    expect(onRetry).toHaveBeenCalled();
    tree!.unmount();
  });
});

describe('F08: no empty stars row on the feed', () => {
  function render(photos: FeedPhoto[]) {
    let tree!: ReturnType<typeof create>;
    act(() => {
      tree = create(
        <HomeHeader photos={photos} viewerId="viewer" tab="public" onTab={() => undefined} nowMs={0} onRetry={() => undefined} />,
      );
    });
    return tree;
  }

  test('hidden with no weekly stars, shown when there are some', () => {
    const none = render([photo('new', 3)]);
    expect(none.root.findAll((node) => node.props.testID === 'home-stars-head')).toHaveLength(0);
    expect(textOf(none)).not.toContain(i18n.t('home.stars_title'));
    expect(textOf(none)).not.toContain(i18n.t('stars.empty'));
    const some = render([{ ...photo('star', 300), id: 's1', owner_id: 'other' }]);
    expect(some.root.findAll((node) => node.props.testID === 'home-stars-head').length).toBeGreaterThan(0);
  });
});
