// @ts-nocheck
/* eslint-disable import/first */
jest.mock('@/components/i18n/LocaleProvider', () => ({
  useLocale: () => ({ ready: true, locale: 'he', choice: 'auto', setChoice: async () => undefined }),
}));

jest.mock('@/lib/reactions', () => {
  const actual = jest.requireActual('@/lib/reactions');
  return { ...actual, setReaction: jest.fn(async (_id, face) => ({ counts: face ? { [face]: 4 } : {}, myFace: face })) };
});

import { act, create } from 'react-test-renderer';

import { PhotoCard } from '@/components/feed/PhotoCard';
import { i18n } from '@/i18n';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { markSocialSchemaMissing, resetSocialSchemaForTests } from '@/lib/social-schema';

const reactions = jest.requireMock('@/lib/reactions');

function render(viewerId = 'voter', overrides = {}) {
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
          downs_count: 4,
          stage_reached_at: '2026-01-01T00:00:00Z',
          expires_at: '2026-01-02T00:00:00Z',
          grace_until: null,
          created_at: '2026-01-01T00:00:00Z',
          username: 'ada',
          avatar_url: null,
          my_vote: null,
          reaction_counts: { 4: 3, 2: 1 },
          my_reaction: 4,
          ...overrides,
        }}
        viewerId={viewerId}
        nowMs={Date.parse('2026-01-01T12:00:00Z')}
        busy={false}
        ownerView={viewerId === 'owner'}
        onVote={jest.fn()}
        onUndo={jest.fn()}
      />,
    );
  });
  return tree;
}

const find = (tree, id) => tree.root.findAll((node) => node.props.testID === id && typeof node.type !== 'string');
const press = (tree, id) => find(tree, id)[0].props.onPress();

describe('reactions on the feed card', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('he');
  });
  afterEach(() => Object.assign(PRODUCT_CONFIG, { reactionsEnabled: true }));

  test('flag off: no button, no counts', () => {
    Object.assign(PRODUCT_CONFIG, { reactionsEnabled: false });
    const tree = render();
    expect(find(tree, 'reaction-add')).toHaveLength(0);
    expect(find(tree, 'reaction-counts')).toHaveLength(0);
  });

  test('the strip has the 7 faces without the wow face, and my face is gold', () => {
    Object.assign(PRODUCT_CONFIG, { reactionsEnabled: true });
    const tree = render();
    act(() => press(tree, 'reaction-add'));
    expect(find(tree, 'reaction-strip')).toHaveLength(1);
    for (const face of [1, 2, 3, 4, 5, 6, 8]) expect(find(tree, `reaction-face-${face}`).length).toBeGreaterThan(0);
    expect(find(tree, 'reaction-face-7')).toHaveLength(0);
    expect(find(tree, 'reaction-face-4')[0].props.accessibilityState.selected).toBe(true);
  });

  test('tapping my face again removes it; another face switches', async () => {
    Object.assign(PRODUCT_CONFIG, { reactionsEnabled: true });
    const tree = render();
    act(() => press(tree, 'reaction-add'));
    await act(async () => press(tree, 'reaction-face-4'));
    expect(reactions.setReaction).toHaveBeenLastCalledWith('p1', null);
    act(() => press(tree, 'reaction-add'));
    await act(async () => press(tree, 'reaction-face-2'));
    expect(reactions.setReaction).toHaveBeenLastCalledWith('p1', 2);
  });

  test('the owner sees the counts but has no button', () => {
    Object.assign(PRODUCT_CONFIG, { reactionsEnabled: true });
    const tree = render('owner');
    expect(find(tree, 'reaction-add')).toHaveLength(0);
    expect(find(tree, 'reaction-counts')).toHaveLength(1);
  });

  test('a tap outside the strip closes it', () => {
    Object.assign(PRODUCT_CONFIG, { reactionsEnabled: true });
    const tree = render();
    act(() => press(tree, 'reaction-add'));
    act(() => press(tree, 'reaction-backdrop'));
    expect(find(tree, 'reaction-strip')).toHaveLength(0);
  });

  test('M-8: once the session knows the reactions schema is missing, button and counts are hidden', () => {
    resetSocialSchemaForTests();
    expect(find(render(), 'reaction-add').length).toBeGreaterThan(0);
    act(() => markSocialSchemaMissing());
    expect(find(render(), 'reaction-add')).toHaveLength(0);
    expect(find(render(), 'reaction-counts')).toHaveLength(0);
    resetSocialSchemaForTests();
  });
});
