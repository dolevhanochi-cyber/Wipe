import { colors } from '@/constants/colors';

/**
 * Page curl swipe (decision 54, spec 11.29, design-v6/page-curl).
 * Pure math only: the renderer in components/feed/PageCurl.tsx draws what these return.
 * Ported from design-v6/page-curl/src/engine.py. Values mirror tokens.json motion.page_curl.
 */

export const PAGE_CURL = {
  reactStart: 0.1,
  faceMedium: 0.2,
  commit: 0.35,
  liftFactor: 2.2,
  endLiftFactor: 2.6,
  radiusMinFrac: 0.055,
  radiusMaxFrac: 0.105,
  angleDeg: 8,
  underlayDim: 0.86,
  /** Theme B (decision 66): dim toward the sunken navy, back of the page in the card surface. */
  underlayDimColor: colors.sunken,
  backColor: colors.cardTop,
  backPhotoMix: 0.12,
  commitMs: 380,
  commitEasing: [0.22, 0.8, 0.3, 1] as const,
  commitFadeFrom: 0.7,
  popMs: 180,
  popScale: 1.08,
  arriveMs: 240,
  arriveEasing: [0, 0, 0.2, 1] as const,
  arriveRollScale: 0.85,
  snapBackMs: 260,
  snapBackEasing: [0.2, 0.9, 0.3, 1] as const,
  faceStageXfadeMs: 120,
  faceDirectionXfadeMs: 120,
  reducedXfadeMs: 200,
  reducedFaceFadeMs: 120,
  hapticStart: 0.1,
  hapticCommit: 0.35,
  haloGold: colors.gold,
  haloRed: colors.badgeBg,
  haloGoldStrength: 0.42,
  haloRedStrength: 0.26,
  haloRadiusFrac: 0.55,
  flatEpsilonPx: 0.5,
} as const;

export type CurlDirection = 1 | -1;
/** like = right drag (left edge lifts); down = left drag (right edge lifts). Physical, never mirrored. */
export type CurlSide = 'like' | 'down';
export type CurlMode = 'curl' | 'flat' | 'reduced' | 'native';

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/** Signed drag fraction of the card width. */
export function curlProgress(dx: number, width: number): number {
  if (!(width > 0) || !Number.isFinite(dx)) return 0;
  return dx / width;
}

/** Right drag lifts the left edge (like); left drag lifts the right edge (down). No locale input on purpose. */
export function curlDirection(dx: number): CurlDirection | null {
  if (!Number.isFinite(dx) || dx === 0) return null;
  return dx > 0 ? 1 : -1;
}

export function curlSide(dx: number): CurlSide | null {
  const dir = curlDirection(dx);
  return dir === null ? null : dir === 1 ? 'like' : 'down';
}

/** Below 10% nothing reacts (no face, no halo). */
export function curlReacts(dx: number, width: number): boolean {
  return Math.abs(curlProgress(dx, width)) >= PAGE_CURL.reactStart;
}

export function curlCommits(dx: number, width: number): boolean {
  return Math.abs(curlProgress(dx, width)) >= PAGE_CURL.commit;
}

/** The fold moves 2.2x the drag distance. */
export function liftFor(dx: number): number {
  return PAGE_CURL.liftFactor * Math.abs(Number.isFinite(dx) ? dx : 0);
}

export function endLift(width: number): number {
  return PAGE_CURL.endLiftFactor * Math.max(width, 0);
}

/** Fold radius: 5.5% of the width when flat, growing to 10.5% once the lift reaches one card width. */
export function foldRadius(lift: number, width: number): number {
  if (!(width > 0)) return 0;
  const grow = clamp01(lift / width);
  return width * (PAGE_CURL.radiusMinFrac + (PAGE_CURL.radiusMaxFrac - PAGE_CURL.radiusMinFrac) * grow);
}

export type Point = { x: number; y: number };

/** Unit vector across the fold line: 8° off horizontal, tipped so the bottom corner leads. */
export function foldNormal(dir: CurlDirection): Point {
  const a = (PAGE_CURL.angleDeg * Math.PI) / 180;
  return { x: Math.cos(a) * dir, y: -Math.sin(a) };
}

function project(p: Point, d: Point): number {
  return p.x * d.x + p.y * d.y;
}

/** Keeps the part of a convex polygon where value(p) >= 0 (Sutherland-Hodgman, one plane). */
export function clipPolygon(poly: Point[], value: (p: Point) => number): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const va = value(a);
    const vb = value(b);
    if (va >= 0) out.push(a);
    if ((va >= 0) !== (vb >= 0)) {
      const t = va / (va - vb);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  return out;
}

