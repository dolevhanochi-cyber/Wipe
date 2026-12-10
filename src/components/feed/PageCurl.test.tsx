/* eslint-disable import/first */
jest.mock('expo-asset', () => ({
  Asset: { fromModule: () => ({ uri: 'mem://overlay.webp' }) },
}));

jest.mock('expo-image', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require('react');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require('react-native');
  const Image = (props: { testID?: string }) => React.createElement(View, props);
  Image.prefetch = jest.fn(async () => true);
  return { Image };
});

import { createRef } from 'react';
import { Platform, StyleSheet, Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import '@/i18n';
import { curlGeometry } from '@/lib/page-curl';
import { detectCurlMode, drawCurl, PageCurl, REDUCED_LABEL_TOP_INSET, resetCurlProbeForTests, type PageCurlHandle } from './PageCurl';
import type { CurlMode } from '@/lib/page-curl';

const W = 300;
const H = 480;

function mount(mode: CurlMode, dx: number, extra: Partial<Parameters<typeof PageCurl>[0]> = {}) {
  const ref = createRef<PageCurlHandle>();
  let tree: ReactTestRenderer;
  const element = (value: number) => (
    <PageCurl
      ref={ref}
      enabled
      mode={mode}
      dx={value}
      blockedShift={0}
      downAllowed
      photoRect={{ x: 8, y: 60, width: 284, height: 284 }}
      photoUri={null}
      next={{ source: { uri: 'https://x/next.jpg' }, name: 'next' }}
      arrival={null}
      outerStyle={{ marginHorizontal: 10 }}
      pageStyle={{ backgroundColor: '#18233A' }}
      onLayout={() => undefined}
      testID="feed-card"
      {...extra}
    >
      <Text>page</Text>
    </PageCurl>
  );
  act(() => {
    tree = create(element(dx));
  });
  act(() => {
    tree!.root
      .findAll((n) => n.props.testID === 'feed-card' && typeof n.type === 'string')[0]
      .props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: W, height: H } } });
  });
  return {
    ref,
    tree: tree!,
    update: (value: number) => act(() => tree!.update(element(value))),
    has: (id: string) =>
      tree!.root.findAll((n) => n.props.testID === id && typeof n.type === 'string').length > 0,
    visibleFace: () =>
      tree!.root
        .findAll(
          (n) =>
            typeof n.type === 'string' &&
            typeof n.props.testID === 'string' &&
            /^curl-(reduced-)?roll-/.test(n.props.testID) &&
            (StyleSheet.flatten(n.props.style)?.opacity ?? 0) > 0,
        )
        .map((n) => n.props.testID as string),
  };
}

describe('PageCurl renderer selection', () => {
  test('native without Skia uses the slide variant; reduced motion wins', () => {
    expect(detectCurlMode(false)).toBe('native');
    expect(detectCurlMode(true)).toBe('reduced');
  });
});

describe('PageCurl drag', () => {
  test('nothing under the page at rest', () => {
    const view = mount('native', 0);
    expect(view.has('curl-underlay')).toBe(false);
  });

  test('right drag shows the like roll under the page, staged by distance', () => {
    const view = mount('native', W * 0.25);
    expect(view.has('curl-underlay')).toBe(true);
    expect(view.has('curl-next')).toBe(true);
    expect(view.visibleFace()).toEqual(['curl-roll-like-medium']);
    view.update(W * 0.4);
    expect(view.visibleFace()).toEqual(['curl-roll-like-full']);
    view.update(-W * 0.15);
    expect(view.visibleFace()).toEqual(['curl-roll-down-mild']);
  });

  test('under 10% the roll is invisible (neutral)', () => {
    const view = mount('native', W * 0.05);
    expect(view.visibleFace()).toEqual([]);
  });

  test('down roll is never drawn when down is not allowed', () => {
    const view = mount('native', -W * 0.3, { downAllowed: false });
    expect(view.visibleFace()).toEqual([]);
  });
});

