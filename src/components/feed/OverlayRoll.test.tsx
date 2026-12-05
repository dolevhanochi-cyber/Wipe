/* eslint-disable import/first */
jest.mock('expo-asset', () => ({
  Asset: { fromModule: () => ({ uri: 'mem://overlay.webp' }) },
}));

jest.mock('expo-image', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require('react');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require('react-native');
  const prefetch = jest.fn(async () => true);
  const Image = (props: { testID?: string }) => React.createElement(View, props);
  Image.prefetch = prefetch;
  return { Image };
});

import { act, create } from 'react-test-renderer';

import { Image } from 'expo-image';

import { OverlayRoll } from './OverlayRoll';

describe('overlay face crossfade', () => {
  test('all six faces stay mounted so the first swap can fade', () => {
    const width = 300;
    let tree: ReturnType<typeof create>;
    act(() => {
      tree = create(<OverlayRoll dx={0} cardWidth={width} downAllowed reducedMotion={false} />);
    });
    const overlays = () =>
      tree!.root.findAll(
        (node) =>
          typeof node.props.testID === 'string' && node.props.testID.startsWith('overlay-'),
      );
    const styleFor = (id: string) => overlays().find((node) => node.props.testID === id)?.props.style;
    expect(new Set(overlays().map((node) => node.props.testID)).size).toBe(6);
    expect(styleFor('overlay-like-mild')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ opacity: 0, transitionDuration: '110ms' }),
      ]),
    );

    act(() => {
      tree!.update(
        <OverlayRoll dx={0.22 * width} cardWidth={width} downAllowed reducedMotion={false} />,
      );
    });
    const medium = styleFor('overlay-like-medium');
    const mild = styleFor('overlay-like-mild');
    expect(medium).toEqual(expect.arrayContaining([expect.objectContaining({ opacity: 1 })]));
    expect(mild).toEqual(expect.arrayContaining([expect.objectContaining({ opacity: 0 })]));
    expect(Image.prefetch).toHaveBeenCalled();
  });
});