export type CurlStrip = {
  /** Destination polygon in card coordinates. */
  poly: Point[];
  /** 'front' is the page face rolling into the bend; 'back' is the page back. */
  face: 'front' | 'back';
  /** Light factor, engine.py: front 0.62 + 0.38 cos(theta); back 0.70 + 0.45 sin(theta - pi/2)^0.8. */
  light: number;
  /** Additive specular on the back of the bend (engine: 0.30 exp(-((theta - 2.25) / 0.22)^2)). */
  spec: number;
};

export type CurlGeometry = {
  flat: boolean;
  dir: CurlDirection;
  lift: number;
  radius: number;
  normal: Point;
  /** Fold line offset: u(p) = p·normal - s. Points with u < 0 have left the flat page. */
  s: number;
  /** Visible flat front of the page (u >= 0). The DOM card is clipped to this. */
  front: Point[];
  /** Bend strips drawn on top of the underlay, in drawing order. */
  strips: CurlStrip[];
  /** The flap folded back over the page (reflected, u >= 0 side). Empty when the lift is shorter than the bend. */
  flap: Point[];
  /** 2D affine [a, b, c, d, e, f] mapping card coordinates to flap coordinates (for the photo-through). */
  flapTransform: [number, number, number, number, number, number];
};

function rect(width: number, height: number): Point[] {
  return [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ];
}

/**
 * Where an arc length `a` of lifted page lands, measured on u.
 * Rounded fold: the page wraps half a cylinder of radius R, then lies flat folded back (engine.py).
 * Flat fold (low-end fallback, R = 0): a plain reflection about the fold line.
 */
export function bendU(a: number, radius: number): number {
  if (radius <= 0) return a;
  const half = Math.PI * radius;
  if (a <= half) return -radius * Math.sin(a / radius);
  return a - half;
}

export function curlGeometry(input: {
  width: number;
  height: number;
  dir: CurlDirection;
  lift: number;
  flat?: boolean;
  strips?: number;
}): CurlGeometry {
  const { width, height, dir } = input;
  const lift = Math.max(0, input.lift);
  const normal = foldNormal(dir);
  const page = rect(width, height);
  const m0 = Math.min(...page.map((p) => project(p, normal)));
  const s = m0 + lift;
  const u = (p: Point) => project(p, normal) - s;
  const identity: CurlGeometry['flapTransform'] = [1, 0, 0, 1, 0, 0];
  if (!(width > 0) || !(height > 0) || lift <= PAGE_CURL.flatEpsilonPx) {
    return { flat: true, dir, lift, radius: 0, normal, s, front: page, strips: [], flap: [], flapTransform: identity };
  }
  const radius = input.flat ? 0 : foldRadius(lift, width);
  const half = Math.PI * radius;
  const front = clipPolygon(page, u);
  const lifted = clipPolygon(page, (p) => -u(p));
  // Move a source point (arc length a = -u) along the normal to where the bend puts it.
  const place = (p: Point): Point => {
    const a = -u(p);
    const k = bendU(a, radius) - u(p);
    return { x: p.x + normal.x * k, y: p.y + normal.y * k };
  };
  const strips: CurlStrip[] = [];
  if (radius > 0) {
    const count = Math.max(4, input.strips ?? 14);
    const reach = Math.min(lift, half);
    for (let i = 0; i < count; i += 1) {
      const a0 = (reach * i) / count;
      const a1 = (reach * (i + 1)) / count;
      if (a1 <= a0) continue;
      const band = clipPolygon(
        clipPolygon(lifted, (p) => -u(p) - a0),
        (p) => a1 + u(p),
      );
      if (band.length < 3) continue;
      const mid = (a0 + a1) / 2;
      const theta = mid / radius;
      const isFront = theta <= Math.PI / 2;
      strips.push({
        poly: band.map(place),
        face: isFront ? 'front' : 'back',
        light: isFront ? 0.62 + 0.38 * Math.cos(theta) : 0.7 + 0.45 * Math.pow(Math.max(0, Math.sin(theta - Math.PI / 2)), 0.8),
        spec: isFront ? 0 : 0.3 * Math.exp(-(((theta - 2.25) / 0.22) ** 2)),
      });
    }
    // Back strips are nearer the eye than front strips: draw front first.
    strips.sort((a, b) => (a.face === b.face ? 0 : a.face === 'front' ? -1 : 1));
  }
  const flapSource = clipPolygon(lifted, (p) => -u(p) - half);
  // Reflection about the line u = -half/2: p' = p - 2 (u(p) + half/2) n.
  const flap = flapSource.length >= 3 ? flapSource.map(place) : [];
  // Reflection about the line u = -half/2, i.e. p·n = k: p' = (I - 2nn^T) p + 2k n.
  // Canvas setTransform order (a, b, c, d, e, f): x' = a x + c y + e, y' = b x + d y + f.
  const nx = normal.x;
  const ny = normal.y;
  const k = s - half / 2;
  const flapTransform: CurlGeometry['flapTransform'] = [
    1 - 2 * nx * nx,
    -2 * nx * ny,
    -2 * nx * ny,
    1 - 2 * ny * ny,
    2 * k * nx,
    2 * k * ny,
  ];
  return { flat: false, dir, lift, radius, normal, s, front, strips, flap, flapTransform };
}

