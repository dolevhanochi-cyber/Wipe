// @ts-nocheck
/* eslint-disable import/first */
import { View as MockView } from 'react-native';

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) };
const mockState = { username: 'Noa_Sea', me: { id: 'me', username: 'ada' } };
jest.mock('expo-router', () => ({
  get router() {
    return mockRouter;
  },
  Redirect: ({ href }) => {
    const { Text } = jest.requireActual('react-native');
    return <Text testID="redirect">{String(href)}</Text>;
  },
  useLocalSearchParams: () => ({ username: mockState.username }),
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: MockView,
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock('@/components/i18n/LocaleProvider', () => ({
  useLocale: () => ({ ready: true, locale: 'he', choice: 'auto', setChoice: async () => undefined }),
}));
jest.mock('@/auth/AuthProvider', () => ({
  useAuth: () => ({ session: { user: { id: mockState.me.id } }, profile: { username: mockState.me.username } }),
}));
const mockDb = { calls: [], profile: { data: null, error: null }, gallery: { data: [], error: null }, blocks: [] };
jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    from: (table) => {
      const call = { table, select: null, filters: [] };
      mockDb.calls.push(call);
      const chain = {
        select: (columns) => {
          call.select = columns;
          return chain;
        },
        ilike: (column, value) => {
          call.filters.push(['ilike', column, value]);
          return chain;
        },
        eq: (column, value) => {
          call.filters.push(['eq', column, value]);
          return chain;
        },
        is: (column, value) => {
          call.filters.push(['is', column, value]);
          return chain;
        },
        order: async (column, options) => {
          call.filters.push(['order', column, options.ascending]);
          return mockDb.gallery;
        },
        maybeSingle: async () => mockDb.profile,
      };
      return chain;
    },
    storage: { from: () => ({ getPublicUrl: (path) => ({ data: { publicUrl: `https://x.test/${path}` } }) }) },
  }),
}));
jest.mock('@/lib/blocks', () => ({
  ...jest.requireActual('@/lib/blocks'),
  loadBlockList: async () => mockDb.blocks,
}));

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, create } from 'react-test-renderer';

import OtherProfileScreen from '@/app/(app)/(tabs)/u/[username]';
import { galleryTileSize } from '@/components/profile/parts';
import { LIT_AS_PROFILE } from '@/components/shell/WipeTabBar';
import he from '@/i18n/he.json';
import en from '@/i18n/en.json';
import { t } from '@/i18n';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { exactIlike, inPublicGallery, PUBLIC_GALLERY_COLUMNS, sameUsername } from '@/lib/public-profile';
import { profileHref } from '@/lib/profile-link';

const root = join(__dirname, '../..');
const read = (file) => readFileSync(join(root, file), 'utf8');
const byId = (tree, id) => tree.root.findAll((node) => node.props.testID === id);
const has = (tree, id) => byId(tree, id).length > 0;
const pressable = (tree, id) => tree.root.findAll((node) => node.props.testID === id && node.props.onPress)[0];
const text = (tree) => JSON.stringify(tree.toJSON());
const flush = () => act(async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); });
const future = new Date(Date.now() + 3600000).toISOString();
const past = new Date(Date.now() - 3600000).toISOString();
const PHOTOS = [
  { id: 'n1', owner_id: 'noa', storage_path: 'noa/n1.jpg', stage: 'new', likes_count: 3, expires_at: future, created_at: '2026-12-12T09:00:00Z' },
  { id: 'old', owner_id: 'noa', storage_path: 'noa/old.jpg', stage: 'new', likes_count: 1, expires_at: past, created_at: '2026-12-11T09:00:00Z' },
  { id: 's1', owner_id: 'noa', storage_path: 'noa/s1.jpg', stage: 'silver', likes_count: 40, expires_at: null, created_at: '2026-12-10T09:00:00Z' },
  { id: 'g1', owner_id: 'noa', storage_path: 'noa/g1.jpg', stage: 'gold', likes_count: 120, expires_at: null, created_at: '2026-12-09T09:00:00Z' },
];
const NOA = { id: 'noa', username: 'noa_sea', display_name: 'נועה', avatar_url: null, is_admin: true, bio: 'ים ואור' };

async function open() {
  let tree;
  await act(async () => {
    tree = create(<OtherProfileScreen />);
  });
  await flush();
  return tree;
}

beforeEach(() => {
  mockDb.calls = [];
  mockDb.profile = { data: NOA, error: null };
  mockDb.gallery = { data: PHOTOS, error: null };
  mockDb.blocks = [];
  mockState.username = 'Noa_Sea';
  mockState.me = { id: 'me', username: 'ada' };
  Object.values(mockRouter).forEach((fn) => fn.mockClear());
  mockRouter.canGoBack.mockImplementation(() => true);
  PRODUCT_CONFIG.blockingEnabled = false;
  PRODUCT_CONFIG.bioEnabled = false;
});

