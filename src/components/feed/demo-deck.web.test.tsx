/* eslint-disable import/first */
jest.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
  },
}));

jest.mock('expo-asset', () => ({
  Asset: { fromModule: () => ({ uri: 'mem://overlay.webp' }) },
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
      id: 'mine',
      owner_id: 'user-1',
      storage_path: 'user-1/mine.jpg',
      caption: null,
      stage: 'new',
      likes_count: 1,
      downs_count: null,
      stage_reached_at: '2026-12-05T00:00:00Z',
      expires_at: null,
      grace_until: null,
      created_at: '2026-12-05T00:00:00Z',
      username: 'dolev',
      avatar_url: null,
      my_vote: null,
    },
  ]),
  castVote: jest.fn(),
  clearVote: jest.fn(),
  photoUrl: () => null,
}));

import { act, create } from 'react-test-renderer';

import { castVote, clearVote } from '@/lib/feed';

import HomeScreen from '@/app/(app)/(tabs)/index';

describe('demo deck', () => {
  test('swiping a demo card does not write to the network', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch');
    const writeCount = () =>
      fetchSpy.mock.calls.filter((call) => {
        const init = call[1] as { method?: string } | undefined;
        return Boolean(init?.method && init.method !== 'GET');
      }).length;
    const writesBefore = writeCount();
    let tree: ReturnType<typeof create>;
    await act(async () => {
      tree = create(<HomeScreen />);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(tree!.root.findAll((node) => node.props.testID === 'demo-badge').length).toBeGreaterThan(
      0,
    );
    const roll = tree!.root.findAll((node) => node.props.testID === 'roll-up')[0];
    await act(async () => {
      roll.props.onPress();
    });
    expect(castVote).not.toHaveBeenCalled();
    expect(clearVote).not.toHaveBeenCalled();
    expect(writeCount()).toBe(writesBefore);
    fetchSpy.mockRestore();
    tree!.unmount();
  });
});