/** CSS clip-path for the visible flat page. */
export function clipPathFor(poly: Point[]): string {
  if (poly.length < 3) return 'polygon(0px 0px, 0px 0px, 0px 0px)';
  return `polygon(${poly.map((p) => `${round2(p.x)}px ${round2(p.y)}px`).join(', ')})`;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Roll under the page (decision 20 formulas): starts at 10% (0.4, transparent), opaque at 20%, 1.0 at 35%. */
export function rollParams(fraction: number): { t: number; scale: number; opacity: number } {
  const t = clamp01((Math.abs(fraction) - PAGE_CURL.reactStart) / (PAGE_CURL.commit - PAGE_CURL.reactStart));
  const reacting = Math.abs(fraction) >= PAGE_CURL.reactStart;
  return { t, scale: 0.4 + 0.6 * t, opacity: reacting ? clamp01(t / 0.4) : 0 };
}

export type RollStage = 'mild' | 'medium' | 'full';

export function rollStage(fraction: number): RollStage | null {
  const f = Math.abs(fraction);
  if (f < PAGE_CURL.reactStart) return null;
  if (f < PAGE_CURL.faceMedium) return 'mild';
  if (f < PAGE_CURL.commit) return 'medium';
  return 'full';
}

/** Roll centre x under the page: rides the opening, settles on the photo centre once the opening is wide enough. */
export function revealCx(dir: CurlDirection, lift: number, width: number): number {
  const openW = Math.max(lift * 0.85 - 0.06 * width, 0);
  const centre = width / 2;
  return dir === 1 ? Math.min(openW / 2, centre) : Math.max(width - openW / 2, centre);
}

export function haloFor(side: CurlSide, opacity: number): { color: string; alpha: number } {
  return side === 'like'
    ? { color: PAGE_CURL.haloGold, alpha: PAGE_CURL.haloGoldStrength * clamp01(opacity) }
    : { color: PAGE_CURL.haloRed, alpha: PAGE_CURL.haloRedStrength * clamp01(opacity) };
}

/** CSS-style cubic-bezier easing (x1, y1, x2, y2), solved for x by Newton then bisection. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
  const bx = (t: number) => 3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t;
  const by = (t: number) => 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t;
  const dbx = (t: number) => 3 * (1 - t) * (1 - t) * x1 + 6 * (1 - t) * t * (x2 - x1) + 3 * t * t * (1 - x2);
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 6; i += 1) {
      const slope = dbx(t);
      if (Math.abs(slope) < 1e-6) break;
      t -= (bx(t) - x) / slope;
    }
    if (!(t >= 0 && t <= 1) || Math.abs(bx(t) - x) > 1e-5) {
      let lo = 0;
      let hi = 1;
      t = x;
      for (let i = 0; i < 40; i += 1) {
        t = (lo + hi) / 2;
        if (bx(t) < x) lo = t;
        else hi = t;
      }
    }
    return by(t);
  };
}

export const easeCommit = cubicBezier(...PAGE_CURL.commitEasing);
export const easeArrive = cubicBezier(...PAGE_CURL.arriveEasing);
export const easeSnap = cubicBezier(...PAGE_CURL.snapBackEasing);

function smooth(value: number): number {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
}

export type CommitFrame = {
  phase: 'flip' | 'pop' | 'arrive' | 'done';
  /** Fold lift in px. */
  lift: number;
  /** Page opacity (fades over the last 30% of the flip). */
  pageOpacity: number;
  /** Roll scale multiplier on top of its full size. */
  rollScale: number;
  rollOpacity: number;
  /** Underlay dim toward PAGE_CURL.underlayDimColor. */
  dim: number;
};

export const COMMIT_TOTAL_MS = PAGE_CURL.commitMs + PAGE_CURL.popMs + PAGE_CURL.arriveMs;

