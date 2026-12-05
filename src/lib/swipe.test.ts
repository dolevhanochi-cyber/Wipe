import {
  overlayFace,
  overlayOpacity,
  overlayRoll,
  overlayScale,
  overlayT,
  rubberBandDx,
  swipeDecision,
  swipeDxFromPage,
  swipeIntensity,
  swipeTiltDeg,
} from './swipe';

describe('physical swipe voting', () => {
  const width = 300;

  test('dx is measured from the first touch, so a 36% release still commits', () => {
    const origin = 40;
    const dx = swipeDxFromPage(origin + 0.36 * width, origin);
    expect(dx).toBeCloseTo(0.36 * width);
    expect(swipeDecision(dx, width)).toBe('like');
    const claimedLate = dx - 12;
    expect(swipeDecision(claimedLate, width)).toBeNull();
  });

  test('a physical swipe right is like and a physical swipe left is unlike', () => {
    expect(swipeDecision(0.36 * width, width)).toBe('like');
    expect(swipeDecision(-0.36 * width, width)).toBe('down');
    expect(swipeDxFromPage(200, 100)).toBeGreaterThan(0);
    expect(swipeDxFromPage(100, 200)).toBeLessThan(0);
  });

  test('a 36% touch swipe from the start commits, and 34% does not', () => {
    expect(swipeDecision(0.36 * width, width)).toBe('like');
    expect(swipeDecision(-0.36 * width, width)).toBe('down');
    expect(swipeDecision(0.34 * width, width)).toBeNull();
    expect(swipeDecision(-0.34 * width, width)).toBeNull();
    expect(swipeIntensity(0.1 * width, width)).toBe(0);
    expect(swipeIntensity(0.35 * width, width)).toBe(1);
  });

  test('tilt reaches about 4° at 10%, 8° at 22%, and 12° from 35%', () => {
    expect(swipeTiltDeg(0.1 * width, width, false)).toBeCloseTo(3.43, 1);
    expect(swipeTiltDeg(0.22 * width, width, false)).toBeCloseTo(7.54, 1);
    expect(swipeTiltDeg(0.35 * width, width, false)).toBe(12);
    expect(swipeTiltDeg(width, width, false)).toBe(12);
    expect(swipeTiltDeg(0.35 * width, width, true)).toBe(0);
  });

  test('the overlay roll grows from 10% and switches face at 20% and 35%', () => {
    expect(overlayT(0.1 * width, width)).toBe(0);
    expect(overlayT(0.2 * width, width)).toBeCloseTo(0.4);
    expect(overlayT(0.35 * width, width)).toBe(1);
    expect(overlayT(0.5 * width, width)).toBe(1);
    expect(overlayScale(0, false)).toBeCloseTo(0.4);
    expect(overlayScale(1, false)).toBe(1);
    expect(overlayOpacity(0, false)).toBe(0);
    expect(overlayOpacity(0.4, false)).toBe(1);
    expect(overlayFace(0.15 * width, width, false)).toBe('mild');
    expect(overlayFace(0.2 * width, width, false)).toBe('medium');
    expect(overlayFace(0.35 * width, width, false)).toBe('full');

    const mid = overlayRoll(0.15 * width, width, true, false);
    expect(mid).toMatchObject({ side: 'like', face: 'mild' });
    expect(mid?.scale).toBeCloseTo(0.52);
    expect(mid?.opacity).toBeCloseTo(0.5);
    expect(mid?.widthFraction).toBeCloseTo(0.62 * 0.52);

    const full = overlayRoll(-0.35 * width, width, true, false);
    expect(full).toMatchObject({ side: 'down', face: 'full', scale: 1, opacity: 1 });
    expect(full?.widthFraction).toBeCloseTo(0.62);
    expect(overlayRoll(0.05 * width, width, true, false)).toBeNull();
  });

  test('reduced motion fades the full face in at 35% and a blocked left drag shows nothing', () => {
    expect(overlayScale(0.5, true)).toBe(1);
    expect(overlayRoll(0.2 * width, width, true, true)).toBeNull();
    expect(overlayRoll(0.35 * width, width, true, true)).toMatchObject({
      side: 'like',
      face: 'full',
      scale: 1,
      opacity: 1,
    });
    expect(overlayRoll(-0.4 * width, width, false, false)).toBeNull();
  });

  test('a left drag on a photo that cannot be wiped down stops at 8%', () => {
    expect(rubberBandDx(-0.5 * width, width, false)).toBe(-0.08 * width);
    expect(rubberBandDx(-0.02 * width, width, false)).toBe(-0.02 * width);
    expect(rubberBandDx(0.4 * width, width, false)).toBe(0.4 * width);
    expect(rubberBandDx(-0.5 * width, width, true)).toBe(-0.5 * width);
  });
});
