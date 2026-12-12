// @ts-nocheck
/* eslint-disable import/first */
// B29-1 and the v7.7 note: report outcome/panel state must not leak from one block to the next.
const mockFileProfileReport = jest.fn();
const mockRouter = { replace: jest.fn(), push: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) };
jest.mock('expo-router', () => ({
  get router() {
    return mockRouter;
  },
  Redirect: () => null,
  useLocalSearchParams: () => ({ username: 'bob' }),
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: jest.requireActual('react-native').View,
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock('@/components/i18n/LocaleProvider', () => ({
  useLocale: () => ({ ready: true, locale: 'he', choice: 'auto', setChoice: async () => undefined }),
}));
jest.mock('@/auth/AuthProvider', () => ({
  useAuth: () => ({ session: { user: { id: 'me', email_confirmed_at: '2026-12-01T00:00:00Z' } }, preview: false, profile: { username: 'me' } }),
}));
jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({ storage: { from: () => ({ getPublicUrl: (p) => ({ data: { publicUrl: p } }) }) } }),
}));
jest.mock('@/lib/public-profile', () => ({
  ...jest.requireActual('@/lib/public-profile'),
  loadPublicProfile: jest.fn(async () => ({ status: 'found', person: { id: 'them', username: 'bob', display_name: null } })),
  loadPublicGallery: jest.fn(async () => []),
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
const settle = async () => {
  for (let i = 0; i < 6; i += 1) await act(async () => { await Promise.resolve(); });
};

async function block(tree, alsoReport) {
  if (!has(tree, 'other-menu-box')) act(() => press(tree, 'other-menu'));
  act(() => press(tree, 'other-block'));
  if (alsoReport) {
    act(() => press(tree, 'block-also-report'));
    act(() => press(tree, 'block-reason-r_spam'));
  }
  act(() => press(tree, 'block-confirm'));
  await settle();
}

describe('B29-1: block, report, unblock, block without a report', () => {
  beforeEach(() => {
    config.blockingEnabled = true;
    mockFileProfileReport.mockReset();
  });
  afterEach(() => {
    config.blockingEnabled = false;
  });

  test('the second block shows no "תודה, קיבלנו" and sends no report', async () => {
    mockFileProfileReport.mockResolvedValue(undefined);
    let tree;
    await act(async () => {
      tree = create(<OtherProfileScreen />);
    });
    await settle();
    await block(tree, true);
    expect(mockFileProfileReport).toHaveBeenCalledTimes(1);
    expect(has(tree, 'profile-blocked')).toBe(true);
    expect(has(tree, 'profile-blocked-report-sent')).toBe(true);

    await act(async () => press(tree, 'profile-unblock'));
    await settle();
    expect(has(tree, 'profile-blocked')).toBe(false);
    // v7.7 note: the old report panel does not come back after the unblock.
    expect(text(tree)).not.toContain(t('report.title_user'));

    await block(tree, false);
    expect(mockFileProfileReport).toHaveBeenCalledTimes(1);
    expect(has(tree, 'profile-blocked')).toBe(true);
    expect(has(tree, 'profile-blocked-report-sent')).toBe(false);
    expect(text(tree)).not.toContain(t('report.sent_title'));
    expect(has(tree, 'profile-blocked-report-error')).toBe(false);
    act(() => tree.unmount());
  });

  test('a failed report does not show its error on the next block without a report', async () => {
    mockFileProfileReport.mockRejectedValue({ status: 503, message: 'Service Unavailable' });
    let tree;
    await act(async () => {
      tree = create(<OtherProfileScreen />);
    });
    await settle();
    await block(tree, true);
    expect(has(tree, 'profile-blocked-report-error')).toBe(true);
    await act(async () => press(tree, 'profile-unblock'));
    await settle();
    await block(tree, false);
    expect(has(tree, 'profile-blocked')).toBe(true);
    expect(has(tree, 'profile-blocked-report-error')).toBe(false);
    act(() => tree.unmount());
  });
});
