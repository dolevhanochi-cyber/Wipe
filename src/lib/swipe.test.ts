import { swipeDecision, swipeIntensity, swipeTiltDeg } from './swipe';

describe('physical swipe voting', () => {
  const width = 300;

  test('right commits a like and left commits an unlike only past 35%', () => {
    expect(swipeDecision(30, width)).toBeNull();
    expect(swipeDecision(104, width)).toBeNull();
    expect(swipeDecision(105, width)).toBe('like');
    expect(swipeDecision(-105, width)).toBe('down');
    expect(swipeIntensity(20, width)).toBe(0);
    expect(swipeIntensity(105, width)).toBe(1);
    expect(swipeTiltDeg(width, width, false)).toBe(14);
    expect(swipeTiltDeg(150, width, true)).toBe(0);
  });
});