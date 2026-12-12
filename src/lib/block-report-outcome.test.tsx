// @ts-nocheck
/* eslint-disable import/first */
// v7.7.1 B28-1: on another person's profile, block + "also report" switches to the "blocked"
// screen, which must show whether the report went through.
const mockFileProfileReport = jest.fn();
jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => ({ username: 'bob' }),
}));
jest.mock('@/auth/AuthProvider', () => ({
  useAuth: () => ({ session: { user: { id: 'me', email_confirmed_at: '2026-12-01T00:00:00Z' } }, preview: false }),
}));
jest.mock('@/lib/supabase', () => ({ getSupabase: () => ({}) }));
// v7.8a rebase: the screen moved into (tabs) and uses the safe area and LocaleProvider.
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: jest.requireActual('react-native').View,
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock('@/components/i18n/LocaleProvider', () => ({
  useLocale: () => ({ ready: true, locale: 'he', choice: 'auto', setChoice: async () => undefined }),
}));
jest.mock('@/lib/public-profile', () => ({
  ...jest.requireActual('@/lib/public-profile'),
  loadPublicProfile: jest.fn(async () => ({ status: 'found', person: { id: 'them', username: 'bob', display_name: null } })),
}));
jest.mock('@/lib/blocks', () => ({
  ...jest.requireActual('@/lib/blocks'),
  blockUser: jest.fn(async () => undefined),
  unblockUser: jest.fn(async () => undefined),
  loadBlockList: jest.fn(async () => []),
  loadBlockPeer: jest.fn(async () => null),
}));
jest.mock('@/lib/admin', () => ({
  ...jest.requireActual('@/lib/admin'),
  captureOwnerPhotoId: jest.fn(async () => 'p1'),
  fileProfileReport: (...args) => mockFileProfileReport(...args),
}));

import { act, create } from 'react-test-renderer';

import OtherProfileScreen from '@/app/(app)/(tabs)/u/[username]';
import { t } from '@/i18n';
import { PRODUCT_CONFIG } from '@/lib/product-config';

const config = PRODUCT_CONFIG as { blockingEnabled: boolean };
const press = (tree, id) => {
  const node = tree.root.findAll((n) => n.props.testID === id && typeof n.props.onPress === 'function')[0];
  if (!node) throw new Error('no pressable ' + id);
  node.props.onPress();
};
const has = (tree, id) => tree.root.findAll((n) => n.props.testID === id).length > 0;
const text = (tree) => JSON.stringify(tree.toJSON());

async function blockAndReport() {
  let tree;
  await act(async () => {
    tree = create(<OtherProfileScreen />);
  });
  act(() => press(tree, 'other-menu'));
  act(() => press(tree, 'other-block'));
  act(() => press(tree, 'block-also-report'));
  act(() => press(tree, 'block-reason-r_spam'));
  await act(async () => {
    press(tree, 'block-confirm');
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
  await act(async () => {
    await Promise.resolve();
  });
  return tree;
}

describe('B28-1: the blocked screen shows the outcome of the report sent with the block', () => {
  beforeEach(() => {
    config.blockingEnabled = true;
    mockFileProfileReport.mockReset();
  });
  afterEach(() => {
    config.blockingEnabled = false;
  });

  test('report failed (503): the blocked screen shows the error', async () => {
    mockFileProfileReport.mockRejectedValue({ status: 503, message: 'Service Unavailable' });
    const tree = await blockAndReport();
    expect(mockFileProfileReport).toHaveBeenCalledTimes(1);
    expect(has(tree, 'profile-blocked')).toBe(true);
    expect(has(tree, 'profile-blocked-report-error')).toBe(true);
    expect(text(tree)).toContain(t('err.generic'));
    expect(has(tree, 'profile-blocked-report-sent')).toBe(false);
    act(() => tree.unmount());
  });

  test('report sent: the blocked screen confirms it', async () => {
    mockFileProfileReport.mockResolvedValue(undefined);
    const tree = await blockAndReport();
    expect(has(tree, 'profile-blocked')).toBe(true);
    expect(has(tree, 'profile-blocked-report-sent')).toBe(true);
    expect(text(tree)).toContain(t('report.sent_title'));
    expect(has(tree, 'profile-blocked-report-error')).toBe(false);
    act(() => tree.unmount());
  });

  test('duplicate report: the blocked screen says so', async () => {
    mockFileProfileReport.mockRejectedValue({
      code: '23505',
      message: 'duplicate key value violates unique constraint "reports_one_per_person"',
    });
    const tree = await blockAndReport();
    expect(has(tree, 'profile-blocked')).toBe(true);
    expect(has(tree, 'profile-blocked-report-error')).toBe(true);
    act(() => tree.unmount());
  });
});
