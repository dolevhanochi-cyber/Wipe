import { Image, type ImageSource } from 'expo-image';
import {
  createElement,
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  Platform,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { RollFaces } from '@/components/feed/OverlayRoll';
import { drawCurl, paintCurl, rgba, type PhotoRect } from '@/components/feed/page-curl-draw';
import { feedSep } from '@/constants/feed-sep';
import { VOTE_PILLS } from '@/constants/vote-pills';
import { colors, font } from '@/constants/theme';
import {
  PAGE_CURL,
  arriveFrame,
  clipPathFor,
  commitFrame,
  curlGeometry,
  curlMode,
  curlSide,
  haloFor,
  liftFor,
  reducedState,
  revealCx,
  rollParams,
  rollStage,
  snapBackDx,
  type CurlDirection,
  type CurlMode,
  type CurlSide,
} from '@/lib/page-curl';
import { OVERLAY_FULL_WIDTH } from '@/lib/swipe';

export { drawCurl };

export type { PhotoRect } from '@/components/feed/page-curl-draw';

export type CurlNext = {
  source: ImageSource | number | null;
  name: string;
} | null;

export type PageCurlHandle = {
  /** Release past 35%. `handOff` runs when the flip and pop are done; return true if the next card took over. */
  commit: (fromDx: number, handOff: (side: CurlSide) => boolean) => void;
  /** Release before 35% (curl and flat modes only; reduced motion hides at once). */
  snapBack: (fromDx: number) => void;
  busy: () => boolean;
};

type Anim =
  | { kind: 'commit'; dir: CurlDirection; fromLift: number; start: number; handed: boolean | null }
  | { kind: 'snap'; fromDx: number; start: number }
  | { kind: 'reduced'; side: CurlSide; start: number; handed: boolean | null };

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

type ProbeResult = { canvas: boolean; webgl: boolean };

let probed: ProbeResult | null = null;

/**
 * Canvas and WebGL support, probed once per page load.
 * A canvas keeps the context type it was first given: getContext('webgl') on a canvas that already
 * has a 2d context always returns null. So each check uses its own fresh canvas (QA B-2, v7.4).
 */
function probeCanvasSupport(): ProbeResult {
  if (probed) return probed;
  let canvas = false;
  let webgl = false;
  try {
    if (typeof document !== 'undefined') {
      const canvas2d = document.createElement('canvas');
      canvas = typeof canvas2d.getContext === 'function' && Boolean(canvas2d.getContext('2d'));
      const glCanvas = document.createElement('canvas');
      const gl =
        typeof glCanvas.getContext === 'function'
          ? glCanvas.getContext('webgl') ?? glCanvas.getContext('experimental-webgl')
          : null;
      webgl = Boolean(gl);
    }
  } catch {
    canvas = false;
    webgl = false;
  }
  probed = { canvas, webgl };
  return probed;
}

/** Test hook: forget the cached probe. */
export function resetCurlProbeForTests() {
  probed = null;
}

/** Device check for the renderer. Reduced motion wins over the low-end fallback. */
export function detectCurlMode(reducedMotion: boolean): CurlMode {
  if (Platform.OS !== 'web') return curlMode({ reducedMotion, canvas: false, webgl: false, platform: 'native' });
  const { canvas, webgl } = probeCanvasSupport();
  const nav = (typeof navigator !== 'undefined' ? navigator : {}) as {
    hardwareConcurrency?: number;
    deviceMemory?: number;
  };
  return curlMode({
    reducedMotion,
    canvas,
    webgl,
    hardwareConcurrency: nav.hardwareConcurrency ?? null,
    deviceMemory: nav.deviceMemory ?? null,
    platform: 'web',
  });
}

let cachedMode: { reduced: boolean; mode: CurlMode } | null = null;
export function useCurlMode(reducedMotion: boolean): CurlMode {
  if (!cachedMode || cachedMode.reduced !== reducedMotion) {
    cachedMode = { reduced: reducedMotion, mode: detectCurlMode(reducedMotion) };
  }
  return cachedMode.mode;
}

/** Images kept for the curl (מגן L-20): the most recently used ones only. */
export const CURL_IMAGE_CACHE_LIMIT = 20;

/**
 * Least-recently-used lookup: a hit moves to the newest place, a miss is made and added, and the
 * oldest entries are dropped past the limit, so a long PWA session does not keep every image.
 */
export function rememberImage<T>(cache: Map<string, T>, key: string, make: () => T, limit = CURL_IMAGE_CACHE_LIMIT): T {
  const hit = cache.get(key);
  if (hit !== undefined) {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  const made = make();
  cache.set(key, made);
  while (cache.size > Math.max(limit, 1)) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
  return made;
}

const imageCache = new Map<string, HTMLImageElement>();
function webImage(uri: string | null): HTMLImageElement | null {
  if (!uri || Platform.OS !== 'web' || typeof window === 'undefined' || typeof window.Image !== 'function') return null;
  return rememberImage(imageCache, uri, () => {
    const img = new window.Image();
    img.decoding = 'async';
    img.src = uri;
    return img;
  });
}

type Props = {
  enabled: boolean;
  mode: CurlMode;
  /** Live drag in px (0 at rest). */
  dx: number;
  /** Gold and star photos dragged left: no fold, 8% move and the lock (drawn by the card). */
  blockedShift: number;
  downAllowed: boolean;
  photoRect: PhotoRect | null;
  photoUri: string | null;
  next: CurlNext;
  /** The next card's half of the hand-off: dim fades, roll shrinks and fades. */
  arrival: { side: CurlSide; key: number } | null;
  outerStyle: StyleProp<ViewStyle>;
  pageStyle: StyleProp<ViewStyle>;
  onLayout: (event: LayoutChangeEvent) => void;
  testID?: string;
  children: ReactNode;
};

export const PageCurl = forwardRef<PageCurlHandle, Props>(function PageCurl(props, ref) {
  const { t } = useTranslation();
  const { enabled, mode, dx, photoRect, next } = props;
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [anim, setAnim] = useState<Anim | null>(null);
  const [clock, setClock] = useState(0);
  const animRef = useRef<Anim | null>(null);
  const frameRef = useRef<number | null>(null);
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const handOffRef = useRef<((side: CurlSide) => boolean) | null>(null);

  const setAnimBoth = useCallback((value: Anim | null) => {
    animRef.current = value;
    setAnim(value);
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      commit(fromDx, handOff) {
        handOffRef.current = handOff;
        const dir: CurlDirection = fromDx >= 0 ? 1 : -1;
        if (mode === 'reduced') {
          setAnimBoth({ kind: 'reduced', side: dir === 1 ? 'like' : 'down', start: now(), handed: null });
        } else {
          setAnimBoth({ kind: 'commit', dir, fromLift: liftFor(fromDx), start: now(), handed: null });
        }
        setClock(now());
      },
      snapBack(fromDx) {
        if (mode === 'reduced' || fromDx === 0) return;
        setAnimBoth({ kind: 'snap', fromDx, start: now() });
        setClock(now());
      },
      busy: () => animRef.current !== null,
    }),
    [mode, setAnimBoth],
  );

  // One rAF loop per animation; it ends itself, hands off, or settles back.
  useEffect(() => {
    if (!anim) return undefined;
    const step = () => {
      frameRef.current = null;
      const current = animRef.current;
      if (!current) return;
      const elapsed = now() - current.start;
      if (current.kind === 'snap') {
        if (elapsed >= PAGE_CURL.snapBackMs) {
          setAnimBoth(null);
          return;
        }
      } else {
        const handAt = current.kind === 'commit' ? PAGE_CURL.commitMs + PAGE_CURL.popMs : PAGE_CURL.reducedXfadeMs;
        const endAt = handAt + (current.kind === 'commit' ? PAGE_CURL.arriveMs : PAGE_CURL.reducedFaceFadeMs);
        if (elapsed >= handAt && current.handed === null) {
          const side: CurlSide = current.kind === 'commit' ? (current.dir === 1 ? 'like' : 'down') : current.side;
          const handed = handOffRef.current ? handOffRef.current(side) : false;
          if (handed) {
            setAnimBoth(null);
            return;
          }
          animRef.current = { ...current, handed: false };
        }
        if (elapsed >= endAt) {
          setAnimBoth(null);
          return;
        }
      }
      setClock(now());
      frameRef.current = requestFrame(step);
    };
    frameRef.current = requestFrame(step);
    return () => {
      if (frameRef.current !== null) cancelFrame(frameRef.current);
      frameRef.current = null;
    };
  }, [anim, setAnimBoth]);

  // ---- What to show this frame ----
  const width = size.width;
  const height = size.height;
  const elapsed = anim ? Math.max(0, clock - anim.start) : 0;
  let shownDx = dx;
  let lift = liftFor(dx);
  let dir: CurlDirection | null = dx > 0 ? 1 : dx < 0 ? -1 : null;
  let pageOpacity = 1;
  let dim: number = PAGE_CURL.underlayDim;
  let rollScaleMul = 1;
  let rollOpacityMul = 1;
  let forceFull = false;
  if (anim?.kind === 'snap') {
    shownDx = snapBackDx(elapsed, anim.fromDx);
    lift = liftFor(shownDx);
    dir = shownDx > 0 ? 1 : shownDx < 0 ? -1 : null;
  } else if (anim?.kind === 'commit') {
    const frame = commitFrame(elapsed, anim.fromLift, width || 1);
    dir = anim.dir;
    lift = frame.lift;
    shownDx = (dir * lift) / PAGE_CURL.liftFactor;
    forceFull = true;
    if (frame.phase === 'flip' || frame.phase === 'pop') {
      pageOpacity = frame.pageOpacity;
      rollScaleMul = frame.rollScale;
    } else {
      // No next card took over: the voted page settles back in place.
      const back = arriveFrame(elapsed - PAGE_CURL.commitMs - PAGE_CURL.popMs);
      pageOpacity = 1 - back.dim / PAGE_CURL.underlayDim;
      rollScaleMul = back.rollScale;
      rollOpacityMul = back.rollOpacity;
      dim = PAGE_CURL.underlayDim;
      lift = pageOpacity > 0 ? 0 : lift;
    }
  }
  const fraction = width > 0 ? shownDx / width : 0;
  const side: CurlSide | null = forceFull ? (dir === 1 ? 'like' : 'down') : curlSide(shownDx);
  const roll = rollParams(forceFull ? 1 : fraction);
  const stage = forceFull ? 'full' : rollStage(fraction);
  const active = enabled && width > 0 && (lift > PAGE_CURL.flatEpsilonPx || anim !== null);
  const drawsCurl = mode === 'curl' || mode === 'flat';
  const geometry =
    active && drawsCurl && dir !== null && pageOpacity > 0
      ? curlGeometry({ width, height, dir, lift, flat: mode === 'flat' })
      : null;

  // ---- Canvas (web, curl and flat modes) ----
  const padX = feedSep.card.marginX + 2;
  const padTop = Math.round(width * 0.6);
  const padBottom = Math.round(width * 0.15);
  useLayoutEffect(() => {
    if (!canvas) return;
    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    paintCurl(canvas, {
      dpr,
      padX,
      padTop,
      padBottom,
      geometry,
      width,
      height,
      alpha: pageOpacity,
      flatFold: mode === 'flat',
      photo: mode === 'curl' ? webImage(props.photoUri) : null,
      photoRect,
    });
  });

  const photoCx = photoRect ? photoRect.x + photoRect.width / 2 : width / 2;
  const photoCy = photoRect ? photoRect.y + photoRect.height / 2 : height / 2;
  const rollSize = width * OVERLAY_FULL_WIDTH;
  const cx =
    dir === null ? photoCx : mode === 'native' ? photoCx : revealCx(dir, lift, width) - width / 2 + photoCx;
  const rollOpacity = roll.opacity * rollOpacityMul;
  const halo = side ? haloFor(side, rollOpacity) : null;
  const haloRadius = width * PAGE_CURL.haloRadiusFrac;

  // Page front: clipped to the flat part (web), or slid aside (native has no Skia yet).
  // Reduced motion: the card never moves, so the gold/star left-drag rubber band is not applied (QA O-2).
  let pageExtra: ViewStyle | null = null;
  if (props.blockedShift !== 0 && !anim && mode !== 'reduced') {
    pageExtra = { transform: [{ translateX: props.blockedShift }] };
  } else if (active && mode === 'native') {
    pageExtra = { transform: [{ translateX: shownDx }], opacity: pageOpacity };
  } else if (active && geometry && !geometry.flat) {
    pageExtra = { clipPath: clipPathFor(geometry.front), opacity: pageOpacity } as ViewStyle;
  } else if (active && drawsCurl && pageOpacity <= 0) {
    pageExtra = { opacity: 0 };
  } else if (active && pageOpacity < 1) {
    pageExtra = { opacity: pageOpacity };
  }

  // Reduced motion: static overlays on top of the page; the card never moves.
  const reducedView = mode === 'reduced' && enabled ? reducedOverlay() : null;
  function reducedOverlay() {
    const r = anim?.kind === 'reduced' ? null : reducedState(dx, width);
    const commitSide = anim?.kind === 'reduced' ? anim.side : null;
    const label = r?.label ?? null;
    const full = commitSide ?? (r?.fullRoll ? r.label : null);
    if (!label && !full) return null;
    const ghostOpacity = commitSide ? Math.min(1, elapsed / PAGE_CURL.reducedXfadeMs) : 0;
    const faceOpacity = commitSide
      ? 1 - Math.max(0, Math.min(1, (elapsed - PAGE_CURL.reducedXfadeMs) / PAGE_CURL.reducedFaceFadeMs))
      : 1;
    return (
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.clipRound]} testID="curl-reduced">
        {commitSide && ghostOpacity > 0 ? (
          <View style={[StyleSheet.absoluteFill, { opacity: ghostOpacity }]}>
            <Ghost next={next} photoRect={photoRect} />
          </View>
        ) : null}
        {full ? (
          <View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: rgba(PAGE_CURL.underlayDimColor, 0.45 * faceOpacity) }]}>
            <View style={{ position: 'absolute', left: photoCx - rollSize / 2, top: photoCy - rollSize / 2 }}>
              <RollFaces side={full} face="full" size={rollSize} scale={1} opacity={faceOpacity} fadeMs={0} testIDPrefix="curl-reduced-roll" />
            </View>
          </View>
        ) : null}
        {label && !full ? (
          // Board (board-reduced-motion.jpg): the label is centred near the top of the photo, not on the header (QA O-1).
          <View pointerEvents="none" style={[styles.reducedLabelSlot, reducedLabelSlot(photoRect)]} testID={`curl-reduced-label-slot-${label}`}>
            <View style={styles.reducedLabel} testID={`curl-reduced-label-${label}`}>
              <Text style={[styles.reducedLabelText, { color: label === 'like' ? feedSep.card.upColor : feedSep.card.downColor }]}>
                {label === 'like' ? t('common.wipe_up') : t('common.wipe_down')}
              </Text>
            </View>
          </View>
        ) : null}
      </View>
    );
  }

  const arrivalView = props.arrival ? (
    <Arrival
      key={props.arrival.key}
      side={props.arrival.side}
      reduced={mode === 'reduced'}
      width={width}
      rollSize={rollSize}
      cx={photoCx}
      cy={photoCy}
    />
  ) : null;

  return (
    <View style={[props.outerStyle, styles.outer]}>
      {active && mode !== 'reduced' ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.clipRound]} testID="curl-underlay">
          <Ghost next={next} photoRect={photoRect} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: PAGE_CURL.underlayDimColor, opacity: dim }]} />
          {Platform.OS === 'web' ? (
            <>
              <HaloLayer color={PAGE_CURL.haloGold} alpha={side === 'like' && halo ? halo.alpha : 0} cx={cx} cy={photoCy} radius={haloRadius} />
              <HaloLayer color={PAGE_CURL.haloRed} alpha={side === 'down' && halo ? halo.alpha : 0} cx={cx} cy={photoCy} radius={haloRadius} />
            </>
          ) : null}
          {props.downAllowed || side !== 'down' ? (
            <View style={{ position: 'absolute', left: cx - rollSize / 2, top: photoCy - rollSize / 2 }}>
              <RollFaces
                side={side}
                face={stage}
                size={rollSize}
                scale={roll.scale * rollScaleMul}
                opacity={rollOpacity}
                fadeMs={PAGE_CURL.faceDirectionXfadeMs}
              />
            </View>
          ) : null}
        </View>
      ) : null}
      <View
        testID={props.testID}
        onLayout={(event) => {
          const { width: w, height: h } = event.nativeEvent.layout;
          if (w !== size.width || h !== size.height) setSize({ width: w, height: h });
          props.onLayout(event);
        }}
        style={[props.pageStyle, pageExtra]}
      >
        {props.children}
      </View>
      {Platform.OS === 'web' && enabled && drawsCurl && width > 0
        ? createElement('canvas', {
            ref: setCanvas,
            'aria-hidden': true,
            'data-testid': 'curl-canvas',
            style: {
              position: 'absolute',
              left: -padX,
              top: -padTop,
              width: width + padX * 2,
              height: height + padTop + padBottom,
              pointerEvents: 'none',
              zIndex: 5,
            },
          })
        : null}
      {reducedView}
      {arrivalView}
    </View>
  );
});

