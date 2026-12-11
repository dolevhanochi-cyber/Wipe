// @ts-nocheck
/* eslint-disable import/first */
const mockReplace = jest.fn();
jest.mock('expo-router', () => ({ router: { replace: (...args) => mockReplace(...args), push: jest.fn() } }));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }) => children,
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock('@/lib/thresholds', () => ({
  defaultUploadThresholds: () => ({ newHours: 24, s: 100, b: 30, barHours: 12 }),
  loadUploadThresholds: async () => ({ newHours: 24, s: 100, b: 30, barHours: 12 }),
}));

import { act, create } from 'react-test-renderer';
import { readFileSync } from 'fs';
import { join } from 'path';

import IntroScreen from '@/app/(app)/intro';
import { t } from '@/i18n';
import {
  FEED_HINT_KEY,
  INTRO_KEY,
  afterAvatarPath,
  feedHintKeys,
  hintText,
  introCards,
  markSeen,
  resetOnboardingForTests,
  seen,
} from '@/lib/onboarding';

const text = (tree) => JSON.stringify(tree.toJSON());
const press = (tree, id) => tree.root.findAll((node) => node.props.testID === id && node.props.onPress)[0].props.onPress();
const src = (file) => readFileSync(join(__dirname, '..', file), 'utf8');

beforeEach(() => {
  resetOnboardingForTests();
  mockReplace.mockClear();
});

describe('F06: intro cards after the avatar step', () => {
  test('once, then the feed', () => {
    expect(afterAvatarPath()).toBe('/intro');
    markSeen(INTRO_KEY);
    expect(afterAvatarPath()).toBe('/');
    expect(src('app/(app)/avatar.tsx')).toContain('router.replace(afterAvatarPath() as Href)');
  });

  test('cards use the existing onb / upload copy; the 100/24 card only with default goals', () => {
    expect(introCards(true).map((card) => card.title)).toEqual(['onb.title', 'upload.you_have_24', 'onb.done_title']);
    expect(introCards(false).map((card) => card.title)).toEqual(['onb.title', 'onb.done_title']);
  });

  test('next, next, to the feed; skip marks it seen', async () => {
    let tree;
    await act(async () => {
      tree = create(<IntroScreen />);
    });
    expect(text(tree)).toContain(t('onb.title'));
    expect(text(tree)).toContain(t('common.skip'));
    act(() => press(tree, 'intro-next'));
    expect(text(tree)).toContain(t('upload.you_have_24'));
    act(() => press(tree, 'intro-next'));
    expect(text(tree)).toContain(t('onb.done_title'));
    expect(text(tree)).toContain(t('onb.done_cta'));
    act(() => press(tree, 'intro-next'));
    expect(mockReplace).toHaveBeenCalledWith('/');
    expect(seen(INTRO_KEY)).toBe(true);

    resetOnboardingForTests();
    await act(async () => {
      tree = create(<IntroScreen />);
    });
    act(() => press(tree, 'intro-skip'));
    expect(seen(INTRO_KEY)).toBe(true);
  });
});

describe('F11 / F06: one-time feed hint', () => {
  test('lines follow the feature flags', () => {
    expect(feedHintKeys({ reactions: true, wow: true })).toEqual(['home.swipe_hint', 'reaction.hint', 'wow.hint']);
    expect(feedHintKeys({ reactions: false, wow: false })).toEqual(['home.swipe_hint']);
    expect(hintText('a<br>b')).toBe('a\nb');
    expect(seen(FEED_HINT_KEY)).toBe(false);
    const feed = src('app/(app)/(tabs)/index.tsx');
    expect(feed).toContain('testID="feed-hint"');
    expect(feed).toContain('markSeen(FEED_HINT_KEY)');
  });

  test('the reaction roll has a visible word', () => {
    expect(src('components/feed/ReactionBar.tsx')).toContain("t('reaction.add')");
  });
});

describe('F05: a Hebrew line under the slogan', () => {
  test('welcome shows splash.how', () => {
    expect(src('app/welcome.tsx')).toContain("t('splash.how')");
    expect(String(t('splash.how'))).toMatch(/מצביעים על תמונות/);
  });
});
