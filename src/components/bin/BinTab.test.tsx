// @ts-nocheck
/* eslint-disable import/first */
jest.mock('@/lib/supabase', () => ({ getSupabase: () => ({ storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: 'https://x/y.jpg' } }) }) } }) }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/components/i18n/LocaleProvider', () => ({
  useLocale: () => ({ ready: true, locale: 'he', choice: 'auto', setChoice: async () => undefined }),
}));

import { act, create } from 'react-test-renderer';

import { BinTab } from '@/components/bin/BinTab';
import { HomeHeader } from '@/components/home/HomeHeader';
import { i18n } from '@/i18n';
import { binSwipeAction } from '@/lib/bin';
import { PRODUCT_CONFIG } from '@/lib/product-config';

const now = Date.parse('2026-12-10T20:00:00Z');
const photo = (id, extra = {}) => ({
  id,
  owner_id: 'o1',
  storage_path: 'o1/x.jpg',
  caption: null,
  stage: 'new',
  likes_count: 21,
  downs_count: null,
  stage_reached_at: '2026-12-10T00:00:00Z',
  expires_at: null,
  grace_until: null,
  created_at: '2026-12-10T00:00:00Z',
  username: 'dana.k',
  avatar_url: null,
  my_vote: null,
  bin_entered_at: '2026-12-10T06:00:00Z',
  bin_ends_at: '2026-12-12T06:00:00Z',
  ...extra,
});

const find = (tree, id) => tree.root.findAll((n) => n.props.testID === id && typeof n.type !== 'string');
const texts = (tree) =>
  tree.root.findAll((n) => typeof n.props.children === 'string' || typeof n.props.children === 'number').map((n) => String(n.props.children)).join('|');

function render(props) {
  let tree;
  act(() => {
    tree = create(
      <BinTab deck={[]} own={[]} nowMs={now} busyId={null} onRescue={jest.fn()} onSkip={jest.fn()} toast={null} {...props} />,
    );
  });
  return tree;
}

describe('bin tab', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('he');
  });
  afterEach(() => Object.assign(PRODUCT_CONFIG, { recycleBinEnabled: false }));

  test('an empty bin says so', () => {
    const tree = render({});
    expect(find(tree, 'bin-empty')).toHaveLength(1);
  });

  test('a bin card shows the badge, likes, timer, rescue and skip, and nothing private', () => {
    const onRescue = jest.fn();
    const onSkip = jest.fn();
    const tree = render({ deck: [photo('b1')], onRescue, onSkip });
    expect(find(tree, 'bin-badge').length).toBeGreaterThan(0);
    expect(find(tree, 'bin-timer')).toHaveLength(1);
    expect(texts(tree)).toContain('21');
    expect(find(tree, 'bin-missing')).toHaveLength(0);
    expect(find(tree, 'bin-frozen-downs')).toHaveLength(0);
    expect(find(tree, 'bin-progress-bar')).toHaveLength(0);
    act(() => find(tree, 'bin-rescue')[0].props.onPress());
    expect(onRescue).toHaveBeenCalledTimes(1);
    act(() => find(tree, 'bin-skip')[0].props.onPress());
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  test('a right swipe past 35% rescues, a left swipe skips, a short one does nothing', () => {
    expect(binSwipeAction(120, 300)).toBe('rescue');
    expect(binSwipeAction(-120, 300)).toBe('skip');
    expect(binSwipeAction(60, 300)).toBeNull();
    expect(binSwipeAction(-60, 300)).toBeNull();
    // the photo frame carries the pan handlers
    const tree = render({ deck: [photo('b1')] });
    expect(find(tree, 'bin-photo')[0].props.onResponderRelease).toBeDefined();
  });

  test('the owner card shows 6/8, missing 2, the frozen downs and the actions', () => {
    const own = [
      {
        photo: photo('m1', { owner_id: 'me', likes_count: 18 }),
        frozenDowns: 11,
        progress: { likesInBin: 6, goal: 8, missing: 2, ratio: 0.75 },
      },
    ];
    const tree = render({ own });
    expect(find(tree, 'bin-progress-count')[0].props.children).toBe('6/8');
    expect(find(tree, 'bin-frozen-downs')[0].props.children).toBe(11);
    expect(find(tree, 'bin-total-likes')[0].props.children).toBe(18);
    expect(find(tree, 'bin-missing').length).toBeGreaterThan(0);
    expect(find(tree, 'bin-ask-help').length).toBeGreaterThan(0);
    // Web only: jest-expo runs as ios, so there is no save button here.
    expect(find(tree, 'bin-save-phone')).toHaveLength(0);
    expect(find(tree, 'bin-empty')).toHaveLength(0);
  });

  test('the fourth home tab appears only with the flag, with a count', () => {
    const header = (binCount) => {
      let tree;
      act(() => {
        tree = create(
          <HomeHeader photos={[]} viewerId="me" tab="public" onTab={() => undefined} nowMs={now} onRetry={() => undefined} binCount={binCount} />,
        );
      });
      return tree;
    };
    expect(find(header(3), 'home-tab-bin')).toHaveLength(0);
    Object.assign(PRODUCT_CONFIG, { recycleBinEnabled: true });
    const on = header(3);
    expect(find(on, 'home-tab-bin').length).toBeGreaterThan(0);
    expect(find(on, 'bin-count').length).toBeGreaterThan(0);
    expect(find(header(0), 'bin-count')).toHaveLength(0);
  });
});
