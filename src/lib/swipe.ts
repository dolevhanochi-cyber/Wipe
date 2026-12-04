export const SWIPE_REACT_START = 0.1;
export const SWIPE_COMMIT = 0.35;
export const SWIPE_MAX_TILT_DEG = 14;

/** Positive dx is a physical move toward the right edge. Right is like. */
export function swipeFraction(dx: number, cardWidth: number): number {
  if (cardWidth <= 0) return 0;
  return dx / cardWidth;
}

export function swipeIntensity(dx: number, cardWidth: number): number {
  const fraction = Math.abs(swipeFraction(dx, cardWidth));
  if (fraction < SWIPE_REACT_START) return 0;
  return Math.min(1, (fraction - SWIPE_REACT_START) / (SWIPE_COMMIT - SWIPE_REACT_START));
}

export function swipeDecision(dx: number, cardWidth: number): 'like' | 'down' | null {
  const fraction = Math.abs(swipeFraction(dx, cardWidth));
  if (fraction < SWIPE_COMMIT) return null;
  return dx > 0 ? 'like' : 'down';
}

export function swipeTiltDeg(dx: number, cardWidth: number, reducedMotion: boolean): number {
  if (reducedMotion || cardWidth <= 0) return 0;
  return Math.max(-1, Math.min(1, dx / cardWidth)) * SWIPE_MAX_TILT_DEG;
}
