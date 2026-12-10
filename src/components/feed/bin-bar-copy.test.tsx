// @ts-nocheck
/* eslint-disable import/first */
// QA F-1: with the bin / stage job off, no copy promises a 12-hour bar or the Recycle Bin.
jest.mock('@/components/i18n/LocaleProvider', () => ({
  useLocale: () => ({ ready: true, locale: 'he', choice: 'auto', setChoice: async () => undefined }),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true })),
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));
jest.mock('@/auth/AuthProvider', () => ({
  useAuth: () => ({ session: { user: { id: 'owner' } }, preview: false, needsAvatar: false }),
}));

import { act, create } from 'react-test-renderer';

import UploadScreen from '@/app/(app)/(tabs)/upload';
import { PhotoCard } from '@/components/feed/PhotoCard';
import { i18n } from '@/i18n';
import { resetBinSchemaForTests } from '@/lib/bin-schema';
import { binBarCopyVisible, ownerBarLabel } from '@/lib/photo-rules';
import { PRODUCT_CONFIG } from '@/lib/product-config';

const CREATED = '2026-01-01T00:00:00Z';
const H = 3600000;

function renderCard(viewerId, nowMs, overrides = {}) {
  let tree;
  act(() => {
    tree = create(
      <PhotoCard
        floating
        photo={{
          id: 'p1',
          owner_id: 'owner',
          storage_path: 'owner/p1.jpg',
          caption: null,
          stage: 'new',
          likes_count: 7,
          downs_count: 0,
          stage_reached_at: CREATED,
          expires_at: '2026-01-02T00:00:00Z',
          grace_until: null,
          created_at: CREATED,
          username: 'ada',
          avatar_url: null,
          my_vote: null,
          ...overrides,
        }}
        viewerId={viewerId}
        nowMs={nowMs}
        busy={false}
        ownerView={viewerId === 'owner'}
        onVote={jest.fn()}
        onUndo={jest.fn()}
      />,
    );
  });
  return tree;
}

async function renderUpload() {
  let tree;
  await act(async () => {
    tree = create(<UploadScreen />);
  });
  return tree;
}

const find = (tree, id) => tree.root.findAll((node) => node.props.testID === id && typeof node.type !== 'string');
const textOf = (tree) => JSON.stringify(tree.toJSON());

const saved = { ...PRODUCT_CONFIG };
// v7.5.2: on a cold cache the first test timed out at the 5000 ms default (the first render of the upload
// screen loads its module graph lazily). Warm the upload screen and the photo card in beforeAll, which gets
// a generous per-file limit (this file only; no global change).
jest.setTimeout(20000);
beforeAll(async () => {
  await i18n.changeLanguage('he');
  const upload = await renderUpload();
  act(() => upload.unmount());
  const card = renderCard('owner', Date.parse(CREATED) + H);
  act(() => card.unmount());
}, 60000);
beforeEach(() => {
  resetBinSchemaForTests();
  Object.assign(PRODUCT_CONFIG, { recycleBinEnabled: false });
});
afterAll(() => Object.assign(PRODUCT_CONFIG, saved));

describe('F-1: the 12-hour bar copy follows the bin / stage job', () => {
  test('flags off: the upload screen has no upload-bar and no recycle-bin text', async () => {
    const tree = await renderUpload();
    expect(find(tree, 'upload-bar')).toHaveLength(0);
    expect(textOf(tree)).not.toContain('סל המיחזור');
    expect(binBarCopyVisible()).toBe(false);
  });

  test('flags on: the upload screen shows upload-bar', async () => {
    Object.assign(PRODUCT_CONFIG, { recycleBinEnabled: true });
    const tree = await renderUpload();
    expect(find(tree, 'upload-bar')).toHaveLength(1);
    expect(textOf(tree)).toContain('סל המיחזור');
  });

  test('flags off: the owner card has no owner-bar-12h, even early in the first 12 hours', () => {
    const tree = renderCard('owner', Date.parse(CREATED) + 2 * H);
    expect(find(tree, 'owner-bar-12h')).toHaveLength(0);
  });

  test('flags on: the owner card shows owner-bar-12h before 12 hours', () => {
    Object.assign(PRODUCT_CONFIG, { recycleBinEnabled: true });
    const tree = renderCard('owner', Date.parse(CREATED) + 2 * H);
    expect(find(tree, 'owner-bar-12h')).toHaveLength(1);
  });

  test('flags on: owner-bar-12h is gone from 12 hours on', () => {
    Object.assign(PRODUCT_CONFIG, { recycleBinEnabled: true });
    const created = Date.parse(CREATED);
    expect(find(renderCard('owner', created + 12 * H - 1000), 'owner-bar-12h')).toHaveLength(1);
    expect(find(renderCard('owner', created + 12 * H), 'owner-bar-12h')).toHaveLength(0);
    expect(find(renderCard('owner', created + 20 * H), 'owner-bar-12h')).toHaveLength(0);
  });

  test('other viewers never see owner-bar-12h', () => {
    Object.assign(PRODUCT_CONFIG, { recycleBinEnabled: true });
    expect(find(renderCard('voter', Date.parse(CREATED) + H), 'owner-bar-12h')).toHaveLength(0);
  });

  test('ownerBarLabel: only new photos, only flags on, only before 12 hours', () => {
    const created = Date.parse(CREATED);
    expect(ownerBarLabel('new', null, { createdAt: CREATED, nowMs: created + H })).toBeNull();
    Object.assign(PRODUCT_CONFIG, { recycleBinEnabled: true });
    expect(ownerBarLabel('new', null, { createdAt: CREATED, nowMs: created + H })).toContain('12');
    expect(ownerBarLabel('new', null, { createdAt: CREATED, nowMs: created + 13 * H })).toBeNull();
    expect(ownerBarLabel('silver', null, { createdAt: CREATED, nowMs: created + H })).toBeNull();
    expect(ownerBarLabel('new', null, { createdAt: null, nowMs: created + H })).toBeNull();
  });
});
