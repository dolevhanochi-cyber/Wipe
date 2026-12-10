const SOI = 0xd8;
const SOS = 0xda;
const EOI = 0xd9;
const PNG_KEEP = new Set([
  'IHDR',
  'PLTE',
  'IDAT',
  'IEND',
  'tRNS',
  'cHRM',
  'gAMA',
  'iCCP',
  'sBIT',
  'sRGB',
  'bKGD',
  'pHYs',
]);
const WEBP_KEEP = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ICCP']);
const PRODUCTION_ORIGIN = 'https://wipe.dlvhawk.workers.dev';

export type ImageKind = 'jpeg' | 'png' | 'webp';

export type StripOutcome =
  | { outcome: 'ok'; bytes: Uint8Array; contentType: string }
  | { outcome: 'stripped'; bytes: Uint8Array; contentType: string }
  | { outcome: 'unsupported' }
  | { outcome: 'unclean' };

function textAt(bytes: Uint8Array, start: number, length: number): string {
  let text = '';
  const end = Math.min(bytes.length, start + length);
  for (let index = start; index < end; index += 1) {
    text += String.fromCharCode(bytes[index] ?? 0);
  }
  return text;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const size = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function u32be(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] ?? 0) << 24) |
    ((bytes[offset + 1] ?? 0) << 16) |
    ((bytes[offset + 2] ?? 0) << 8) |
    (bytes[offset + 3] ?? 0)
  ) >>> 0;
}

function u32le(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] ?? 0) |
    ((bytes[offset + 1] ?? 0) << 8) |
    ((bytes[offset + 2] ?? 0) << 16) |
    ((bytes[offset + 3] ?? 0) << 24)
  ) >>> 0;
}

function writeU32le(value: number): Uint8Array {
  return new Uint8Array([value & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff, (value >> 24) & 0xff]);
}

export function detectImageType(bytes: Uint8Array): ImageKind | 'other' {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === SOI) return 'jpeg';
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'png';
  }
  if (bytes.length >= 12 && textAt(bytes, 0, 4) === 'RIFF' && textAt(bytes, 8, 4) === 'WEBP') {
    return 'webp';
  }
  return 'other';
}

function isSof(marker: number): boolean {
  return marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
}

/** Allowlist: SOI, JFIF APP0 without a thumbnail, Adobe APP14, DQT, DHT, DAC, DRI, SOF, SOS+scan, RST, EOI. */
function keepJpegSegment(marker: number, payload: Uint8Array): boolean {
  if (marker === 0xe0) return textAt(payload, 0, 5).startsWith('JFIF\u0000');
  if (marker === 0xee) return textAt(payload, 0, 5).startsWith('Adobe');
  if (marker === 0xdb || marker === 0xc4 || marker === 0xcc || marker === 0xdd) return true;
  return isSof(marker);
}

function app0WithoutThumbnail(segment: Uint8Array): Uint8Array {
  const payload = segment.subarray(4);
  if (payload.length < 14 || !textAt(payload, 0, 5).startsWith('JFIF\u0000')) return segment;
  if (payload.length === 14 && (payload[12] ?? 0) === 0 && (payload[13] ?? 0) === 0) return segment;
  const head = new Uint8Array(14);
  head.set(payload.subarray(0, 14));
  head[12] = 0;
  head[13] = 0;
  return concat([new Uint8Array([0xff, 0xe0, 0x00, 16]), head]);
}

