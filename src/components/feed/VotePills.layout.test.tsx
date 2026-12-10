// @ts-nocheck
import { StyleSheet } from 'react-native';
import { act, create } from 'react-test-renderer';

import { VotePills } from '@/components/feed/VotePills';
import { voteLayout, voteRowStyle, VOTE_PILLS } from '@/constants/vote-pills';

function render(locale: 'he' | 'en') {
  const onVote = jest.fn();
  let tree;
  act(() => {
    tree = create(
      <VotePills
        locale={locale}
        likes={153}
        myVote={null}
        downAllowed
        busy={false}
        reducedMotion
        label="Wipe"
        likeLabel="like"
        unlikeLabel="unlike"
        onVote={onVote}
      />,
    );
  });
  return { tree, onVote };
}

describe.each(['he', 'en'] as const)('vote pills layout in %s (decision 66, 18:16)', (locale) => {
  test.each([
    [375, 316, 152],
    [390, 331, 159.5],
  ])('at %i the row is %i and each pill %f x 52, like on the physical right', (width, row, pill) => {
    const layout = voteLayout(width);
    expect(layout.row).toBe(row);
    expect(layout.pill).toBe(pill);
    expect(Math.abs(layout.rowCenter - layout.photoCenter)).toBeLessThanOrEqual(0.5);
    expect(layout.likeCenter).toBeGreaterThan(layout.unlikeCenter);
    expect(pill).toBeGreaterThanOrEqual(VOTE_PILLS.touchMin);

    const { tree } = render(locale);
    const rowNode = tree.root.findByProps({ testID: 'vote-row' });
    const rowStyle = StyleSheet.flatten(rowNode.props.style);
    expect(rowStyle).toEqual(voteRowStyle);
    expect(rowStyle.direction).toBe('ltr');
    expect(rowStyle.flexDirection).toBe('row');
    // The row width the style produces inside the card at this screen width.
    const cardContent = width - VOTE_PILLS.cardMarginX * 2 - VOTE_PILLS.cardBorder * 2;
    expect(cardContent - rowStyle.marginLeft - rowStyle.marginRight).toBe(row);
    const ids = rowNode.findAll((n) => n.props.testID === 'roll-down' || n.props.testID === 'roll-up', { deep: true })
      .map((n) => n.props.testID)
      .filter((id, i, all) => all.indexOf(id) === i);
    expect(ids).toEqual(['roll-down', 'roll-up']);
  });

  test('the whole visible pill is the button: flex share of the row, 52 high, min 44x44', () => {
    const { tree, onVote } = render(locale);
    for (const id of ['roll-up', 'roll-down']) {
      const pill = tree.root.find((n) => n.props.testID === id && typeof n.props.onPress === 'function');
      const style = StyleSheet.flatten(
        typeof pill.props.style === 'function' ? pill.props.style({ pressed: false }) : pill.props.style,
      );
      expect(style.flex).toBe(1);
      expect(style.height).toBe(52);
      expect(style.minWidth).toBeGreaterThanOrEqual(44);
      expect(style.minHeight).toBeGreaterThanOrEqual(44);
      // Nothing inside the pill takes the touch for itself.
      const inner = tree.root.findByProps({ testID: id === 'roll-up' ? 'vote-inner-like' : 'vote-inner-down' });
      expect(inner.props.pointerEvents).toBe('none');
      act(() => pill.props.onPress());
    }
    expect(onVote.mock.calls).toEqual([['like'], ['down']]);
  });
});