function HaloLayer({ color, alpha, cx, cy, radius }: { color: string; alpha: number; cx: number; cy: number; radius: number }) {
  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        {
          opacity: alpha > 0 ? 1 : 0,
          backgroundImage: `radial-gradient(circle ${Math.round(radius)}px at ${Math.round(cx)}px ${Math.round(cy)}px, ${rgba(color, alpha)} 0%, ${rgba(color, 0)} 100%)`,
          transitionProperty: 'opacity',
          transitionDuration: `${PAGE_CURL.faceDirectionXfadeMs}ms`,
        } as ViewStyle,
      ]}
    />
  );
}

/** The next card, as it lies under the page. A light stand-in; the real card takes over at the hand-off. */
function Ghost({ next, photoRect }: { next: CurlNext; photoRect: PhotoRect | null }) {
  return (
    <View style={[StyleSheet.absoluteFill, styles.ghost]} testID="curl-next">
      {next ? (
        <>
          <Text style={styles.ghostName} numberOfLines={1}>
            {next.name}
          </Text>
          {next.source && photoRect ? (
            <Image
              alt=""
              accessibilityLabel=""
              pointerEvents="none"
              source={next.source}
              contentFit="cover"
              style={{
                position: 'absolute',
                left: photoRect.x,
                top: photoRect.y,
                width: photoRect.width,
                height: photoRect.height,
                borderRadius: VOTE_PILLS.imageRadius,
              }}
            />
          ) : null}
        </>
      ) : null}
    </View>
  );
}