function stripJpeg(bytes: Uint8Array): Uint8Array | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== SOI) return null;
  const kept: Uint8Array[] = [bytes.subarray(0, 2)];
  let index = 2;
  let sawSof = false;
  let sawSos = false;
  while (index + 1 < bytes.length) {
    if (bytes[index] !== 0xff) return null;
    while (index + 1 < bytes.length && bytes[index + 1] === 0xff) index += 1;
    const marker = bytes[index + 1] ?? 0;
    if (marker === EOI) {
      if (!sawSof || !sawSos) return null;
      kept.push(bytes.subarray(index, index + 2));
      return concat(kept);
    }
    if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) return null;
    if (index + 3 >= bytes.length) return null;
    const length = ((bytes[index + 2] ?? 0) << 8) | (bytes[index + 3] ?? 0);
    const next = index + 2 + length;
    if (length < 2 || next > bytes.length) return null;
    const payload = bytes.subarray(index + 4, next);
    if (marker === SOS) {
      if (!sawSof) return null;
      let scan = next;
      while (scan < bytes.length) {
        if (bytes[scan] !== 0xff) {
          scan += 1;
          continue;
        }
        let markerAt = scan + 1;
        while (markerAt < bytes.length && bytes[markerAt] === 0xff) markerAt += 1;
        if (markerAt >= bytes.length) return null;
        const scanMarker = bytes[markerAt] ?? 0;
        if (scanMarker === 0x00 || (scanMarker >= 0xd0 && scanMarker <= 0xd7)) {
          scan = markerAt + 1;
          continue;
        }
        if (scanMarker !== EOI) return null;
        kept.push(bytes.subarray(index, markerAt + 1));
        sawSos = true;
        return concat(kept);
      }
      return null;
    }
    if (keepJpegSegment(marker, payload)) {
      if (isSof(marker)) sawSof = true;
      const piece = bytes.subarray(index, next);
      kept.push(marker === 0xe0 ? app0WithoutThumbnail(piece) : piece);
    }
    index = next;
  }
  return null;
}

function jpegClean(bytes: Uint8Array): boolean {
  const again = stripJpeg(bytes);
  return again !== null && sameBytes(bytes, again);
}

function stripPng(bytes: Uint8Array): Uint8Array | null {
  if (detectImageType(bytes) !== 'png') return null;
  const kept: Uint8Array[] = [bytes.subarray(0, 8)];
  let index = 8;
  let sawEnd = false;
  let first = true;
  while (index + 12 <= bytes.length) {
    const length = u32be(bytes, index);
    const type = textAt(bytes, index + 4, 4);
    const end = index + 12 + length;
    if (end > bytes.length) return null;
    if (first && type !== 'IHDR') return null;
    first = false;
    if (PNG_KEEP.has(type)) kept.push(bytes.subarray(index, end));
    index = end;
    if (type === 'IEND') {
      sawEnd = true;
      break;
    }
  }
  if (!sawEnd) return null;
  return concat(kept);
}

function pngClean(bytes: Uint8Array): boolean {
  const again = stripPng(bytes);
  return again !== null && sameBytes(bytes, again);
}

function stripWebp(bytes: Uint8Array): Uint8Array | null {
  if (bytes.length < 12) return null;
  const riffEnd = 8 + u32le(bytes, 4);
  if (riffEnd < 12 || riffEnd > bytes.length) return null;
  const chunks: Uint8Array[] = [];
  let index = 12;
  while (index + 8 <= riffEnd) {
    const fourcc = textAt(bytes, index, 4);
    const size = u32le(bytes, index + 4);
    const dataStart = index + 8;
    const padded = dataStart + size + (size % 2);
    if (padded > riffEnd) return null;
    if (WEBP_KEEP.has(fourcc)) {
      const data = new Uint8Array(bytes.subarray(dataStart, dataStart + size));
      if (fourcc === 'VP8X' && data.length > 0) data[0] = (data[0] ?? 0) & ~0x0c;
      const pad = size % 2 === 1 ? bytes.subarray(dataStart + size, padded) : new Uint8Array();
      chunks.push(concat([textBytes(fourcc), writeU32le(data.length), data, pad]));
    }
    index = padded;
  }
  if (index !== riffEnd || chunks.length === 0) return null;
  const body = concat(chunks);
  return concat([textBytes('RIFF'), writeU32le(body.length + 4), textBytes('WEBP'), body]);
}

function textBytes(value: string): Uint8Array {
  return Uint8Array.from(value.split('').map((char) => char.charCodeAt(0)));
}

