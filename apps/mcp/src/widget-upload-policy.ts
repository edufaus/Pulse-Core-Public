import { validateEncryptedUploadMetadata } from '@pulsecore/contracts/widgets';

export const allowedImageTypes = ['image/png', 'image/jpeg', 'image/webp'] as const;
export const allowedRawUploadTypes = [...allowedImageTypes, 'application/octet-stream'] as const;

export type WidgetUploadMetadata = {
  encrypted: boolean;
  encryptionScheme?: string;
  keyId?: string;
  nonce?: string;
  contentSha256?: string;
};

export function allowedUploadTypesForTicket({
  kind,
  encrypted
}: {
  kind: 'legacy' | 'widget-id';
  encrypted?: boolean;
}) {
  return kind === 'widget-id' && encrypted ? allowedRawUploadTypes : allowedImageTypes;
}

export function validateWidgetUploadMetadata(metadata: WidgetUploadMetadata) {
  return validateEncryptedUploadMetadata(metadata);
}

export function encryptedUploadHeaders(metadata: WidgetUploadMetadata) {
  const headers: Record<string, string> = {};
  if (!metadata.encrypted) {
    return headers;
  }

  headers['x-postcore-encrypted'] = '1';
  if (metadata.encryptionScheme) headers['x-postcore-encryption-scheme'] = metadata.encryptionScheme;
  if (metadata.keyId) headers['x-postcore-key-id'] = metadata.keyId;
  if (metadata.nonce) headers['x-postcore-nonce'] = metadata.nonce;
  if (metadata.contentSha256) headers['x-postcore-content-sha256'] = metadata.contentSha256;
  return headers;
}