describe('v7.8a item 2: someone else\'s profile (screen 8, spec 11.7, handoff-other-profile-1211)', () => {
  test('1, 13: avatar in the gold ring, name, @handle, counters, achievements and the gallery', async () => {
    const tree = await open();
    expect(has(tree, 'other-avatar')).toBe(true);
    expect(text(tree)).toContain('נועה');
    expect(text(tree)).toContain('\u2066@noa_sea\u2069');
    expect(has(tree, 'other-achievements')).toBe(true);
    expect(byId(tree, 'gallery-cube').filter((n) => typeof n.type === 'string')).toHaveLength(3);
    expect(text(tree)).toContain(`\u20663\u2069`); // photos counter after the filter
    expect(galleryTileSize(355)).toBe(102);
    expect(galleryTileSize(370)).toBe(107);
  });

  test('case-insensitive lookup with the wildcards escaped; the bin and downs are never read', async () => {
    await open();
    const lookup = mockDb.calls.find((call) => call.table === 'profiles');
    expect(lookup.filters).toEqual([['ilike', 'username', 'Noa\\_Sea']]);
    expect(exactIlike('a_b%c\\d')).toBe('a\\_b\\%c\\\\d');
    const gallery = mockDb.calls.find((call) => call.table === 'photo_public');
    expect(gallery.filters).toEqual([['eq', 'owner_id', 'noa'], ['order', 'created_at', false]]);
    expect(PUBLIC_GALLERY_COLUMNS).not.toMatch(/downs|grace|danger/);
    const loader = read('src/lib/public-profile.ts');
    expect(loader).toContain(".is('deleted_at', null).is('bin_entered_at', null)");
  });

  test('3: silver and up plus the live new photos (11.7); an expired new photo is not live; stage badge and likes only', async () => {
    expect(inPublicGallery({ stage: 'new', expires_at: future }, Date.now())).toBe(true);
    expect(inPublicGallery({ stage: 'new', expires_at: past }, Date.now())).toBe(false);
    expect(inPublicGallery({ stage: 'gold', expires_at: past }, Date.now())).toBe(true);
    const tree = await open();
    expect(byId(tree, 'gallery-cube-stage').length).toBeGreaterThanOrEqual(3);
    expect(has(tree, 'stage-badge-new')).toBe(true);
    expect(has(tree, 'stage-badge-silver')).toBe(true);
    expect(text(tree)).not.toMatch(/downs|wipe_down/);
  });

  test('2: admin badge from is_admin; the crown only with weekly stars on', async () => {
    const tree = await open();
    expect(has(tree, 'other-admin-badge')).toBe(true);
    expect(PRODUCT_CONFIG.weeklyStarsEnabled).toBe(false);
    expect(has(tree, 'other-star-weeks')).toBe(false);
  });

  test('4, 5: no "בדרך", saved, bell, edit or admin screen; follow is off, so no button and no follower counts', async () => {
    const tree = await open();
    for (const id of ['profile-tab-ontheway', 'profile-tab-favorites', 'open-settings', 'admin-entry', 'other-follow']) {
      expect(has(tree, id)).toBe(false);
    }
    expect(text(tree)).not.toContain(t('common.followers'));
    expect(text(tree)).not.toContain(t('other.follow'));
  });

  test('6: "···" only with blocking on, items in the 11.31 order', async () => {
    let tree = await open();
    expect(has(tree, 'other-menu')).toBe(false);
    PRODUCT_CONFIG.blockingEnabled = true;
    tree = await open();
    act(() => pressable(tree, 'other-menu').props.onPress());
    const ids = tree.root.findAll((n) => ['other-report', 'other-block', 'other-copy'].includes(n.props.testID) && n.props.onPress).map((n) => n.props.testID);
    expect(ids).toEqual(['other-report', 'other-block', 'other-copy']);
  });

  test('7: a person I blocked shows "חסמת את" with unblock (from the block list, case-insensitive)', async () => {
    PRODUCT_CONFIG.blockingEnabled = true;
    mockDb.profile = { data: null, error: null };
    mockDb.blocks = [{ blocked_id: 'noa', username: 'noa_sea', display_name: 'נועה' }];
    const tree = await open();
    expect(has(tree, 'profile-blocked')).toBe(true);
    expect(text(tree)).toContain(t('other.unblock'));
    expect(has(tree, 'other-back')).toBe(true);
  });

  test('8, 9: unavailable says nothing about why, and back is there; back uses history, a direct link goes to the feed', async () => {
    mockDb.profile = { data: null, error: null };
    const tree = await open();
    expect(has(tree, 'profile-unavailable')).toBe(true);
    expect(text(tree)).toContain(t('blocked.profile_unavailable_title'));
    expect(text(tree)).not.toMatch(/חסם|blocked you/);
    act(() => pressable(tree, 'other-back').props.onPress());
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    mockRouter.canGoBack.mockImplementation(() => false);
    act(() => pressable(tree, 'other-back').props.onPress());
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
  });

  test('9, 11: loading is a labelled skeleton with back; a profile error offers retry, which loads again', async () => {
    let tree;
    act(() => {
      tree = create(<OtherProfileScreen />);
    });
    const skeleton = byId(tree, 'other-skeleton').find((n) => n.props.accessibilityLabel);
    expect(skeleton.props.accessibilityLabel).toBe(t('common.loading'));
    expect(has(tree, 'other-skeleton-tiles')).toBe(true);
    expect(has(tree, 'other-back')).toBe(true);
    await flush();

    mockDb.profile = { data: null, error: { message: 'fetch failed' } };
    tree = await open();
    expect(text(tree)).toContain(t('err.generic_title'));
    expect(has(tree, 'other-back')).toBe(true);
    mockDb.profile = { data: NOA, error: null };
    await act(async () => pressable(tree, 'profile-retry').props.onPress());
    await flush();
    expect(has(tree, 'other-profile')).toBe(true);
  });

  test('11: empty gallery says "עדיין אין תמונות"; a gallery error retries', async () => {
    mockDb.gallery = { data: [], error: null };
    let tree = await open();
    expect(byId(tree, 'other-gallery-empty').some((n) => n.props.children === t('other.empty_gallery'))).toBe(true);
    expect(he.other.empty_gallery).toBe('עדיין אין תמונות');
    expect(typeof en.other.empty_gallery).toBe('string');
    mockDb.gallery = { data: null, error: { message: 'down' } };
    tree = await open();
    expect(text(tree)).toContain(t('err.gallery'));
    mockDb.gallery = { data: PHOTOS, error: null };
    await act(async () => pressable(tree, 'other-gallery-retry').props.onPress());
    await flush();
    expect(byId(tree, 'gallery-cube').filter((n) => typeof n.type === 'string')).toHaveLength(3);
  });

  test('10: my own name, in any case, opens /profile', async () => {
    mockState.username = 'ADA';
    const tree = await open();
    expect(byId(tree, 'redirect')[0].props.children).toBe('/profile');
    expect(sameUsername('Ada', 'aDA')).toBe(true);
    mockState.username = 'someone';
    mockDb.profile = { data: { id: 'me', username: 'someone' }, error: null };
    const byId2 = await open();
    expect(byId(byId2, 'redirect')[0].props.children).toBe('/profile');
  });

  test('bio (handoff-bio 1, 3): under the name with the flag on; nothing when empty', async () => {
    PRODUCT_CONFIG.bioEnabled = true;
    let tree = await open();
    expect(mockDb.calls.find((call) => call.table === 'profiles').select).toContain('bio');
    expect(byId(tree, 'profile-bio').some((n) => n.props.children === 'ים ואור')).toBe(true);
    mockDb.profile = { data: { ...NOA, bio: null }, error: null };
    tree = await open();
    expect(has(tree, 'profile-bio')).toBe(false);
    expect(has(tree, 'profile-bio-add')).toBe(false);
    PRODUCT_CONFIG.bioEnabled = false;
    mockDb.calls = [];
    await open();
    expect(mockDb.calls.find((c) => c.table === 'profiles').select).not.toContain('bio');
  });

  test('12: entry points: the feed card face/name and the stars hero, creators and photos; mine opens /profile', () => {
    expect(profileHref('noa sea', 'noa', 'me')).toBe('/u/noa%20sea');
    expect(profileHref('ada', 'me', 'me')).toBe('/profile');
    const card = read('src/components/feed/PhotoCard.tsx');
    expect(card).toContain('router.push(profileHref(photo.username, photo.owner_id, viewerId) as Href)');
    const stars = read('src/app/(app)/(tabs)/stars.tsx');
    expect(stars).toContain('router.push(profileHref(hero.username) as Href)');
    expect(stars).toContain('router.push(profileHref(person.username) as Href)');
    expect(stars).toContain('router.push(profileHref(item.username) as Href)');
  });

  test('the bottom bar shows with "פרופיל" lit: the route lives in (tabs)', () => {
    expect(read('src/app/(app)/(tabs)/_layout.tsx')).toContain('<Tabs.Screen name="u/[username]" />');
    expect(LIT_AS_PROFILE).toContain('u/[username]');
    expect(read('src/components/shell/WipeTabBar.tsx')).toContain("state.routes.find((route) => route.name === 'profile')?.key");
  });

  test('the shared pieces come from one place (handoff section 0)', () => {
    for (const file of ['src/app/(app)/(tabs)/profile.tsx', 'src/app/(app)/(tabs)/u/[username].tsx']) {
      expect(read(file)).toContain("from '@/components/profile/parts'");
      expect(read(file)).not.toMatch(/^function (Stat|Achieve|GalleryTile)\(/m);
    }
  });
});
