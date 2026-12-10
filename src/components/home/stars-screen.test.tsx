// @ts-nocheck
/* eslint-disable import/first */
jest.mock('@/lib/supabase', () => ({ getSupabase: () => ({ storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: 'https://x/y.jpg' } }) }) } }) }));
jest.mock('expo-router', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { useEffect } = require('react');
  return { router: { push: jest.fn() }, useFocusEffect: (cb) => useEffect(cb, [cb]) };
});
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@/components/i18n/LocaleProvider', () => ({
  useLocale: () => ({ ready: true, locale: 'he', choice: 'auto', setChoice: async () => undefined }),
}));
const mockStars = { value: null };
jest.mock('@/lib/weekly-stars', () => {
  const actual = jest.requireActual('@/lib/weekly-stars');
  return { ...actual, loadWeeklyStars: () => (mockStars.value instanceof Error ? Promise.reject(mockStars.value) : Promise.resolve(mockStars.value ?? actual.emptyWeeklyStars())) };
});

import { act, create } from 'react-test-renderer';

import StarsScreen from '@/app/(app)/(tabs)/stars';
import { i18n } from '@/i18n';

const texts = (tree) =>
  tree.root.findAll((n) => typeof n.props.children === 'string').map((n) => String(n.props.children)).join('|');
const has = (tree, id) => tree.root.findAll((n) => n.props.testID === id && typeof n.type !== 'string').length > 0;

async function render() {
  let tree;
  await act(async () => {
    tree = create(<StarsScreen />);
  });
  await act(async () => {});
  return tree;
}

const photo = (rank, likes, user) => ({ photoId: `p${rank}`, rank, likes, ownerId: user, username: user, displayName: null, avatarUrl: null, storagePath: `${user}/${rank}.jpg` });

beforeAll(async () => {
  await i18n.changeLanguage('he');
});

describe('stars screen on real data', () => {
  test('empty week keeps the approved empty states', async () => {
    mockStars.value = null;
    const tree = await render();
    expect(texts(tree)).toContain(i18n.t('stars.empty'));
    expect(has(tree, 'stars-hero')).toBe(false);
    expect(texts(tree)).toContain('\u2066—\u2069');
  });

  test('a board fills the hero, creators, photos and my place', async () => {
    mockStars.value = {
      photos: [photo(1, 2418, 'yoni.trips'), photo(2, 1906, 'maya.lens'), photo(3, 1577, 'liat.green'), photo(4, 1320, 'dana')],
      creators: [
        { ownerId: 'y', rank: 1, likes: 4800, username: 'yoni.trips', displayName: null, avatarUrl: null },
        { ownerId: 'm', rank: 2, likes: 4000, username: 'maya.lens', displayName: null, avatarUrl: null },
      ],
      me: { resetsAt: null, topN: 30, photoId: 'mine', photoRank: 37, photoLikes: 263, photoToTop: 41, creatorRank: 40, creatorLikes: 263, creatorToTop: 50 },
    };
    const tree = await render();
    const all = texts(tree);
    expect(has(tree, 'stars-hero')).toBe(true);
    expect(all).toContain('\u20662,418\u2069');
    expect(all).toContain('yoni.trips');
    expect(all).toContain(i18n.t('stars.likes_n', { n: '\u20664.8K\u2069' }));
    expect(all).toContain('\u20661,906\u2069');
    expect(all).toContain('\u2066#37\u2069');
    expect(all).toContain(i18n.t('stars.my_rank_photos_sub', { n: '\u206641\u2069' }));
    expect(all).not.toMatch(/wipe down|down/i);
  });

  test('a failing board falls back to the empty week', async () => {
    mockStars.value = new Error('rpc missing');
    const tree = await render();
    expect(texts(tree)).toContain(i18n.t('stars.empty'));
  });
});
