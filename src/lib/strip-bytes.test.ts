// @ts-nocheck
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  detectImageType,
  freshPublicPath,
  IMAGE_CACHE_SECONDS,
  originAllowed,
  publishPathAllowed,
  resolveBucket,
  stripImageBytes,
} from '../../supabase/functions/strip-photo-exif/strip-bytes';

function text(value: string): Uint8Array {
  return Uint8Array.from(value.split('').map((char) => char.charCodeAt(0)));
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

function u32be(value: number): Uint8Array {
  return new Uint8Array([(value >> 24) & 0xff, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff]);
}

function u32le(value: number): Uint8Array {
  return new Uint8Array([value & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff, (value >> 24) & 0xff]);
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  return concat([u32be(data.length), text(type), data, new Uint8Array(4)]);
}

function segment(marker: number, payload: Uint8Array): Uint8Array {
  const length = payload.length + 2;
  return concat([
    new Uint8Array([0xff, marker, (length >> 8) & 0xff, length & 0xff]),
    payload,
  ]);
}

function jpegWithGps(): Uint8Array {
  const payload = text('Exif\u0000\u0000GPS');
  const length = 2 + payload.length;
  return concat([
    new Uint8Array([0xff, 0xd8, 0xff, 0xe1, (length >> 8) & 0xff, length & 0xff]),
    payload,
    new Uint8Array([0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00]),
    new Uint8Array([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x7f, 0xff, 0xd9]),
  ]);
}

function pngWithMetadata(): Uint8Array {
  const signature = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return concat([
    signature,
    pngChunk('IHDR', new Uint8Array(13)),
    pngChunk('tEXt', text('Comment\u0000hello')),
    pngChunk('eXIf', text('Exif\u0000GPS')),
    pngChunk('IDAT', new Uint8Array([1, 2, 3, 4])),
    pngChunk('IEND', new Uint8Array()),
  ]);
}

function webpWithExif(): Uint8Array {
  const vp8x = new Uint8Array(10);
  vp8x[0] = 0x0c;
  const exif = text('Exif\u0000GPS');
  const chunks = concat([
    text('VP8X'),
    u32le(vp8x.length),
    vp8x,
    text('EXIF'),
    u32le(exif.length),
    exif,
    exif.length % 2 === 1 ? new Uint8Array([0]) : new Uint8Array(),
  ]);
  return concat([text('RIFF'), u32le(chunks.length + 4), text('WEBP'), chunks]);
}

function heic(): Uint8Array {
  return concat([
    u32be(0x18),
    text('ftyp'),
    text('heic'),
    new Uint8Array(4),
    text('mif1'),
    new Uint8Array(4),
  ]);
}

describe('server metadata stripping', () => {
  test('a JPEG loses its GPS EXIF and stays a JPEG', () => {
    const original = jpegWithGps();
    expect(detectImageType(original)).toBe('jpeg');
    expect(new TextDecoder().decode(original)).toContain('GPS');
    const result = stripImageBytes(original);
    expect(result.outcome).toBe('stripped');
    if (result.outcome !== 'stripped') return;
    expect(result.contentType).toBe('image/jpeg');
    expect(new TextDecoder().decode(result.bytes)).not.toContain('GPS');
    expect(result.bytes[0]).toBe(0xff);
    expect(result.bytes[1]).toBe(0xd8);
    expect(stripImageBytes(result.bytes).outcome).toBe('ok');
  });

  test('a PNG drops eXIf and tEXt and keeps the picture chunks', () => {
    const original = pngWithMetadata();
    expect(new TextDecoder().decode(original)).toContain('GPS');
    const result = stripImageBytes(original);
    expect(result.outcome).toBe('stripped');
    if (result.outcome !== 'stripped') return;
    expect(result.contentType).toBe('image/png');
    const decoded = new TextDecoder().decode(result.bytes);
    expect(decoded).not.toContain('GPS');
    expect(decoded).not.toContain('Comment');
    expect(decoded).toContain('IHDR');
    expect(decoded).toContain('IDAT');
    expect(decoded).toContain('IEND');
    expect(stripImageBytes(result.bytes).outcome).toBe('ok');
  });

  test('a WebP drops EXIF and clears the VP8X EXIF and XMP flags', () => {
    const original = webpWithExif();
    expect(new TextDecoder().decode(original)).toContain('GPS');
    const result = stripImageBytes(original);
    expect(result.outcome).toBe('stripped');
    if (result.outcome !== 'stripped') return;
    expect(result.contentType).toBe('image/webp');
    expect(new TextDecoder().decode(result.bytes)).not.toContain('GPS');
    expect(new TextDecoder().decode(result.bytes)).not.toContain('EXIF');
    const vp8x = new TextDecoder().decode(result.bytes).indexOf('VP8X');
    expect(vp8x).toBeGreaterThan(0);
    expect((result.bytes[vp8x + 8] ?? 0) & 0x0c).toBe(0);
    expect(stripImageBytes(result.bytes).outcome).toBe('ok');
  });

  test('JPEG allowlist drops APP13, comments, other APP1, and bytes after EOI', () => {
    const city = text('city:Haifa');
    const app13 = segment(0xed, city);
    const comment = segment(0xfe, text('a private comment'));
    const otherApp1 = segment(0xe1, text('XMP\u0000not-exif'));
    const picture = concat([
      new Uint8Array([0xff, 0xd8]),
      new Uint8Array([0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00]),
      app13,
      comment,
      otherApp1,
      new Uint8Array([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x7f, 0xff, 0xd9]),
      text('AFTER-EOI'),
    ]);
    const result = stripImageBytes(picture);
    expect(result.outcome).toBe('stripped');
    if (result.outcome !== 'stripped') return;
    const decoded = new TextDecoder().decode(result.bytes);
    expect(decoded).not.toContain('Haifa');
    expect(decoded).not.toContain('comment');
    expect(decoded).not.toContain('not-exif');
    expect(decoded).not.toContain('AFTER-EOI');
    expect(result.bytes[0]).toBe(0xff);
    expect(result.bytes[1]).toBe(0xd8);
    expect(result.bytes[result.bytes.length - 2]).toBe(0xff);
    expect(result.bytes[result.bytes.length - 1]).toBe(0xd9);
    const sof = result.bytes.indexOf(0xc0);
    const sos = result.bytes.indexOf(0xda);
    expect(result.bytes[sof - 1]).toBe(0xff);
    expect(result.bytes[sos - 1]).toBe(0xff);
    expect(stripImageBytes(result.bytes).outcome).toBe('ok');
  });

  test('a second JPEG appended after EOI, including its GPS, is dropped', () => {
    const picture = concat([jpegWithGps(), jpegWithGps()]);
    const result = stripImageBytes(picture);
    expect(result.outcome).toBe('stripped');
    if (result.outcome !== 'stripped') return;
    expect(new TextDecoder().decode(result.bytes)).not.toContain('GPS');
    let soi = 0;
    for (let index = 0; index < result.bytes.length - 1; index += 1) {
      if (result.bytes[index] === 0xff && result.bytes[index + 1] === 0xd8) soi += 1;
    }
    expect(soi).toBe(1);
    expect(result.bytes[result.bytes.length - 2]).toBe(0xff);
    expect(result.bytes[result.bytes.length - 1]).toBe(0xd9);
  });

  test('JFIF thumbnails, JFXX, and ICC profiles are dropped', () => {
    const sof = new Uint8Array([0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00]);
    const sos = new Uint8Array([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x7f, 0xff, 0xd9]);
    const jfifThumb = concat([
      text('JFIF\u0000'),
      new Uint8Array([1, 2, 0, 0, 1, 0, 1, 1, 1]),
      text('THUMBNAIL'),
    ]);
    const withThumb = concat([new Uint8Array([0xff, 0xd8]), segment(0xe0, jfifThumb), sof, sos]);
    const thumbResult = stripImageBytes(withThumb);
    expect(thumbResult.outcome).toBe('stripped');
    if (thumbResult.outcome === 'stripped' || thumbResult.outcome === 'ok') {
      const decoded = new TextDecoder().decode(thumbResult.bytes);
      expect(decoded).toContain('JFIF');
      expect(decoded).not.toContain('THUMBNAIL');
      const mark = [0x4a, 0x46, 0x49, 0x46];
      let jfifAt = -1;
      for (let index = 0; index <= thumbResult.bytes.length - 4; index += 1) {
        if (mark.every((byte, offset) => thumbResult.bytes[index + offset] === byte)) {
          jfifAt = index;
          break;
        }
      }
      expect(thumbResult.bytes[jfifAt + 12]).toBe(0);
      expect(thumbResult.bytes[jfifAt + 13]).toBe(0);
    }
    const jfxx = concat([
      new Uint8Array([0xff, 0xd8]),
      segment(0xe0, text('JFXX\u0000\u0010thumb-bytes')),
      sof,
      sos,
    ]);
    const jfxxResult = stripImageBytes(jfxx);
    expect(jfxxResult.outcome).toBe('stripped');
    if (jfxxResult.outcome === 'stripped' || jfxxResult.outcome === 'ok') {
      expect(new TextDecoder().decode(jfxxResult.bytes)).not.toContain('thumb-bytes');
    }
    const icc = concat([
      new Uint8Array([0xff, 0xd8]),
      segment(0xe2, text('ICC_PROFILE\u0000\u0001\u0001secret-icc-city')),
      sof,
      sos,
    ]);
    const iccResult = stripImageBytes(icc);
    expect(iccResult.outcome).toBe('stripped');
    if (iccResult.outcome === 'stripped' || iccResult.outcome === 'ok') {
      expect(new TextDecoder().decode(iccResult.bytes)).not.toContain('secret-icc-city');
    }
  });

  test('an animated WebP is unsupported', () => {
    const anim = new Uint8Array([1]);
    const body = concat([text('ANIM'), u32le(anim.length), anim, new Uint8Array([0])]);
    const webp = concat([text('RIFF'), u32le(body.length + 4), text('WEBP'), body]);
    expect(stripImageBytes(webp)).toEqual({ outcome: 'unsupported' });
    const frame = text('ANMF-GPS');
    const anmf = concat([
      text('ANMF'),
      u32le(frame.length),
      frame,
      frame.length % 2 === 1 ? new Uint8Array([0]) : new Uint8Array(),
    ]);
    const framed = concat([text('RIFF'), u32le(anmf.length + 4), text('WEBP'), anmf]);
    expect(stripImageBytes(framed)).toEqual({ outcome: 'unsupported' });
  });

  test('APP0 is kept only for JFIF and JFXX', () => {
    const sof = new Uint8Array([0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00]);
    const sos = new Uint8Array([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x7f, 0xff, 0xd9]);
    const jfif = concat([
      new Uint8Array([0xff, 0xd8]),
      segment(0xe0, text('JFIF\u0000')),
      sof,
      sos,
    ]);
    const kept = stripImageBytes(jfif);
    expect(kept.outcome).toBe('ok');
    if (kept.outcome === 'ok' || kept.outcome === 'stripped') {
      expect(new TextDecoder().decode(kept.bytes)).toContain('JFIF');
    }
    const other = concat([
      new Uint8Array([0xff, 0xd8]),
      segment(0xe0, text('NOTJFIF')),
      sof,
      sos,
    ]);
    const dropped = stripImageBytes(other);
    expect(dropped.outcome).toBe('stripped');
    if (dropped.outcome === 'stripped' || dropped.outcome === 'ok') {
      expect(new TextDecoder().decode(dropped.bytes)).not.toContain('NOTJFIF');
    }
  });

  test('an unknown PNG chunk and an unknown WebP chunk are dropped', () => {
    const png = concat([
      new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      pngChunk('IHDR', new Uint8Array(13)),
      pngChunk('foOb', text('SECRET')),
      pngChunk('IDAT', new Uint8Array([1])),
      pngChunk('IEND', new Uint8Array()),
    ]);
    const pngResult = stripImageBytes(png);
    expect(pngResult.outcome).toBe('stripped');
    if (pngResult.outcome === 'stripped' || pngResult.outcome === 'ok') {
      expect(new TextDecoder().decode(pngResult.bytes)).not.toContain('SECRET');
      expect(new TextDecoder().decode(pngResult.bytes)).toContain('IDAT');
    }
    const junk = text('SECRET');
    const vp8x = new Uint8Array(10);
    const body = concat([
      text('VP8X'),
      u32le(vp8x.length),
      vp8x,
      text('JUNK'),
      u32le(junk.length),
      junk,
      junk.length % 2 === 1 ? new Uint8Array([0]) : new Uint8Array(),
    ]);
    const webp = concat([text('RIFF'), u32le(body.length + 4), text('WEBP'), body]);
    const webpResult = stripImageBytes(webp);
    expect(webpResult.outcome).toBe('stripped');
    if (webpResult.outcome === 'stripped' || webpResult.outcome === 'ok') {
      expect(new TextDecoder().decode(webpResult.bytes)).not.toContain('SECRET');
      expect(new TextDecoder().decode(webpResult.bytes)).toContain('VP8X');
    }
  });

  test('a truncated JPEG is not reported as clean', () => {
    const broken = new Uint8Array([0xff, 0xd8, 0xff, 0xdb, 0x00, 0x20]);
    expect(stripImageBytes(broken)).toEqual({ outcome: 'unclean' });
  });

  test('PNG and WebP drop bytes that trail the real end', () => {
    const png = concat([pngWithMetadata(), text('TRAIL')]);
    const pngResult = stripImageBytes(png);
    expect(pngResult.outcome === 'stripped' || pngResult.outcome === 'ok').toBe(true);
    if (pngResult.outcome === 'unsupported' || pngResult.outcome === 'unclean') return;
    expect(new TextDecoder().decode(pngResult.bytes)).not.toContain('TRAIL');
    const webp = concat([webpWithExif(), text('TRAIL')]);
    const webpResult = stripImageBytes(webp);
    expect(webpResult.outcome === 'stripped' || webpResult.outcome === 'ok').toBe(true);
    if (webpResult.outcome === 'unsupported' || webpResult.outcome === 'unclean') return;
    expect(new TextDecoder().decode(webpResult.bytes)).not.toContain('TRAIL');
  });

  test('HEIC is unsupported and is not reported as clean', () => {
    const result = stripImageBytes(heic());
    expect(detectImageType(heic())).toBe('other');
    expect(result).toEqual({ outcome: 'unsupported' });
  });

  test('an unknown bucket is rejected and dev origins are opt-in', () => {
    expect(resolveBucket('photos')).toBe('photos');
    expect(resolveBucket('avatars')).toBe('avatars');
    expect(resolveBucket('other')).toBeNull();
    expect(resolveBucket(undefined)).toBeNull();
    const uid = '11111111-1111-1111-1111-111111111111';
    expect(publishPathAllowed(uid, `${uid}/photo.jpg`)).toBe(true);
    expect(publishPathAllowed(uid, `other/${uid}/photo.jpg`)).toBe(false);
    expect(publishPathAllowed(uid, `pending/${uid}/photo.jpg`)).toBe(false);
    const staging = `${uid}/staging.jpg`;
    const published = freshPublicPath(uid, 'jpg', 'new-id');
    expect(published).not.toBe(staging);
    expect(published.startsWith(`${uid}/`)).toBe(true);
    expect(originAllowed('https://wipe.dlvhawk.workers.dev')).toBe(true);
    expect(originAllowed('http://localhost:8081')).toBe(false);
    expect(originAllowed('http://127.0.0.1:8081')).toBe(false);
    expect(originAllowed('http://localhost:8081', 'http://localhost:8081')).toBe(true);
    expect(originAllowed(null)).toBe(true);
  });

  test('the function source keeps production origins closed and the rate limit per instance', () => {
    const source = readFileSync(
      join(__dirname, '../../supabase/functions/strip-photo-exif/index.ts'),
      'utf8',
    );
    expect(source).not.toContain('localhost:8081');
    expect(source).not.toContain('127.0.0.1:8081');
    expect(source).toContain('ALLOWED_DEV_ORIGINS');
    expect(source).toContain('Per instance');
    expect(source).toContain("'bucket', 400");
    expect(source).toContain("'unsupported'");
    expect(source).toContain('415');
    expect(source).toContain('finally');
    expect(source).not.toContain('body.finalize');
    expect(source).not.toContain('avatarFinalizeAllowed');
  });

  // מגן L-27
  test('the public upload sets a short explicit cache lifetime (shorter than the Storage default of 3600)', () => {
    expect(IMAGE_CACHE_SECONDS).toBe(600);
    expect(IMAGE_CACHE_SECONDS).toBeGreaterThan(0);
    expect(IMAGE_CACHE_SECONDS).toBeLessThan(3600);
    const source = readFileSync(
      join(__dirname, '../../supabase/functions/strip-photo-exif/index.ts'),
      'utf8',
    );
    expect(source).toContain('cacheControl: String(IMAGE_CACHE_SECONDS)');
    expect(source).not.toContain('the platform cacheControl is left as it is');
  });
});
