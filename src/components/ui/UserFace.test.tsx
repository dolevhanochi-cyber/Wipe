// @ts-nocheck
import { act, create } from 'react-test-renderer';

import { FacePicker } from '@/components/account/FacePicker';
import { UserFace } from '@/components/ui/UserFace';

describe('UserFace and FacePicker (decision 24)', () => {
  test('faces on: the roll face, never the upload or the letter', () => {
    let tree;
    act(() => {
      tree = create(<UserFace facesOn face={3} uri="https://x/a.jpg" letter="a" style={{}} testID="av" />);
    });
    expect(tree.root.findAll((node) => node.props.testID === 'av-face').length).toBeGreaterThan(0);
    expect(tree.root.findAll((node) => node.props.source && node.props.source.uri)).toHaveLength(0);
  });

  test('faces off: the old upload, or the letter', () => {
    let tree;
    act(() => {
      tree = create(<UserFace facesOn={false} uri="https://x/a.jpg" letter="a" style={{}} testID="av" />);
    });
    expect(tree.root.findAll((node) => node.props.source?.uri === 'https://x/a.jpg').length).toBeGreaterThan(0);
    act(() => {
      tree.update(<UserFace facesOn={false} uri={null} letter="q" style={{}} testID="av" />);
    });
    expect(JSON.stringify(tree.toJSON())).toContain('"q"');
  });

  test('the picker is one radio group of 8, the chosen one is checked', () => {
    const picked: number[] = [];
    let tree;
    act(() => {
      tree = create(<FacePicker value={2} onChange={(face) => picked.push(face)} />);
    });
    const options = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => tree.root.findByProps({ testID: `face-option-${n}` }));
    expect(options.map((node) => node.props.accessibilityRole)).toEqual(Array(8).fill('radio'));
    expect(options.map((node) => node.props.accessibilityState.checked)).toEqual([false, true, false, false, false, false, false, false]);
    act(() => options[7].props.onPress());
    expect(picked).toEqual([8]);
  });
});
