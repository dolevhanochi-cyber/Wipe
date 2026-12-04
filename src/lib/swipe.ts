export const SWIPE_REACT_START = 0.1;
export const SWIPE_COMMIT = 0.35;
export const SWIPE_MAX_TILT_DEG = 12;
export const SWIPE_BLOCKED_DRAG = 0.08;

/**
 * Distance from the first touch, not from when the responder is claimed.
 * Positive pageX movement is toward the right edge, which is a like.
 */
export function swipeDxFromPage(pageX: number, originPageX: number): number {
  return pageX - originPageX;
}

/** Positive dx is a physical move toward the right edge. Right is like. */
export function swipeFraction(dx: number, cardWidth: number): number {
  if (cardWidth <= 0) return 0;
  return dx / cardWidth;
}

/** Left drag on gold/star: the card moves at most 8% of its width. */
export function rubberBandDx(dx: number, cardWidth: number, downAllowed: boolean): number {
  if (downAllowed || dx >= 0 || cardWidth <= 0) return dx;
  return Math.max(dx, -cardWidth * SWIPE_BLOCKED_DRAG);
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
  const span = SWIPE_COMMIT * cardWidth;
  return Math.max(-1, Math.min(1, dx / span)) * SWIPE_MAX_TILT_DEG;
}
