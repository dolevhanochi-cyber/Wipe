import {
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

  test('a left drag on a photo that cannot be wiped down stops at 8%', () => {
    expect(rubberBandDx(-0.5 * width, width, false)).toBe(-0.08 * width);
    expect(rubberBandDx(-0.02 * width, width, false)).toBe(-0.02 * width);
    expect(rubberBandDx(0.4 * width, width, false)).toBe(0.4 * width);
    expect(rubberBandDx(-0.5 * width, width, true)).toBe(-0.5 * width);
  });
});
