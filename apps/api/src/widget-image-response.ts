import type { WidgetFamily } from './config';

export type WidgetImageRecord = {
  imageUrl: string | null;
  family: WidgetFamily;
  encrypted: boolean;
  encryptionScheme?: string;
  keyId?: string;
  nonce?: string;
  contentSha256?: string;
  mimeType: string;
};

export function isLocalStorageUrl(url: string) {
  try {
    const { hostname } = new URL(url);
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '0.0.0.0';
  } catch {
    return true;
  }
}

export function widgetImageHeaders({
  widgetId,
  image
}: {
  widgetId: string;
  image: WidgetImageRecord;
}) {
  const headers: Record<string, string> = {
    'cache-control': 'no-store',
    'x-postcore-widget-id': widgetId,
    'x-postcore-family': image.family,
    'x-postcore-encrypted': image.encrypted ? '1' : '0'
  };

  if (image.encryptionScheme) {
    headers['x-postcore-encryption-scheme'] = image.encryptionScheme;
  }
  if (image.keyId) {
    headers['x-postcore-key-id'] = image.keyId;
  }
  if (image.nonce) {
    headers['x-postcore-nonce'] = image.nonce;
  }
  if (image.contentSha256) {
    headers['x-postcore-content-sha256'] = image.contentSha256;
  }

  return headers;
}

export function shouldProxyWidgetImage(image: WidgetImageRecord) {
  if (!image.imageUrl) {
    return false;
  }

  return image.encrypted || isLocalStorageUrl(image.imageUrl);
}