/** Next card's arrival after a swipe: dim 86% -> 0, roll 1 -> 0.85 and out, 240ms. Reduced: face fades in 120ms. */
function Arrival({
  side,
  reduced,
  width,
  rollSize,
  cx,
  cy,
}: {
  side: CurlSide;
  reduced: boolean;
  width: number;
  rollSize: number;
  cx: number;
  cy: number;
}) {
  const [start] = useState(now);
  const [clock, setClock] = useState(start);
  const total = reduced ? PAGE_CURL.reducedFaceFadeMs : PAGE_CURL.arriveMs;
  const elapsed = clock - start;
  useEffect(() => {
    let id: number | null = null;
    const step = () => {
      const t = now();
      setClock(t);
      if (t - start < total) id = requestFrame(step);
    };
    id = requestFrame(step);
    return () => {
      if (id !== null) cancelFrame(id);
    };
  }, [start, total]);
  if (elapsed >= total || width <= 0) return null;
  const frame = reduced
    ? { dim: 0, rollScale: 1, rollOpacity: 1 - elapsed / total }
    : arriveFrame(elapsed);
  const halo = haloFor(side, frame.rollOpacity);
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.clipRound]} testID="curl-arrival">
      <View style={[StyleSheet.absoluteFill, { backgroundColor: PAGE_CURL.underlayDimColor, opacity: reduced ? 0.45 * frame.rollOpacity : frame.dim }]} />
      {Platform.OS === 'web' && !reduced ? (
        <HaloLayer color={halo.color} alpha={halo.alpha} cx={cx} cy={cy} radius={width * PAGE_CURL.haloRadiusFrac} />
      ) : null}
      <View style={{ position: 'absolute', left: cx - rollSize / 2, top: cy - rollSize / 2 }}>
        <RollFaces side={side} face="full" size={rollSize} scale={frame.rollScale} opacity={frame.rollOpacity} fadeMs={0} testIDPrefix="curl-arrival-roll" />
      </View>
    </View>
  );
}

