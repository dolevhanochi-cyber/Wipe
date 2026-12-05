import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { t } from '@/i18n';
import { PHOTO_MAX_BYTES, PHOTO_MAX_EDGE, resizeToMaxEdge } from '@/lib/photo-rules';
import { stripJpegExif } from '@/lib/strip-exif';

export class PhotoPrepareError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PhotoPrepareError';
  }
}

/** Scale to fit inside the max edge. No crop and no filter. EXIF, including location, is removed. */
export async function preparePhotoJpeg(uri: string): Promise<{ uri: string; bytes: ArrayBuffer }> {
  const context = ImageManipulator.manipulate(uri, {
    maxWidth: PHOTO_MAX_EDGE,
    maxHeight: PHOTO_MAX_EDGE,
  });
  const probed = await context.renderAsync();
  const target = resizeToMaxEdge(probed.width, probed.height);
  const needsResize =
    target !== null && (target.width !== probed.width || target.height !== probed.height);
  const image = needsResize
    ? await ImageManipulator.manipulate(uri, {
        maxWidth: target.width,
        maxHeight: target.height,
      }).renderAsync()
    : probed;

  let quality = 0.82;
  let saved = await image.saveAsync({ compress: quality, format: SaveFormat.JPEG });
  let bytes = await readBytes(saved.uri);
  while (bytes.byteLength > PHOTO_MAX_BYTES && quality > 0.45) {
    quality -= 0.15;
    saved = await image.saveAsync({ compress: quality, format: SaveFormat.JPEG });
    bytes = await readBytes(saved.uri);
  }
  if (bytes.byteLength > PHOTO_MAX_BYTES) {
    throw new PhotoPrepareError(t('err.photo_smaller'));
  }
  const stripped = stripJpegExif(new Uint8Array(bytes));
  const body = stripped.buffer.slice(
    stripped.byteOffset,
    stripped.byteOffset + stripped.byteLength,
  ) as ArrayBuffer;
  return { uri: saved.uri, bytes: body };
}

async function readBytes(uri: string): Promise<ArrayBuffer> {
  const response = await fetch(uri);
  return response.arrayBuffer();
}
