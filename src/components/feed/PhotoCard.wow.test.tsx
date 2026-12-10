// @ts-nocheck
/* eslint-disable import/first */
jest.mock('@/components/i18n/LocaleProvider', () => ({
  useLocale: () => ({ ready: true, locale: 'he', choice: 'auto', setChoice: async () => undefined }),
}));

jest.mock('@/lib/wow', () => {
  const actual = jest.requireActual('@/lib/wow');
  return {
    ...actual,
    loadWowStatus: jest.fn(async () => ({ unlocked: true, leftToday: 2, dailyLimit: 3 })),
    giveWow: jest.fn(async () => ({ wowCount: 3, leftToday: 1 })),
  };
});

import { act, create } from 'react-test-renderer';

import { PhotoCard } from '@/components/feed/PhotoCard';
import { i18n } from '@/i18n';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { markSocialSchemaMissing, resetSocialSchemaForTests } from '@/lib/social-schema';

const wow = jest.requireMock('@/lib/wow');

function photo(overrides = {}) {
  return {
    id: 'p1',
    owner_id: 'owner',
    storage_path: 'owner/p1.jpg',
    caption: null,
    stage: 'new',
    likes_count: 7,
    downs_count: 4,
    stage_reached_at: '2026-01-01T00:00:00Z',
    expires_at: '2026-01-02T00:00:00Z',
    grace_until: null,
    created_at: '2026-01-01T00:00:00Z',
    username: 'ada',
    avatar_url: null,
    my_vote: null,
    wow_count: 2,
    ...overrides,
  };
}

function render(viewerId = 'voter', ownerView = false, overrides = {}) {
  let tree;
  act(() => {
    tree = create(
      <PhotoCard
        floating
        photo={photo(overrides)}
        viewerId={viewerId}
        nowMs={Date.parse('2026-01-01T12:00:00Z')}
        busy={false}
        ownerView={ownerView}
        onVote={jest.fn()}
        onUndo={jest.fn()}
      />,
    );
  });
  return tree;
}

const has = (tree, id) => tree.root.findAll((node) => node.props.testID === id).length > 0;
const frame = (tree) => tree.root.find((node) => node.props.testID === 'photo-frame');

async function longPress(tree) {
  jest.useFakeTimers();
  act(() => frame(tree).props.onPointerDown({ nativeEvent: { pageX: 50, pageY: 50 } }));
  await act(async () => {
    jest.advanceTimersByTime(460);
  });
  jest.useRealTimers();
  await act(async () => undefined);
}

describe('wow on the feed card', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('he');
  });
  afterEach(() => {
    Object.assign(PRODUCT_CONFIG, { wowEnabled: true });
  });

  test('with the flag off there is no chip, no menu item and no long-press', async () => {
    Object.assign(PRODUCT_CONFIG, { wowEnabled: false });
    const tree = render();
    expect(has(tree, 'wow-chip')).toBe(false);
    expect(frame(tree).props.onPointerMove).toBeUndefined();
  });

  test('a long-press opens the dialog and sending raises the count', async () => {
    Object.assign(PRODUCT_CONFIG, { wowEnabled: true });
    const tree = render();
    expect(has(tree, 'wow-chip')).toBe(true);
    await longPress(tree);
    expect(has(tree, 'wow-dialog-ready')).toBe(true);
    await act(async () => {
      tree.root.find((node) => node.props.testID === 'wow-send').props.onPress();
    });
    expect(wow.giveWow).toHaveBeenCalledWith('p1');
    expect(has(tree, 'wow-dialog')).toBe(false);
    expect(has(tree, 'wow-sent')).toBe(true);
    const chip = tree.root.find((node) => node.props.testID === 'wow-chip');
    expect(chip.props.accessibilityLabel).toContain('3');
  });

  test('a locked user sees the gray dialog, and a tap outside closes it', async () => {
    Object.assign(PRODUCT_CONFIG, { wowEnabled: true });
    wow.loadWowStatus.mockResolvedValueOnce({ unlocked: false, leftToday: 3, dailyLimit: 3 });
    const tree = render();
    await longPress(tree);
    expect(has(tree, 'wow-dialog-locked')).toBe(true);
    act(() => tree.root.find((node) => node.props.testID === 'wow-dialog-backdrop').props.onPress());
    expect(has(tree, 'wow-dialog')).toBe(false);
  });

  test('a long-press on your own photo explains you cannot wow it', async () => {
    Object.assign(PRODUCT_CONFIG, { wowEnabled: true });
    const tree = render('owner', true);
    await longPress(tree);
    expect(has(tree, 'wow-dialog-own')).toBe(true);
  });

  test('the owner sees progress from effective likes; others never see progress', () => {
    Object.assign(PRODUCT_CONFIG, { wowEnabled: true });
    const owner = render('owner', true, { likes_count: 7, wow_count: 2 });
    expect(has(owner, 'wow-owner-note')).toBe(true);
    const other = render('voter', false, { likes_count: 7, wow_count: 2 });
    expect(has(other, 'wow-owner-note')).toBe(false);
  });

  test('the limit dialog shows when no wows are left', async () => {
    Object.assign(PRODUCT_CONFIG, { wowEnabled: true });
    wow.loadWowStatus.mockResolvedValueOnce({ unlocked: true, leftToday: 0, dailyLimit: 3 });
    const tree = render();
    await longPress(tree);
    expect(has(tree, 'wow-dialog-limit')).toBe(true);
  });

  test('M-8: once the session knows the wow schema is missing, the chip is hidden', () => {
    resetSocialSchemaForTests();
    expect(has(render(), 'wow-chip')).toBe(true);
    act(() => markSocialSchemaMissing());
    expect(has(render(), 'wow-chip')).toBe(false);
    resetSocialSchemaForTests();
  });
});
