// @ts-nocheck
/* eslint-disable import/first */
const mockSignOut = jest.fn(async () => undefined);
jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock('@/components/i18n/LocaleProvider', () => ({
  useLocale: () => ({ ready: true, locale: 'he', choice: 'auto', setChoice: async () => undefined }),
}));
jest.mock('@/auth/AuthProvider', () => ({
  useAuth: () => ({
    session: { user: { id: 'me', email: 'a@example.com' } },
    profile: { username: 'ada' },
    preview: false,
    signOut: (...args) => mockSignOut(...args),
  }),
}));

import { readFileSync } from 'fs';
import { join } from 'path';
import { act, create } from 'react-test-renderer';

import SettingsScreen from '@/app/(app)/(tabs)/settings';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { t } from '@/i18n';
import { achieveNumbers, achieveSub } from '@/lib/achievements';
import { APP_RELEASE, APP_SW_CACHE } from '@/lib/release';
import { MAX_THRESHOLDS } from '@/lib/thresholds';

const text = (tree) => JSON.stringify(tree.toJSON());
const press = (tree, id) => tree.root.findAll((node) => node.props.testID === id && node.props.onPress)[0].props.onPress();
const has = (tree, id) => tree.root.findAll((node) => node.props.testID === id).length > 0;
const src = (file) => readFileSync(join(__dirname, '..', file), 'utf8');

describe('F27: log out asks first', () => {
  test('one tap opens the question; cancel keeps you in; confirm signs out', async () => {
    mockSignOut.mockClear();
    let tree;
    await act(async () => {
      tree = create(<SettingsScreen />);
    });
    act(() => press(tree, 'sign-out'));
    expect(mockSignOut).not.toHaveBeenCalled();
    expect(text(tree)).toContain(t('settings.logout_confirm'));
    act(() => press(tree, 'logout-cancel'));
    expect(has(tree, 'logout-confirm')).toBe(false);
    expect(mockSignOut).not.toHaveBeenCalled();
    act(() => press(tree, 'sign-out'));
    await act(async () => press(tree, 'logout-confirm-yes'));
    expect(mockSignOut).toHaveBeenCalledTimes(1);
  });
});

describe('B28 settings: the sign-out group has no duplicate header', () => {
  test('no "יציאה" section header above the "יציאה" row; the row and its spacing stay', async () => {
    let tree;
    await act(async () => {
      tree = create(<SettingsScreen />);
    });
    const rendered = JSON.stringify(tree.toJSON());
    expect(rendered.split(`"${t('settings.logout')}"`).length - 1).toBe(1);
    const source = src('app/(app)/(tabs)/settings/index.tsx');
    expect(source).not.toContain("t('settings.group_this_account')");
    expect(source).toContain('testID="settings-logout-gap"');
    expect(source).toContain("label={t('settings.logout')}");
  });
});

describe('F28: settings labels and version', () => {
  test('headings, language and the real release', async () => {
    expect(t('settings.group_this_account')).toBe('יציאה');
    expect(t('lang.auto')).toBe('אוטומטי (לפי שפת הטלפון)');
    let tree;
    await act(async () => {
      tree = create(<SettingsScreen />);
    });
    expect(text(tree)).toContain(`Wipe ${APP_RELEASE}`);
    expect(text(tree)).not.toContain('Wipe 1.0');
  });

  test('release and service-worker cache are bumped together', () => {
    expect(src('../public/sw.js')).toContain(`'${APP_SW_CACHE}'`);
  });
});

describe('F23: notifications empty state', () => {
  test('clear copy and no "today" heading over nothing', () => {
    expect(t('notif.empty')).toMatch(/לכסף, לזהב או לכוכב/);
    const screen = src('app/(app)/(tabs)/notifications.tsx');
    expect(screen).toContain('testID="notif-empty"');
    const empty = screen.slice(screen.indexOf('groups.length === 0'), screen.indexOf('groups.map'));
    expect(empty).not.toContain("t('common.today')");
  });
});

describe('F24: achievements explained from the live goals', () => {
  test('numbers follow the goals, digits isolated', () => {
    const line = achieveSub(String(t('profile.achieve_sub', achieveNumbers(MAX_THRESHOLDS.s ? { ...MAX_THRESHOLDS, newHours: 24 } : MAX_THRESHOLDS))));
    expect(line).toContain(`\u2066${MAX_THRESHOLDS.s}\u2069`);
    expect(achieveNumbers({ s: 80, newHours: 24, gold: 300, star: 1000 })).toEqual({ s: '80', h: '24', gold: '300', star: '1,000' });
    const profile = src('app/(app)/(tabs)/profile.tsx');
    expect(profile).toContain('profile-achieve-sub');
    expect(profile).not.toContain("t('profile.tab_ontheway')");
    expect(profile).toContain("t('profile.live_now')");
  });
});

describe('F29: offline banner', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis.navigator, 'onLine');
  afterEach(() => {
    if (original) Object.defineProperty(globalThis.navigator, 'onLine', original);
  });

  test('hidden online, shown offline with retry', async () => {
    Object.defineProperty(globalThis.navigator, 'onLine', { configurable: true, get: () => true });
    let tree;
    await act(async () => {
      tree = create(<OfflineBanner />);
    });
    expect(tree.toJSON()).toBeNull();
    Object.defineProperty(globalThis.navigator, 'onLine', { configurable: true, get: () => false });
    await act(async () => {
      tree = create(<OfflineBanner />);
    });
    expect(text(tree)).toContain(t('err.offline_title'));
    expect(text(tree)).toContain(t('common.retry'));
    expect(src('app/(app)/_layout.tsx')).toContain('<OfflineBanner />');
  });
});

describe('F33: Hebrew vote labels', () => {
  test('aria says liked / not liked', () => {
    expect(t('card.aria_wipe_up')).toBe('אהבתי');
    expect(t('card.aria_wipe_down')).toBe('לא אהבתי');
  });
});
