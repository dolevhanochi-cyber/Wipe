/**
 * The photo as a raised cube (decision 66, tokens sep.photo_cube).
 * Gold edge, a solid 7px thickness under it, a soft navy shadow, an inner
 * light line and a sheen on top. Outer size: screen - 58 (card - 2 * 12 - 2 * 1). Only the photo layer clips; the card must stay
 * overflow: visible or the thickness and shadow are cut.
 */
export const PHOTO_CUBE = {
  L: {
    /** Inside the card, plus its 1px border: 29 from the screen edge (update 18:16). */
    inset: 12,
    radius: 24,
    borderWidth: 1.5,
    borderColor: 'rgba(255,201,40,.75)',
    thickness: 7,
    thicknessColor: '#2A3C5C',
    boxShadow:
      '0 7px 0 #2A3C5C, 0 22px 36px rgba(8,14,30,.50), 0 6px 12px rgba(8,14,30,.28), inset 0 1px 0 rgba(255,255,255,.35)',
    sheenRadius: 22,
    lift: -2,
    spaceBelow: 14,
  },
  M: {
    radius: 20,
    borderWidth: 1.5,
    borderColor: 'rgba(255,201,40,.75)',
    thickness: 5,
    thicknessColor: '#2A3C5C',
    boxShadow:
      '0 5px 0 #2A3C5C, 0 16px 26px rgba(8,14,30,.45), 0 4px 8px rgba(8,14,30,.25), inset 0 1px 0 rgba(255,255,255,.30)',
  },
  S: {
    radius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,201,40,.75)',
    thickness: 3,
    thicknessColor: '#2A3C5C',
    boxShadow: '0 3px 0 #2A3C5C, 0 9px 14px rgba(8,14,30,.40), inset 0 1px 0 rgba(255,255,255,.28)',
    galleryGap: 12,
    galleryPadding: 12,
  },
} as const;

/** 160deg: white 22% at the top, clear from 38% to 70%, black 18% at the bottom. L and M only. */
export const CUBE_SHEEN =
  'linear-gradient(160deg, rgba(255,255,255,.22) 0%, rgba(255,255,255,0) 38%, rgba(0,0,0,0) 70%, rgba(0,0,0,.18) 100%)';

export type CubeSize = keyof typeof PHOTO_CUBE;

/** The outer cube box. Static: no animation, so reduced motion needs nothing extra. */
export function cubeFrame(size: CubeSize) {
  const c = PHOTO_CUBE[size];
  return {
    borderRadius: c.radius,
    borderWidth: c.borderWidth,
    borderColor: c.borderColor,
    boxShadow: c.boxShadow,
    overflow: 'visible' as const,
  };
}
