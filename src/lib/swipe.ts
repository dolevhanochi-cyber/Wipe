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

export const OVERLAY_FULL_WIDTH = 0.62;
const OVERLAY_FACE_MEDIUM = 0.2;

export type OverlayFace = 'mild' | 'medium' | 'full';
export type OverlaySide = 'like' | 'down';

export type OverlayRoll = {
  side: OverlaySide;
  face: OverlayFace;
  t: number;
  scale: number;
  opacity: number;
  /** Share of the card width. Full strength is 62%. */
  widthFraction: number;
};

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/** t = clamp01((|dx|/w - 0.10) / 0.25). Same curve as the card reaction. */
export function overlayT(dx: number, cardWidth: number): number {
  if (cardWidth <= 0) return 0;
  const fraction = Math.abs(dx) / cardWidth;
  return clamp01((fraction - SWIPE_REACT_START) / (SWIPE_COMMIT - SWIPE_REACT_START));
}

export function overlayScale(t: number, reducedMotion: boolean): number {
  if (reducedMotion) return 1;
  return 0.4 + 0.6 * clamp01(t);
}

export function overlayOpacity(t: number, reducedMotion: boolean): number {
  if (reducedMotion) return t >= 1 ? 1 : 0;
  return clamp01(clamp01(t) / 0.4);
}

export function overlayFace(dx: number, cardWidth: number, reducedMotion: boolean): OverlayFace {
  if (reducedMotion) return 'full';
  const fraction = cardWidth <= 0 ? 0 : Math.abs(dx) / cardWidth;
  if (fraction >= SWIPE_COMMIT) return 'full';
  if (fraction >= OVERLAY_FACE_MEDIUM) return 'medium';
  return 'mild';
}

/**
 * The roll on the photo. Null on a blocked left drag, and while it has faded out.
 * Reduced motion skips the grow and shows only the full face from the commit line.
 */
export function overlayRoll(
  dx: number,
  cardWidth: number,
  downAllowed: boolean,
  reducedMotion: boolean,
): OverlayRoll | null {
  if (!downAllowed && dx < 0) return null;
  const t = overlayT(dx, cardWidth);
  const opacity = overlayOpacity(t, reducedMotion);
  if (opacity <= 0) return null;
  const scale = overlayScale(t, reducedMotion);
  return {
    side: dx >= 0 ? 'like' : 'down',
    face: overlayFace(dx, cardWidth, reducedMotion),
    t,
    scale,
    opacity,
    widthFraction: OVERLAY_FULL_WIDTH * scale,
  };
}
