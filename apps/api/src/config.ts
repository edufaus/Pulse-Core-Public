import {
  legacyWidgetSlots as widgetSlots,
  widgetFamilies,
  widgetSizes,
  type LegacyWidgetSlot as WidgetSlot,
  type WidgetFamily
} from '@pulsecore/contracts/widgets';

export { widgetFamilies, widgetSizes, widgetSlots, type WidgetFamily, type WidgetSlot };

export const acceptedMimeTypes = ['image/png', 'image/jpeg', 'image/webp'] as const;

const defaultMaxUploadBytes = 2 * 1024 * 1024;
const multipartUploadOverheadBytes = 256 * 1024;

export function readPositiveIntegerEnv(value: string | undefined, fallback: number) {
  if (!value) {
    return fallback;
  }

  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return fallback;
  }

  return parsed;
}

export const maxUploadBytes = readPositiveIntegerEnv(
  Bun.env.MAX_WIDGET_IMAGE_BYTES,
  defaultMaxUploadBytes
);

export function maxRequestBodyBytesForUploadLimit(uploadLimitBytes: number) {
  return uploadLimitBytes + multipartUploadOverheadBytes;
}

export const maxRequestBodyBytes = maxRequestBodyBytesForUploadLimit(maxUploadBytes);

export function getEnv(name: string, fallback?: string) {
  const value = Bun.env[name] ?? fallback;
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}
