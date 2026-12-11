/**
 * B-1: text that sits ON a photo (the like count on a gallery tile) needs its own backing.
 * The theme text colour is chosen for the card surfaces, not for an arbitrary photo: cream on a
 * white photo is about 1.1:1. So a count on a photo is a small dark pill with white text.
 *
 * These are fixed colours on purpose (not theme tokens): a photo is the same whatever the theme, and
 * a theme must never turn the pill into light-on-light. src/constants/photo-scrim.test.ts checks the
 * worst case, a pure white photo behind the translucent pill, at WCAG AA (4.5:1).
 */
export const photoScrim = {
  /** Navy at 80%: over a white photo it blends to about #3C434F, over a black one it is darker still. */
  background: 'rgba(11, 20, 36, 0.8)',
  text: '#FFFFFF',
  /** Secondary text on the scrim (a handle under a name): 7.2:1 over the scrim on a white photo. */
  textMuted: '#D6DCE6',
} as const;

/**
 * B-2: a block of text on a photo (photo of the week: face, name, handle, likes). The whole footer
 * row sits on the same dark scrim, so every line in it reaches AA whatever the photo is.
 */
export const photoScrimPanel = {
  backgroundColor: photoScrim.background,
  borderRadius: 14,
  paddingHorizontal: 10,
  paddingVertical: 8,
} as const;

/**
 * Swipe labels on a photo (feed card and bin card): an OPAQUE fill with white text, so the photo
 * never shows through. likeFill / unlikeFill are fixed hexes (not theme text tokens): 5.3:1 and 6.5:1.
 */
export const swipeLabelFill = {
  up: '#0F7A55',
  down: '#B3261E',
  text: '#FFFFFF',
} as const;

export const swipeLabelPill = {
  color: swipeLabelFill.text,
  borderRadius: 12,
  overflow: 'hidden',
  paddingHorizontal: 10,
  paddingVertical: 4,
} as const;

/** The pill itself, spread into the tile like-count style of profile.tsx and stars.tsx. */
export const photoScrimPill = {
  backgroundColor: photoScrim.background,
  color: photoScrim.text,
  borderRadius: 10,
  overflow: 'hidden',
  paddingHorizontal: 7,
  paddingVertical: 2,
} as const;
