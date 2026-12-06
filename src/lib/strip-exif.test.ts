import { jpegHasExif, stripJpegExif } from './strip-exif';

function jpegWithExif(): Uint8Array {
  const payload = 'Exif\u0000\u0000GPS';
  const length = 2 + payload.length;
  const exif = [
    0xff,
    0xe1,
    (length >> 8) & 0xff,
    length & 0xff,
    ...payload.split('').map((char) => char.charCodeAt(0)),
  ];
  const image = [0xff, 0xda, 0x00, 0x04, 0x01, 0x02, 0xff, 0xd9];
  return new Uint8Array([0xff, 0xd8, ...exif, ...image]);
}

describe('exif', () => {
  test('strips EXIF, including GPS, and keeps the picture', () => {
    const original = jpegWithExif();
    expect(jpegHasExif(original)).toBe(true);
    expect(new TextDecoder().decode(original)).toContain('GPS');

    const stripped = stripJpegExif(original);
    expect(jpegHasExif(stripped)).toBe(false);
    expect(new TextDecoder().decode(stripped)).not.toContain('GPS');
    expect(stripped[0]).toBe(0xff);
    expect(stripped[1]).toBe(0xd8);
    expect(Array.from(stripped)).toEqual([
      0xff, 0xd8, 0xff, 0xda, 0x00, 0x04, 0x01, 0x02, 0xff, 0xd9,
    ]);
  });

  test('leaves a JPEG that has no EXIF unchanged', () => {
    const plain = new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0x00, 0x02, 0xff, 0xd9]);
    expect(Array.from(stripJpegExif(plain))).toEqual(Array.from(plain));
  });
});
