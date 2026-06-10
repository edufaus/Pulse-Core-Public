import { describe, expect, test } from 'bun:test';
import sharp from 'sharp';

import { fitImageToWidget } from './fit-image';

async function image(width: number, height: number, color = '#3456ff') {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: color
    }
  })
    .png()
    .toBuffer();
}

async function metadata(bytes: Buffer) {
  const meta = await sharp(bytes).metadata();
  return { width: meta.width, height: meta.height, format: meta.format };
}

describe('fitImageToWidget', () => {
  test('returns exact-size images unchanged', async () => {
    const source = await image(510, 510);

    const result = await fitImageToWidget(source, { width: 510, height: 510 });

    expect(result.fitted).toBe(false);
    expect(result.method).toBe('exact');
    expect(result.received).toEqual({ width: 510, height: 510 });
    expect(result.bytes).toBe(source);
  });

  test('resizes near-aspect images to exact widget pixels', async () => {
    const result = await fitImageToWidget(await image(1020, 1020), {
      width: 510,
      height: 510
    });

    expect(result.fitted).toBe(true);
    expect(result.method).toBe('resize');
    expect(await metadata(result.bytes)).toEqual({
      width: 510,
      height: 510,
      format: 'png'
    });
  });

  test('contains images when cover would crop too much content', async () => {
    const result = await fitImageToWidget(await image(1600, 500, '#ff7a00'), {
      width: 510,
      height: 510
    });

    expect(result.fitted).toBe(true);
    expect(result.method).toBe('contain');
    expect(await metadata(result.bytes)).toEqual({
      width: 510,
      height: 510,
      format: 'png'
    });
  });
});