describe('PageCurl reduced motion', () => {
  test('static label at 10%, static full roll at 35%, gone at once on release', () => {
    const view = mount('reduced', W * 0.05);
    expect(view.has('curl-reduced')).toBe(false);
    view.update(W * 0.12);
    expect(view.has('curl-reduced-label-like')).toBe(true);
    expect(view.has('curl-underlay')).toBe(false);
    view.update(-W * 0.36);
    expect(view.visibleFace()).toEqual(['curl-reduced-roll-down-full']);
    view.update(0);
    expect(view.has('curl-reduced')).toBe(false);
  });

  test('commit: face, 200ms cross-fade, then hand-off', () => {
    jest.useFakeTimers();
    try {
      const view = mount('reduced', 0);
      const handOff = jest.fn(() => true);
      act(() => view.ref.current!.commit(W * 0.4, handOff));
      expect(view.visibleFace()).toEqual(['curl-reduced-roll-like-full']);
      act(() => {
        jest.advanceTimersByTime(100);
      });
      expect(handOff).not.toHaveBeenCalled();
      act(() => {
        jest.advanceTimersByTime(150);
      });
      expect(handOff).toHaveBeenCalledWith('like');
      expect(view.has('curl-reduced')).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('PageCurl commit and snap-back', () => {
  test('flip 380ms + pop 180ms, then the feed takes over', () => {
    jest.useFakeTimers();
    try {
      const view = mount('native', 0);
      const handOff = jest.fn(() => true);
      act(() => view.ref.current!.commit(-W * 0.4, handOff));
      expect(view.ref.current!.busy()).toBe(true);
      act(() => {
        jest.advanceTimersByTime(500);
      });
      expect(handOff).not.toHaveBeenCalled();
      act(() => {
        jest.advanceTimersByTime(120);
      });
      expect(handOff).toHaveBeenCalledWith('down');
      expect(view.ref.current!.busy()).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  test('without a next card the page settles back after 800ms', () => {
    jest.useFakeTimers();
    try {
      const view = mount('native', 0);
      act(() => view.ref.current!.commit(W * 0.5, () => false));
      act(() => {
        jest.advanceTimersByTime(700);
      });
      expect(view.ref.current!.busy()).toBe(true);
      act(() => {
        jest.advanceTimersByTime(200);
      });
      expect(view.ref.current!.busy()).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  test('snap-back runs 260ms; reduced motion has none', () => {
    jest.useFakeTimers();
    try {
      const view = mount('native', 0);
      act(() => view.ref.current!.snapBack(W * 0.2));
      expect(view.ref.current!.busy()).toBe(true);
      act(() => {
        jest.advanceTimersByTime(300);
      });
      expect(view.ref.current!.busy()).toBe(false);
      const reduced = mount('reduced', 0);
      act(() => reduced.ref.current!.snapBack(W * 0.2));
      expect(reduced.ref.current!.busy()).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('PageCurl arrival on the next card', () => {
  test('dim and roll fade out within 240ms', () => {
    jest.useFakeTimers();
    try {
      const view = mount('native', 0, { arrival: { side: 'like', key: 1 } });
      expect(view.has('curl-arrival')).toBe(true);
      act(() => {
        jest.advanceTimersByTime(300);
      });
      expect(view.has('curl-arrival')).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('drawCurl (canvas 2D)', () => {
  function fakeCtx() {
    const calls: string[] = [];
    const gradient = { addColorStop: jest.fn() };
    const ctx = new Proxy(
      {},
      {
        get: (_target, key: string) => {
          if (key === 'createLinearGradient') return () => gradient;
          if (key === 'calls') return calls;
          return (...args: unknown[]) => {
            calls.push(key);
            return args;
          };
        },
        set: (_target, key: string) => {
          calls.push(`set:${key}`);
          return true;
        },
      },
    );
    return ctx as unknown as CanvasRenderingContext2D & { calls: string[] };
  }

  test('curl draws shadow, bend strips and the flap with its blurred shadow', () => {
    const ctx = fakeCtx();
    const g = curlGeometry({ width: W, height: H, dir: 1, lift: W * 0.4 * 2.2 });
    drawCurl(ctx, g, { width: W, height: H, alpha: 1, flatFold: false, photo: null, photoRect: null });
    expect(ctx.calls).toContain('set:shadowBlur');
    expect(ctx.calls.filter((c) => c === 'fill').length).toBeGreaterThan(g.strips.length);
  });

  test('flat fold skips the blur and the bend', () => {
    const ctx = fakeCtx();
    const g = curlGeometry({ width: W, height: H, dir: -1, lift: W * 0.4 * 2.2, flat: true });
    expect(g.strips).toHaveLength(0);
    drawCurl(ctx, g, { width: W, height: H, alpha: 1, flatFold: true, photo: null, photoRect: null });
    expect(ctx.calls).not.toContain('set:shadowBlur');
    expect(ctx.calls).toContain('fill');
  });

  test('a flat page draws nothing', () => {
    const ctx = fakeCtx();
    drawCurl(ctx, curlGeometry({ width: W, height: H, dir: 1, lift: 0 }), {
      width: W,
      height: H,
      alpha: 1,
      flatFold: false,
      photo: null,
      photoRect: null,
    });
    expect(ctx.calls).toHaveLength(0);
  });
});

describe('PageCurl web probe (QA B-2)', () => {
  // Browsers give a canvas one context type: asking for WebGL on a canvas that already has a 2d context returns null.
  function browserLikeDocument() {
    const created: { kinds: Set<string> }[] = [];
    const doc = {
      createElement: (tag: string) => {
        const state = { kinds: new Set<string>() };
        created.push(state);
        return {
          tag,
          getContext(kind: string) {
            const want = /^webgl$|experimental-webgl/.test(kind) ? 'webgl' : kind;
            if (state.kinds.size > 0 && !state.kinds.has(want)) return null;
            state.kinds.add(want);
            return { kind };
          },
        };
      },
    };
    return { doc, created };
  }

  const realOS = Platform.OS;
  const realDocument = (globalThis as { document?: unknown }).document;

  beforeEach(() => {
    resetCurlProbeForTests();
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
  });
  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: realOS, configurable: true });
    Object.defineProperty(globalThis, 'document', { value: realDocument, configurable: true });
    resetCurlProbeForTests();
  });

  function useDocument(doc: unknown) {
    Object.defineProperty(globalThis, 'document', { value: doc, configurable: true });
  }

  test('a capable browser gets the curl, not the flat fold', () => {
    const { doc, created } = browserLikeDocument();
    useDocument(doc);
    expect(detectCurlMode(false)).toBe('curl');
    expect(created.length).toBe(2);
  });

  test('the probe result is cached: later calls create no new canvases', () => {
    const { doc, created } = browserLikeDocument();
    useDocument(doc);
    expect(detectCurlMode(false)).toBe('curl');
    expect(detectCurlMode(true)).toBe('reduced');
    expect(detectCurlMode(false)).toBe('curl');
    expect(created.length).toBe(2);
  });

  test('low-end heuristic is kept: no WebGL, under 4 cores or under 2GB is flat', () => {
    const noGl = {
      createElement: () => ({ getContext: (kind: string) => (kind === '2d' ? {} : null) }),
    };
    useDocument(noGl);
    expect(detectCurlMode(false)).toBe('flat');

    resetCurlProbeForTests();
    useDocument(browserLikeDocument().doc);
    const nav = navigator as unknown as { hardwareConcurrency?: number; deviceMemory?: number };
    const cores = Object.getOwnPropertyDescriptor(nav, 'hardwareConcurrency');
    Object.defineProperty(nav, 'hardwareConcurrency', { value: 2, configurable: true });
    expect(detectCurlMode(false)).toBe('flat');
    Object.defineProperty(nav, 'hardwareConcurrency', { value: 8, configurable: true });
    Object.defineProperty(nav, 'deviceMemory', { value: 1, configurable: true });
    expect(detectCurlMode(false)).toBe('flat');
    Object.defineProperty(nav, 'deviceMemory', { value: 4, configurable: true });
    expect(detectCurlMode(false)).toBe('curl');
    if (cores) Object.defineProperty(nav, 'hardwareConcurrency', cores);
  });
});

describe('PageCurl reduced motion observations (QA O-1, O-2)', () => {
  const photo = { x: 8, y: 60, width: 284, height: 284 };
  const styleOf = (tree: ReactTestRenderer, id: string) =>
    StyleSheet.flatten(
      tree.root.findAll((n) => n.props.testID === id && typeof n.type === 'string')[0].props.style,
    ) as Record<string, unknown>;

  test('O-1: the 10–35% label sits on the photo, centred, just below the photo top', () => {
    for (const [dx, side] of [
      [W * 0.2, 'like'],
      [-W * 0.2, 'down'],
    ] as const) {
      const view = mount('reduced', dx, { photoRect: photo });
      expect(view.has(`curl-reduced-label-${side}`)).toBe(true);
      const slot = styleOf(view.tree, `curl-reduced-label-slot-${side}`);
      expect(slot.top).toBe(photo.y + REDUCED_LABEL_TOP_INSET);
      expect(slot.top as number).toBeGreaterThanOrEqual(photo.y);
      expect(slot.left).toBe(photo.x);
      expect(slot.width).toBe(photo.width);
      expect(slot.alignItems).toBe('center');
      expect(slot.right).toBeUndefined();
    }
  });

  test('O-2: reduced motion, gold card dragged left: the page does not move', () => {
    const view = mount('reduced', -W * 0.3, { downAllowed: false, blockedShift: -24 });
    const page = styleOf(view.tree, 'feed-card');
    expect(page.transform).toBeUndefined();
  });

  test('O-2 guard: outside reduced motion the gold left-drag rubber band is unchanged', () => {
    for (const mode of ['curl', 'flat', 'native'] as const) {
      const view = mount(mode, -W * 0.3, { downAllowed: false, blockedShift: -24 });
      const page = styleOf(view.tree, 'feed-card');
      expect(page.transform).toEqual([{ translateX: -24 }]);
    }
  });
});
