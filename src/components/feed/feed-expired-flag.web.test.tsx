/* eslint-disable import/first */
// v7.7.1 F10: other people's expired photos stay in the feed while feedHideExpiredEnabled is off.
jest.mock('expo-asset', () => ({
  Asset: {
    fromModule: () => {
      throw new TypeError('resolveAssetSource is not a function');
    },
  },
}));

jest.mock('expo-router', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require('react');
  return {
    useFocusEffect: (effect: () => void | (() => void)) => {
      React.useEffect(() => effect(), [effect]);
    },
  };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

jest.mock('@/auth/AuthProvider', () => ({
  useAuth: () => ({ session: { user: { id: 'user-1' } }, preview: false }),
}));

jest.mock('@/lib/feed', () => ({
  loadFeed: jest.fn(async () => [
    {
      id: 'photo-expired',
      owner_id: 'someone-else',
      storage_path: 'someone-else/photo-expired.jpg',
      caption: null,
      stage: 'new',
      likes_count: 4,
      downs_count: null,
      stage_reached_at: '2020-12-04T00:00:00Z',
      expires_at: '2020-12-05T00:00:00Z',
      grace_until: null,
      created_at: '2020-12-04T00:00:00Z',
      username: 'ada',
      avatar_url: null,
      my_vote: null,
    },
  ]),
  castVote: jest.fn(),
  clearVote: jest.fn(),
  photoUrl: () => null,
}));

import { Image } from 'react-native';
import { act, create } from 'react-test-renderer';

import HomeScreen from '@/app/(app)/(tabs)/index';
import { feedShowsCard } from '@/lib/feed-visibility';
import { PRODUCT_CONFIG } from '@/lib/product-config';

const config = PRODUCT_CONFIG as { feedHideExpiredEnabled: boolean };

async function renderFeed() {
  let tree: ReturnType<typeof create>;
  await act(async () => {
    tree = create(<HomeScreen />);
    await Promise.resolve();
    await Promise.resolve();
  });
  return tree!;
}

function expiredCards(tree: ReturnType<typeof create>) {
  return tree.root.findAll((node) => node.props.testID === 'feed-card').length;
}

describe('v7.7.1 F10 behind feedHideExpiredEnabled', () => {
  beforeAll(() => {
    Object.defineProperty(Image, 'resolveAssetSource', { configurable: true, value: undefined });
  });
  afterEach(() => {
    config.feedHideExpiredEnabled = false;
  });

  test('the flag ships off', () => {
    expect(PRODUCT_CONFIG.feedHideExpiredEnabled).toBe(false);
  });

  test('flag off: the feed shows an expired photo of another person (as in v7.6c)', async () => {
    const tree = await renderFeed();
    expect(expiredCards(tree)).toBeGreaterThan(0);
    tree.unmount();
  });

  test('flag on: the feed hides an expired photo of another person', async () => {
    config.feedHideExpiredEnabled = true;
    const tree = await renderFeed();
    expect(expiredCards(tree)).toBe(0);
    tree.unmount();
  });

  test('feedShowsCard follows the flag by default', () => {
    const expired = { owner_id: 'other', stage: 'new' as const, expires_at: '2026-12-11T11:00:00Z', grace_until: null };
    const now = Date.parse('2026-12-11T12:00:00Z');
    expect(feedShowsCard(expired, 'me', now)).toBe(true);
    config.feedHideExpiredEnabled = true;
    expect(feedShowsCard(expired, 'me', now)).toBe(false);
  });
});