function webpClean(bytes: Uint8Array): boolean {
  const again = stripWebp(bytes);
  return again !== null && sameBytes(bytes, again);
}

function contentType(kind: ImageKind): string {
  if (kind === 'png') return 'image/png';
  if (kind === 'webp') return 'image/webp';
  return 'image/jpeg';
}

function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return false;
  }
  return true;
}

function webpAnimated(bytes: Uint8Array): boolean {
  const riffEnd = 8 + u32le(bytes, 4);
  if (riffEnd < 12 || riffEnd > bytes.length) return false;
  let index = 12;
  while (index + 8 <= riffEnd) {
    const fourcc = textAt(bytes, index, 4);
    const size = u32le(bytes, index + 4);
    if (fourcc === 'ANIM' || fourcc === 'ANMF') return true;
    if (fourcc === 'VP8X' && size > 0 && ((bytes[index + 8] ?? 0) & 0x02) !== 0) return true;
    const padded = index + 8 + size + (size % 2);
    if (padded <= index) return false;
    index = padded;
  }
  return false;
}

/** Strip metadata we understand. Unknown types, including HEIC, are unsupported. */
export function stripImageBytes(bytes: Uint8Array): StripOutcome {
  const kind = detectImageType(bytes);
  if (kind === 'other') return { outcome: 'unsupported' };
  if (kind === 'webp' && webpAnimated(bytes)) return { outcome: 'unsupported' };
  const next = kind === 'jpeg' ? stripJpeg(bytes) : kind === 'png' ? stripPng(bytes) : stripWebp(bytes);
  if (!next) return { outcome: 'unclean' };
  const clean = kind === 'jpeg' ? jpegClean(next) : kind === 'png' ? pngClean(next) : webpClean(next);
  if (!clean) return { outcome: 'unclean' };
  if (sameBytes(bytes, next)) return { outcome: 'ok', bytes: next, contentType: contentType(kind) };
  return { outcome: 'stripped', bytes: next, contentType: contentType(kind) };
}

export function resolveBucket(value: unknown): 'photos' | 'avatars' | null {
  if (value === 'photos' || value === 'avatars') return value;
  return null;
}

/** Same shape as the function's path check: one safe name directly under {user id}/. */
export function ownedStoragePath(userId: string, path: string): boolean {
  if (path.length === 0 || path.length > 200) return false;
  if (path.includes('..') || path.includes('\\') || path.includes('://') || path.startsWith('/')) {
    return false;
  }
  if (!path.startsWith(`${userId}/`)) return false;
  const name = path.slice(userId.length + 1);
  return /^[A-Za-z0-9._-]+$/.test(name);
}

/** A published object is one safe file name directly under {user id}/. */
export function publishPathAllowed(userId: string, path: string): boolean {
  return ownedStoragePath(userId, path);
}

export function freshPublicPath(userId: string, extension: string, id: string): string {
  return `${userId}/${id}.${extension}`;
}

/** A missing Origin is allowed. A present Origin must be production, or listed in ALLOWED_DEV_ORIGINS. */
export function originAllowed(origin: string | null, devOrigins = ''): boolean {
  if (!origin) return true;
  if (origin === PRODUCTION_ORIGIN) return true;
  return devOrigins
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
    .includes(origin);
}

/**
 * מגן L-27: Cache-Control max-age (seconds) of the cleaned public image. The Storage default is 3600
 * (one hour), so leaving it unset kept a deleted, hidden or quarantined photo readable from the CDN and
 * browsers for up to an hour. 600 (ten minutes) bounds that window; together with the 5 minute mover
 * (quarantine-photos) a soft-deleted photo is gone from the public URL within about 15 minutes. The path
 * is unique per upload and never reused (upsert false), so a short lifetime costs only a revalidation
 * (304) every ten minutes per viewer, never a stale replacement.
 */
export const IMAGE_CACHE_SECONDS = 600;