/** Commit timeline after release past 35%: flip 380ms, roll pop 180ms, next card arrives 240ms. */
export function commitFrame(elapsedMs: number, fromLift: number, width: number): CommitFrame {
  const flipP = clamp01(elapsedMs / PAGE_CURL.commitMs);
  if (elapsedMs < PAGE_CURL.commitMs) {
    const e = easeCommit(flipP);
    const lift = fromLift + (endLift(width) - fromLift) * e;
    const fade = 1 - smooth((flipP - PAGE_CURL.commitFadeFrom) / (1 - PAGE_CURL.commitFadeFrom));
    return { phase: 'flip', lift, pageOpacity: fade, rollScale: 1, rollOpacity: 1, dim: PAGE_CURL.underlayDim };
  }
  const popAt = elapsedMs - PAGE_CURL.commitMs;
  if (popAt < PAGE_CURL.popMs) {
    const p = clamp01(popAt / PAGE_CURL.popMs);
    return {
      phase: 'pop',
      lift: endLift(width),
      pageOpacity: 0,
      rollScale: 1 + (PAGE_CURL.popScale - 1) * Math.sin(Math.PI * p),
      rollOpacity: 1,
      dim: PAGE_CURL.underlayDim,
    };
  }
  const arriveAt = popAt - PAGE_CURL.popMs;
  if (arriveAt < PAGE_CURL.arriveMs) {
    const p = easeArrive(clamp01(arriveAt / PAGE_CURL.arriveMs));
    return {
      phase: 'arrive',
      lift: endLift(width),
      pageOpacity: 0,
      rollScale: 1 - (1 - PAGE_CURL.arriveRollScale) * p,
      rollOpacity: 1 - p,
      dim: PAGE_CURL.underlayDim * (1 - p),
    };
  }
  return { phase: 'done', lift: endLift(width), pageOpacity: 0, rollScale: PAGE_CURL.arriveRollScale, rollOpacity: 0, dim: 0 };
}

/** Arrival only (the next card's half of the hand-off), elapsed from the start of the arrival. */
export function arriveFrame(elapsedMs: number): { dim: number; rollScale: number; rollOpacity: number; done: boolean } {
  const frame = commitFrame(PAGE_CURL.commitMs + PAGE_CURL.popMs + Math.max(0, elapsedMs), 0, 1);
  return { dim: frame.dim, rollScale: frame.rollScale, rollOpacity: frame.rollOpacity, done: frame.phase === 'done' };
}

/** Snap-back after release before 35%: 260ms back to flat, no overshoot past flat. */
export function snapBackDx(elapsedMs: number, fromDx: number): number {
  const p = clamp01(elapsedMs / PAGE_CURL.snapBackMs);
  const remaining = 1 - easeSnap(p);
  const value = fromDx * Math.max(0, remaining);
  // Never cross to the other side of flat.
  return fromDx > 0 ? Math.max(0, value) : Math.min(0, value);
}

export type DeviceHints = {
  reducedMotion: boolean;
  /** Canvas 2D available (the renderer needs it). */
  canvas: boolean;
  /** WebGL available; used only as a capability hint. */
  webgl: boolean;
  hardwareConcurrency?: number | null;
  deviceMemory?: number | null;
  platform: 'web' | 'native';
};

/**
 * Low-end heuristic (documented in REPORT): no WebGL, or fewer than 4 logical cores,
 * or under 2 GB device memory. Unknown values (Safari hides deviceMemory) count as capable.
 */
export function isLowEnd(hints: Pick<DeviceHints, 'webgl' | 'hardwareConcurrency' | 'deviceMemory'>): boolean {
  if (!hints.webgl) return true;
  const cores = hints.hardwareConcurrency;
  if (typeof cores === 'number' && cores > 0 && cores < 4) return true;
  const memory = hints.deviceMemory;
  if (typeof memory === 'number' && memory > 0 && memory < 2) return true;
  return false;
}

/** Reduced motion wins over everything, then platform, then the low-end flat fold. */
export function curlMode(hints: DeviceHints): CurlMode {
  if (hints.reducedMotion) return 'reduced';
  if (hints.platform === 'native') return 'native';
  if (!hints.canvas) return 'flat';
  return isLowEnd(hints) ? 'flat' : 'curl';
}

/** Reduced motion: static label from 10%, static full roll from 35%, card never moves. */
export function reducedState(dx: number, width: number): { label: CurlSide | null; fullRoll: boolean } {
  const side = curlSide(dx);
  return {
    label: side && curlReacts(dx, width) ? side : null,
    fullRoll: Boolean(side && curlCommits(dx, width)),
  };
}
