import { describe, expect, test } from 'bun:test';
import sharp from 'sharp';

import { preparePublicWidgetUpload } from './upload-image';

async function image(width: number, height: number) {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: '#111827'
    }
  })
    .png()
    .toBuffer();
}

describe('preparePublicWidgetUpload', () => {
  test('rejects unsupported MIME types before image fitting', async () => {
    const result = await preparePublicWidgetUpload({
      bytes: Buffer.from('not an image'),
      mimeType: 'text/plain',
      target: { width: 510, height: 510 }
    });

    expect(result).toEqual({
      ok: false,
      status: 415,
      error: 'Only PNG, JPEG, and WebP images are accepted.'
    });
  });

  test('returns a client error for invalid image bytes', async () => {
    const result = await preparePublicWidgetUpload({
      bytes: Buffer.from('not an image'),
      mimeType: 'image/png',
      target: { width: 510, height: 510 }
    });

    expect(result).toEqual({
      ok: false,
      status: 400,
      error: 'Could not read image dimensions.'
    });
  });

  test('fits valid public image uploads to PNG bytes', async () => {
    const result = await preparePublicWidgetUpload({
      bytes: await image(1020, 1020),
      mimeType: 'image/png',
      target: { width: 510, height: 510 }
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.mimeType).toBe('image/png');
      expect(result.fit.method).toBe('resize');
      const metadata = await sharp(result.bytes).metadata();
      expect(metadata.width).toBe(510);
      expect(metadata.height).toBe(510);
    }
  });
});
