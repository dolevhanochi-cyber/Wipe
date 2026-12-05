// @ts-nocheck
/* eslint-disable import/first */
const localeBox = { locale: 'he' };

jest.mock('@/components/i18n/LocaleProvider', () => ({
  useLocale: () => ({
    ready: true,
    locale: localeBox.locale,
    choice: 'auto',
    setChoice: async () => undefined,
  }),
}));

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { StyleSheet } from 'react-native';
import { act, create } from 'react-test-renderer';

import { PhotoCard } from '@/components/feed/PhotoCard';
import { i18n } from '@/i18n';
import type { FeedPhoto } from '@/lib/feed';
import { swipeDecision } from '@/lib/swipe';

function photo(overrides = {}) {
  return {
    id: 'p1',
    owner_id: 'owner',
    storage_path: 'owner/p1.jpg',
    caption: 'a sunny ledge',
    stage: 'new',
    likes_count: 7,
    downs_count: 4,
    stage_reached_at: '2026-01-01T00:00:00Z',
    expires_at: '2026-01-02T00:00:00Z',
    grace_until: null,
    created_at: '2026-01-01T00:00:00Z',
    username: 'ada',
    avatar_url: null,
    my_vote: null,
    ...overrides,
  };
}

function renderCard(overrides = {}, ownerView = false) {
  const onVote = jest.fn();
  let tree;
  act(() => {
    tree = create(
      <PhotoCard
        floating
        photo={photo(overrides)}
        viewerId="voter"
        nowMs={Date.parse('2026-01-01T12:00:00Z')}
        busy={false}
        ownerView={ownerView}
        onVote={onVote}
        onUndo={jest.fn()}
      />,
    );
  });
  return { tree, onVote };
}

function ids(node) {
  const found = [];
  const walk = (current) => {
    if (current.props?.testID) found.push(current.props.testID);
    for (const child of current.children ?? []) {
      if (child && typeof child === 'object') walk(child);
    }
  };
  walk(node);
  return found;
}

describe('feed vote buttons stay on physical sides', () => {
  beforeEach(async () => {
    localeBox.locale = 'he';
    await act(async () => {
      await i18n.changeLanguage('he');
    });
  });

  test('Hebrew and English keep like on the right, unlike on the left, and both say Wipe', async () => {
    expect(swipeDecision(120, 300)).toBe('like');
    expect(swipeDecision(-120, 300)).toBe('down');
    for (const locale of ['he', 'en']) {
      localeBox.locale = locale;
      await act(async () => {
        await i18n.changeLanguage(locale);
      });
      const { tree, onVote } = renderCard();
      const order = ids(tree.root.findByProps({ testID: 'feed-card' }));
      expect(order.indexOf('roll-down')).toBeLessThan(order.indexOf('roll-up'));
      expect(order.indexOf('photo-frame')).toBeLessThan(order.indexOf('vote-row'));
      expect(order.indexOf('vote-row')).toBeLessThan(order.indexOf('card-caption'));
      const row = tree.root.findByProps({ testID: 'vote-row' });
      expect(row.props.style.direction).toBe('ltr');
      expect(row.props.style.flexDirection).toBe('row');
      const likeInner = ids(tree.root.findByProps({ testID: 'vote-inner-like' }));
      const iconAt = likeInner.indexOf('vote-icon-like');
      const labelAt = likeInner.indexOf('vote-label-like');
      if (locale === 'he') expect(iconAt).toBeGreaterThan(labelAt);
      else expect(iconAt).toBeLessThan(labelAt);
      expect(tree.root.findByProps({ testID: 'vote-label-like' }).props.children).toBe('Wipe');
      expect(tree.root.findByProps({ testID: 'vote-label-down' }).props.children).toBe('Wipe');
      act(() => {
        tree.root.findByProps({ testID: 'roll-up' }).props.onPress();
      });
      act(() => {
        tree.root.findByProps({ testID: 'roll-down' }).props.onPress();
      });
      expect(onVote).toHaveBeenNthCalledWith(1, 'like');
      expect(onVote).toHaveBeenNthCalledWith(2, 'down');
      tree.unmount();
    }
  });

  test('gold and star keep a disabled unlike with a lock, and the owner sees no pills', () => {
    for (const stage of ['gold', 'star']) {
      const { tree, onVote } = renderCard({ stage });
      const down = tree.root.findByProps({ testID: 'roll-down' });
      expect(down.props.accessibilityState.disabled).toBe(true);
      expect(down.findByProps({ testID: 'vote-lock' })).toBeTruthy();
      const off = StyleSheet.flatten(down.props.style({ pressed: false }));
      expect(off.opacity).toBe(0.45);
      act(() => {
        down.props.onPress();
      });
      expect(onVote).not.toHaveBeenCalled();
      act(() => {
        tree.root.findByProps({ testID: 'roll-up' }).props.onPress();
      });
      expect(onVote).toHaveBeenCalledWith('like');
      tree.unmount();
    }
    const owner = renderCard({}, true);
    expect(owner.tree.root.findAllByProps({ testID: 'vote-row' })).toHaveLength(0);
    owner.tree.unmount();
  });

  test('the vote row source does not reverse with locale', () => {
    const root = join(__dirname, '..', '..');
    const combined = ['components/feed/PhotoCard.tsx', 'components/feed/VotePills.tsx', 'constants/vote-pills.ts']
      .map((file) => readFileSync(join(root, file), 'utf8'))
      .join('\n');
    expect(combined).not.toContain('row-reverse');
    expect(combined).not.toContain('actionsRtl');
    expect(combined).not.toContain('I18nManager');
    expect(combined).not.toContain('marginStart');
    expect(combined).not.toContain('marginEnd');
  });
});
