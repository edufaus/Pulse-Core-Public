import sharp from 'sharp';

type WidgetDimensions = { width: number; height: number };

export type FitMethod = 'exact' | 'resize' | 'cover' | 'contain';

export type FitImageResult = {
  bytes: Buffer;
  mimeType: 'image/png';
  fitted: boolean;
  method: FitMethod;
  received: { width: number; height: number };
};

const aspectRatioTolerance = 0.025;
const containCropThreshold = 0.12;

function coverCropFraction(
  width: number,
  height: number,
  target: WidgetDimensions
): number {
  const scale = Math.max(target.width / width, target.height / height);
  const scaledWidth = width * scale;
  const scaledHeight = height * scale;

  return Math.max(
    (scaledWidth - target.width) / scaledWidth,
    (scaledHeight - target.height) / scaledHeight
  );
}

async function sampleBackground(bytes: Buffer): Promise<string> {
  const { data } = await sharp(bytes)
    .extract({ left: 0, top: 0, width: 1, height: 1 })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const [r, g, b] = data;
  return `rgb(${r}, ${g}, ${b})`;
}

export async function fitImageToWidget(
  bytes: Buffer,
  target: WidgetDimensions
): Promise<FitImageResult> {
  const meta = await sharp(bytes).metadata();
  const width = meta.width;
  const height = meta.height;

  if (!width || !height) {
    throw new Error('Could not read image dimensions.');
  }

  const received = { width, height };

  if (width === target.width && height === target.height) {
    return { bytes, mimeType: 'image/png', fitted: false, method: 'exact', received };
  }

  const aspectDiff =
    Math.abs(width / height - target.width / target.height) / (target.width / target.height);

  let method: FitMethod;
  let pipeline = sharp(bytes);

  if (aspectDiff <= aspectRatioTolerance) {
    method = 'resize';
    pipeline = pipeline.resize(target.width, target.height, { fit: 'fill' });
  } else if (coverCropFraction(width, height, target) > containCropThreshold) {
    method = 'contain';
    const background = await sampleBackground(bytes);
    const fitted = await sharp(bytes)
      .resize(target.width, target.height, { fit: 'inside' })
      .toBuffer();
    const fittedMeta = await sharp(fitted).metadata();
    const fittedWidth = fittedMeta.width ?? target.width;
    const fittedHeight = fittedMeta.height ?? target.height;

    pipeline = sharp({
      create: {
        width: target.width,
        height: target.height,
        channels: 3,
        background
      }
    }).composite([
      {
        input: fitted,
        left: Math.round((target.width - fittedWidth) / 2),
        top: Math.round((target.height - fittedHeight) / 2)
      }
    ]);
  } else {
    method = 'cover';
    pipeline = pipeline.resize(target.width, target.height, {
      fit: 'cover',
      position: 'centre'
    });
  }

  const fittedBytes = await pipeline.png().toBuffer();

  return {
    bytes: fittedBytes,
    mimeType: 'image/png',
    fitted: true,
    method,
    received
  };
}