function requestFrame(cb: () => void): number {
  if (typeof requestAnimationFrame === 'function') return requestAnimationFrame(cb);
  return setTimeout(cb, 16) as unknown as number;
}

function cancelFrame(id: number) {
  if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(id);
  else clearTimeout(id as unknown as ReturnType<typeof setTimeout>);
}

/**
 * Demo geometry (design-v6/page-curl/src/render.py): label top = photo top + 30 demo px, S = 1080/410,
 * so about 11 css px below the top of the photo, centred on the photo's horizontal centre.
 */
export const REDUCED_LABEL_TOP_INSET = 11;
export const REDUCED_LABEL_FALLBACK_TOP = 72;

export function reducedLabelSlot(photoRect: PhotoRect | null): ViewStyle {
  if (!photoRect) return { top: REDUCED_LABEL_FALLBACK_TOP, left: 0, right: 0 };
  return { top: photoRect.y + REDUCED_LABEL_TOP_INSET, left: photoRect.x, width: photoRect.width };
}

const styles = StyleSheet.create({
  outer: {
    position: 'relative',
  },
  clipRound: {
    borderRadius: feedSep.card.radius,
    overflow: 'hidden',
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghost: {
    backgroundColor: feedSep.card.surfaceTop,
    borderRadius: feedSep.card.radius,
  },
  ghostName: {
    position: 'absolute',
    top: 20,
    left: feedSep.card.headerPaddingX + feedSep.card.avatarSize + feedSep.card.headerGap,
    right: 48,
    fontFamily: font.bold,
    fontSize: feedSep.card.displayNameSize,
    color: colors.text,
  },
  /** Full-width row that centres the label over the photo (QA O-1). */
  reducedLabelSlot: {
    position: 'absolute',
    alignItems: 'center',
  },
  reducedLabel: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(11,20,36,0.85)',
  },
  reducedLabelText: {
    fontFamily: font.bold,
    fontSize: 20,
  },
});
