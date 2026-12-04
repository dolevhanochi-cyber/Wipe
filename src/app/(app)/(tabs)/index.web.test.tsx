/* eslint-disable import/first */
jest.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
  },
}));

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
      id: 'photo-1',
      owner_id: 'someone-else',
      storage_path: 'someone-else/photo-1.jpg',
      caption: null,
      stage: 'new',
      likes_count: 4,
      downs_count: null,
      stage_reached_at: '2026-12-04T00:00:00Z',
      expires_at: '2026-12-05T00:00:00Z',
      grace_until: null,
      created_at: '2026-12-04T00:00:00Z',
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

import HomeScreen from './index';

describe('web feed', () => {
  beforeAll(() => {
    Object.defineProperty(Image, 'resolveAssetSource', {
      configurable: true,
      value: undefined,
    });
  });

  test('a logged-in home screen still shows the card when roll preload throws', async () => {
    let tree: ReturnType<typeof create>;
    await act(async () => {
      tree = create(<HomeScreen />);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(tree!.root.findAllByProps({ testID: 'feed-card' }).length).toBeGreaterThan(0);
    tree!.unmount();
  });
});
