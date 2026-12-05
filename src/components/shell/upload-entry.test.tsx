// @ts-nocheck
/* eslint-disable import/first */
jest.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
  },
}));

type Nav = {
  path: string;
  setPath: (next: string) => void;
  subscribe: (listener: (next: string) => void) => () => void;
  screens: { name: string; href: unknown }[];
};

function nav(): Nav {
  return (globalThis as typeof globalThis & { __wipeNav: Nav }).__wipeNav;
}

jest.mock('expo-router', () => {
  const listeners = new Set();
  const state = {
    path: '/',
    screens: [],
    setPath(next) {
      state.path = next;
      listeners.forEach((listener) => listener(next));
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  globalThis.__wipeNav = state;
  return {
    router: {
      push: (href) => state.setPath(String(href)),
      replace: jest.fn(),
      back: jest.fn(),
      canGoBack: () => false,
    },
    usePathname: () => state.path,
  };
});

jest.mock('expo-router/js-tabs', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require('react');
  function Screen(props) {
    globalThis.__wipeNav.screens.push({
      name: props.name,
      href: props.options?.href,
    });
    return null;
  }
  function Tabs({ children }) {
    return React.createElement(React.Fragment, null, children);
  }
  return { Tabs: Object.assign(Tabs, { Screen }) };
});

jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true })),
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));

jest.mock('@/auth/AuthProvider', () => ({
  useAuth: () => ({ session: { user: { id: 'user-1' } }, preview: false, needsAvatar: false }),
}));

import { useEffect, useState } from 'react';
import { act, create } from 'react-test-renderer';

import { i18n } from '@/i18n';

import TabLayout from '@/app/(app)/(tabs)/_layout';
import UploadScreen from '@/app/(app)/(tabs)/upload';
import { TopBar } from '@/components/shell/TopBar';

const TABS = ['index', 'discover', 'stars', 'notifications', 'profile'] as const;
const HIDDEN = ['upload', 'search', 'leaderboard', 'favorites', 'settings'] as const;

function Host() {
  const [route, setRoute] = useState(nav().path);
  useEffect(() => nav().subscribe(setRoute), []);
  return (
    <>
      <TopBar />
      {route === '/upload' ? <UploadScreen /> : null}
    </>
  );
}

describe('upload from the gold plus', () => {
  test('hidden screens stay reachable, including language', () => {
    nav().screens.length = 0;
    act(() => {
      create(<TabLayout />);
    });
    for (const name of HIDDEN) {
      const screen = nav().screens.find((item) => item.name === name);
      expect(screen).toBeDefined();
      expect(screen?.href).not.toBe(null);
    }
  });

  test.each(TABS.flatMap((tab) => (['he', 'en'] as const).map((locale) => [tab, locale] as const)))(
    'pressing + on %s opens upload in %s',
    async (tab, locale) => {
      await i18n.changeLanguage(locale);
      nav().setPath(tab === 'index' ? '/' : `/${tab}`);
      let tree: ReturnType<typeof create>;
      await act(async () => {
        tree = create(<Host />);
      });
      await act(async () => {
        tree!.root.findByProps({ testID: 'topbar-upload' }).props.onPress();
      });
      expect(tree!.root.findByProps({ testID: 'upload-screen' }).props.children).toBe(
        locale === 'he' ? 'תמונה חדשה' : 'New photo',
      );
      act(() => {
        tree!.unmount();
      });
    },
  );
});
