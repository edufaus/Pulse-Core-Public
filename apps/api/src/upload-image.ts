import { acceptedMimeTypes } from './config';
import { fitImageToWidget, type FitImageResult } from './fit-image';

type WidgetDimensions = { width: number; height: number };

export type PreparedPublicWidgetUpload =
  | {
      ok: true;
      bytes: Buffer;
      mimeType: 'image/png';
      fit: FitImageResult;
    }
  | {
      ok: false;
      status: 400 | 415;
      error: string;
    };

export async function preparePublicWidgetUpload({
  bytes,
  mimeType,
  target
}: {
  bytes: Buffer;
  mimeType: string;
  target: WidgetDimensions;
}): Promise<PreparedPublicWidgetUpload> {
  if (!acceptedMimeTypes.includes(mimeType as (typeof acceptedMimeTypes)[number])) {
    return {
      ok: false,
      status: 415,
      error: 'Only PNG, JPEG, and WebP images are accepted.'
    };
  }

  try {
    const fit = await fitImageToWidget(bytes, target);
    return {
      ok: true,
      bytes: fit.bytes,
      mimeType: fit.mimeType,
      fit
    };
  } catch {
    return {
      ok: false,
      status: 400,
      error: 'Could not read image dimensions.'
    };
  }
}
