const SOI = 0xd8;
const SOS = 0xda;
const APP1 = 0xe1;

function textAt(bytes: Uint8Array, start: number, length: number): string {
  let text = '';
  const end = Math.min(bytes.length, start + length);
  for (let index = start; index < end; index += 1) {
    text += String.fromCharCode(bytes[index] ?? 0);
  }
  return text;
}

function isExifApp1(bytes: Uint8Array, payloadStart: number): boolean {
  const header = textAt(bytes, payloadStart, 6);
  return header.startsWith('Exif\u0000') || header.startsWith('http:');
}

/**
 * Drop EXIF and XMP from a JPEG. The picture itself is unchanged.
 * There is no crop and no filter here.
 */
export function stripJpegExif(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== SOI) return bytes;
  const kept: Uint8Array[] = [bytes.subarray(0, 2)];
  let index = 2;
  while (index + 1 < bytes.length) {
    if (bytes[index] !== 0xff) {
      kept.push(bytes.subarray(index));
      break;
    }
    const marker = bytes[index + 1] ?? 0;
    if (marker === SOS || marker === 0xd9) {
      kept.push(bytes.subarray(index));
      break;
    }
    if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) {
      kept.push(bytes.subarray(index, index + 2));
      index += 2;
      continue;
    }
    if (index + 3 >= bytes.length) {
      kept.push(bytes.subarray(index));
      break;
    }
    const length = ((bytes[index + 2] ?? 0) << 8) | (bytes[index + 3] ?? 0);
    const next = index + 2 + length;
    if (length < 2 || next > bytes.length) {
      kept.push(bytes.subarray(index));
      break;
    }
    const drop = marker === APP1 && isExifApp1(bytes, index + 4);
    if (!drop) kept.push(bytes.subarray(index, next));
    index = next;
  }
  const size = kept.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(size);
  let offset = 0;
  for (const part of kept) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function jpegHasExif(bytes: Uint8Array): boolean {
  return textAt(bytes, 0, bytes.length).includes('Exif');
}
