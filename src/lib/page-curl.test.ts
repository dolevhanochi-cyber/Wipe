import {
  PAGE_CURL,
  arriveFrame,
  bendU,
  clipPathFor,
  clipPolygon,
  commitFrame,
  COMMIT_TOTAL_MS,
  cubicBezier,
  curlCommits,
  curlDirection,
  curlGeometry,
  curlMode,
  curlProgress,
  curlReacts,
  curlSide,
  endLift,
  foldNormal,
  foldRadius,
  haloFor,
  isLowEnd,
  liftFor,
  reducedState,
  revealCx,
  rollParams,
  rollStage,
  snapBackDx,
  type Point,
} from './page-curl';

const W = 355;
const H = 520;

function area(poly: Point[]): number {
  let sum = 0;
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

function inside(poly: Point[], p: Point): boolean {
  return poly.some((q) => Math.abs(q.x - p.x) < 1e-6 && Math.abs(q.y - p.y) < 1e-6);
}

describe('page curl tokens (tokens.json motion.page_curl)', () => {
  it('matches the approved numbers', () => {
    expect(PAGE_CURL.reactStart).toBe(0.1);
    expect(PAGE_CURL.faceMedium).toBe(0.2);
    expect(PAGE_CURL.commit).toBe(0.35);
    expect(PAGE_CURL.liftFactor).toBe(2.2);
    expect(PAGE_CURL.radiusMinFrac).toBe(0.055);
    expect(PAGE_CURL.radiusMaxFrac).toBe(0.105);
    expect(PAGE_CURL.angleDeg).toBe(8);
    expect(PAGE_CURL.underlayDim).toBe(0.86);
    // Theme B (decision 66): sunken navy dim, back of the page in the card surface.
    expect(PAGE_CURL.underlayDimColor).toBe('#324766');
    expect(PAGE_CURL.backColor).toBe('#4A6290');
    expect(PAGE_CURL.backPhotoMix).toBe(0.12);
    expect(PAGE_CURL.commitMs).toBe(380);
    expect(PAGE_CURL.popMs).toBe(180);
    expect(PAGE_CURL.popScale).toBe(1.08);
    expect(PAGE_CURL.arriveMs).toBe(240);
    expect(PAGE_CURL.snapBackMs).toBe(260);
    expect(PAGE_CURL.faceDirectionXfadeMs).toBe(120);
    expect(PAGE_CURL.reducedXfadeMs).toBe(200);
    expect(PAGE_CURL.reducedFaceFadeMs).toBe(120);
    expect(PAGE_CURL.haloGold).toBe('#FFC928');
    expect(PAGE_CURL.haloRed).toBe('#FF6B6B');
    expect(COMMIT_TOTAL_MS).toBe(800);
  });
});

describe('direction and thresholds', () => {
  it('right drag is like, left drag is down, physically', () => {
    expect(curlDirection(40)).toBe(1);
    expect(curlSide(40)).toBe('like');
    expect(curlDirection(-40)).toBe(-1);
    expect(curlSide(-40)).toBe('down');
    expect(curlDirection(0)).toBeNull();
    expect(curlSide(Number.NaN)).toBeNull();
    // No locale parameter exists: English and Hebrew get the same sides.
    expect(curlSide.length).toBe(1);
  });

  it('reacts from 10% and commits from 35%', () => {
    expect(curlReacts(W * 0.0999, W)).toBe(false);
    expect(curlReacts(W * 0.1, W)).toBe(true);
    expect(curlReacts(-W * 0.1, W)).toBe(true);
    expect(curlCommits(W * 0.3499, W)).toBe(false);
    expect(curlCommits(W * 0.35, W)).toBe(true);
    expect(curlCommits(-W * 0.35, W)).toBe(true);
    expect(curlProgress(50, 0)).toBe(0);
  });

  it('the fold moves 2.2x the drag', () => {
    expect(liftFor(100)).toBeCloseTo(220);
    expect(liftFor(-100)).toBeCloseTo(220);
    expect(endLift(W)).toBeCloseTo(2.6 * W);
  });

  it('fold radius stays between 5.5% and 10.5% of the width', () => {
    expect(foldRadius(0, W)).toBeCloseTo(0.055 * W);
    expect(foldRadius(W / 2, W)).toBeCloseTo(0.08 * W);
    expect(foldRadius(W * 3, W)).toBeCloseTo(0.105 * W);
    for (let lift = 0; lift < 3 * W; lift += 17) {
      const r = foldRadius(lift, W) / W;
      expect(r).toBeGreaterThanOrEqual(0.055 - 1e-9);
      expect(r).toBeLessThanOrEqual(0.105 + 1e-9);
    }
  });

  it('fold line sits 8° off vertical with the bottom leading', () => {
    const n = foldNormal(1);
    expect(Math.hypot(n.x, n.y)).toBeCloseTo(1);
    expect((Math.atan2(-n.y, n.x) * 180) / Math.PI).toBeCloseTo(8);
    expect(foldNormal(-1).x).toBeCloseTo(-n.x);
  });
});

describe('fold geometry', () => {
  it('is flat at rest', () => {
    const g = curlGeometry({ width: W, height: H, dir: 1, lift: 0.4 });
    expect(g.flat).toBe(true);
    expect(area(g.front)).toBeCloseTo(W * H);
    expect(g.strips).toHaveLength(0);
    expect(g.flap).toHaveLength(0);
  });

  it('right drag lifts the left edge, bottom-left corner first', () => {
    const g = curlGeometry({ width: W, height: H, dir: 1, lift: 30 });
    expect(g.flat).toBe(false);
    expect(inside(g.front, { x: 0, y: H })).toBe(false);
    expect(inside(g.front, { x: 0, y: 0 })).toBe(true);
    expect(inside(g.front, { x: W, y: 0 })).toBe(true);
    expect(inside(g.front, { x: W, y: H })).toBe(true);
  });

  it('left drag lifts the right edge, bottom-right corner first', () => {
    const g = curlGeometry({ width: W, height: H, dir: -1, lift: 30 });
    expect(inside(g.front, { x: W, y: H })).toBe(false);
    expect(inside(g.front, { x: W, y: 0 })).toBe(true);
    expect(inside(g.front, { x: 0, y: H })).toBe(true);
  });

  it('flat part shrinks as the lift grows, and lifted + flat = the page', () => {
    let last = W * H;
    for (const lift of [20, 80, 160, 300, 500]) {
      const g = curlGeometry({ width: W, height: H, dir: 1, lift });
      const lifted = clipPolygon(
        [
          { x: 0, y: 0 },
          { x: W, y: 0 },
          { x: W, y: H },
          { x: 0, y: H },
        ],
        (p) => -(p.x * g.normal.x + p.y * g.normal.y - g.s),
      );
      expect(area(g.front) + area(lifted)).toBeCloseTo(W * H, 3);
      expect(area(g.front)).toBeLessThan(last);
      last = area(g.front);
    }
  });

  it('flap appears once the lift passes half a turn of the fold, on the page side of the fold', () => {
    const r = foldRadius(40, W);
    expect(curlGeometry({ width: W, height: H, dir: 1, lift: Math.PI * r * 0.9 }).flap).toHaveLength(0);
    const g = curlGeometry({ width: W, height: H, dir: 1, lift: 0.35 * W * 2.2 });
    expect(g.flap.length).toBeGreaterThanOrEqual(3);
    for (const p of g.flap) {
      expect(p.x * g.normal.x + p.y * g.normal.y - g.s).toBeGreaterThanOrEqual(-1e-6);
    }
  });

  it('flap transform is the same reflection the geometry uses', () => {
    const g = curlGeometry({ width: W, height: H, dir: -1, lift: 260 });
    const [a, b, c, d, e, f] = g.flapTransform;
    const map = (p: Point) => ({ x: a * p.x + c * p.y + e, y: b * p.x + d * p.y + f });
    // Map a source corner that ends on the flap: the bottom-right corner (most lifted for a left drag).
    const src = { x: W, y: H };
    const dst = map(src);
    const u = src.x * g.normal.x + src.y * g.normal.y - g.s;
    const expected = bendU(-u, g.radius);
    expect(dst.x * g.normal.x + dst.y * g.normal.y - g.s).toBeCloseTo(expected, 4);
  });

  it('bend strips are front first, then back, with engine lighting', () => {
    const g = curlGeometry({ width: W, height: H, dir: 1, lift: 200 });
    expect(g.strips.length).toBeGreaterThan(0);
    const faces = g.strips.map((s) => s.face);
    expect(faces.indexOf('back')).toBeGreaterThan(faces.lastIndexOf('front'));
    for (const strip of g.strips) {
      expect(strip.light).toBeGreaterThanOrEqual(0.62);
      expect(strip.light).toBeLessThanOrEqual(1.15 + 1e-9);
      expect(strip.spec).toBeGreaterThanOrEqual(0);
    }
  });

  it('low-end fallback is a flat fold: no bend, plain reflection', () => {
    const g = curlGeometry({ width: W, height: H, dir: 1, lift: 120, flat: true });
    expect(g.radius).toBe(0);
    expect(g.strips).toHaveLength(0);
    expect(g.flap.length).toBeGreaterThanOrEqual(3);
    expect(bendU(30, 0)).toBe(30);
  });

  it('builds a CSS clip-path', () => {
    expect(clipPathFor([{ x: 0, y: 0 }, { x: 10.123, y: 0 }, { x: 0, y: 5 }])).toBe(
      'polygon(0px 0px, 10.12px 0px, 0px 5px)',
    );
  });
});

describe('roll and halo under the page', () => {
  it('follows decision 20: 0.4 and transparent at 10%, opaque at 20%, full at 35%', () => {
    expect(rollParams(0.05)).toEqual({ t: 0, scale: 0.4, opacity: 0 });
    expect(rollParams(0.1).scale).toBeCloseTo(0.4);
    expect(rollParams(0.1).opacity).toBe(0);
    expect(rollParams(0.2).opacity).toBeCloseTo(1);
    expect(rollParams(-0.35).scale).toBeCloseTo(1);
    expect(rollParams(0.9).scale).toBe(1);
  });

  it('stages switch at 10%, 20% and 35%', () => {
    expect(rollStage(0.099)).toBeNull();
    expect(rollStage(0.1)).toBe('mild');
    expect(rollStage(0.2)).toBe('medium');
    expect(rollStage(-0.35)).toBe('full');
  });

  it('rides the opening and settles on the photo centre, mirrored for down', () => {
    expect(revealCx(1, 0, W)).toBe(0);
    expect(revealCx(1, 100, W)).toBeCloseTo((100 * 0.85 - 0.06 * W) / 2);
    expect(revealCx(1, 5 * W, W)).toBe(W / 2);
    expect(revealCx(-1, 0, W)).toBe(W);
    expect(revealCx(-1, 5 * W, W)).toBe(W / 2);
  });

  it('halo is gold for like and faint red for down', () => {
    expect(haloFor('like', 1)).toEqual({ color: '#FFC928', alpha: 0.42 });
    expect(haloFor('down', 1)).toEqual({ color: '#FF6B6B', alpha: 0.26 });
    expect(haloFor('like', 0).alpha).toBe(0);
  });
});

describe('timelines', () => {
  it('cubic-bezier hits the ends and is monotonic', () => {
    const ease = cubicBezier(0.22, 0.8, 0.3, 1);
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
    let prev = 0;
    for (let x = 0.01; x <= 1; x += 0.01) {
      const y = ease(x);
      expect(y).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = y;
    }
    const linear = cubicBezier(0, 0, 1, 1);
    expect(linear(0.3)).toBeCloseTo(0.3, 4);
  });

  it('commit: flip 380ms with the fade over the last 30%, pop to 1.08, arrival in 240ms', () => {
    const from = liftFor(0.4 * W);
    const start = commitFrame(0, from, W);
    expect(start.phase).toBe('flip');
    expect(start.lift).toBeCloseTo(from);
    expect(commitFrame(380 * 0.69, from, W).pageOpacity).toBe(1);
    expect(commitFrame(380 * 0.85, from, W).pageOpacity).toBeLessThan(1);
    expect(commitFrame(379.9, from, W).pageOpacity).toBeLessThan(0.01);
    expect(commitFrame(379.9, from, W).lift).toBeCloseTo(endLift(W), 0);
    const pop = commitFrame(380 + 90, from, W);
    expect(pop.phase).toBe('pop');
    expect(pop.rollScale).toBeCloseTo(1.08);
    expect(commitFrame(380 + 179.9, from, W).rollScale).toBeCloseTo(1, 2);
    const arriving = commitFrame(560, from, W);
    expect(arriving.phase).toBe('arrive');
    expect(arriving.dim).toBeCloseTo(0.86);
    const late = commitFrame(799.9, from, W);
    expect(late.dim).toBeLessThan(0.01);
    expect(late.rollScale).toBeCloseTo(0.85, 2);
    expect(late.rollOpacity).toBeLessThan(0.01);
    expect(commitFrame(800, from, W).phase).toBe('done');
    expect(arriveFrame(0).dim).toBeCloseTo(0.86);
    expect(arriveFrame(240).done).toBe(true);
  });

  it('snap-back takes 260ms and never crosses flat', () => {
    expect(snapBackDx(0, 100)).toBe(100);
    expect(snapBackDx(260, 100)).toBe(0);
    expect(snapBackDx(400, -100)).toBe(-0);
    for (let t = 0; t <= 260; t += 5) {
      expect(snapBackDx(t, 100)).toBeGreaterThanOrEqual(0);
      expect(snapBackDx(t, -100)).toBeLessThanOrEqual(0);
    }
    expect(snapBackDx(130, 100)).toBeLessThan(50);
  });
});

describe('renderer selection', () => {
  const capable = {
    reducedMotion: false,
    canvas: true,
    webgl: true,
    hardwareConcurrency: 8,
    deviceMemory: 8,
    platform: 'web' as const,
  };

  it('uses the full curl on capable web', () => {
    expect(curlMode(capable)).toBe('curl');
    expect(curlMode({ ...capable, deviceMemory: undefined })).toBe('curl');
    expect(curlMode({ ...capable, hardwareConcurrency: 4 })).toBe('curl');
  });

  it('falls back to the flat fold on low-end devices', () => {
    expect(curlMode({ ...capable, webgl: false })).toBe('flat');
    expect(curlMode({ ...capable, hardwareConcurrency: 2 })).toBe('flat');
    expect(curlMode({ ...capable, deviceMemory: 1 })).toBe('flat');
    expect(curlMode({ ...capable, canvas: false })).toBe('flat');
    expect(isLowEnd({ webgl: true, hardwareConcurrency: null, deviceMemory: null })).toBe(false);
  });

  it('reduced motion wins over the fallback and over native', () => {
    expect(curlMode({ ...capable, reducedMotion: true })).toBe('reduced');
    expect(curlMode({ ...capable, reducedMotion: true, webgl: false, hardwareConcurrency: 1 })).toBe('reduced');
    expect(curlMode({ ...capable, reducedMotion: true, platform: 'native' })).toBe('reduced');
    expect(curlMode({ ...capable, platform: 'native' })).toBe('native');
  });

  it('reduced motion shows the label at 10% and the full roll at 35%', () => {
    expect(reducedState(W * 0.05, W)).toEqual({ label: null, fullRoll: false });
    expect(reducedState(W * 0.1, W)).toEqual({ label: 'like', fullRoll: false });
    expect(reducedState(-W * 0.2, W)).toEqual({ label: 'down', fullRoll: false });
    expect(reducedState(-W * 0.35, W)).toEqual({ label: 'down', fullRoll: true });
    expect(reducedState(0, W)).toEqual({ label: null, fullRoll: false });
  });
});
