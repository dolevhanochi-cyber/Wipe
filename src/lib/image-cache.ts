/**
 * בודק r24 (4): Cache-Control max-age (seconds) for public images the client uploads directly, used when
 * exifServerStripRequired is off. Without it Storage applies its default of 3600, so a deleted, hidden or
 * quarantined photo (and an old avatar, which is overwritten at the same path) stayed readable from the
 * CDN and browsers for up to an hour. Same value as the server path (IMAGE_CACHE_SECONDS in
 * supabase/functions/strip-photo-exif/strip-bytes.ts, מגן L-27); a test keeps the two equal.
 */
export const PUBLIC_IMAGE_CACHE_SECONDS = 600;
