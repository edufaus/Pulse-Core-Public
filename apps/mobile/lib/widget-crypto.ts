import { gcm } from '@noble/ciphers/aes.js';

export type EncryptedWidgetImageMetadata = {
  encryptionScheme?: string;
  keyId?: string;
  nonce?: string;
  contentSha256?: string;
};

export type DigestBytes = (bytes: Uint8Array) => Promise<string>;

function base64UrlToBytes(value: string) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return bytes;
}

export function decodeWidgetRootKey(rootKey: string) {
  const key = base64UrlToBytes(rootKey);
  if (key.length !== 32) {
    throw new Error('Encrypted widget key must decode to 32 bytes.');
  }

  return key;
}

export function decodeEncryptedWidgetNonce(nonce: string) {
  const bytes = base64UrlToBytes(nonce);
  if (bytes.length !== 12) {
    throw new Error('Encrypted widget nonce must decode to 12 bytes.');
  }

  return bytes;
}

export async function decryptEncryptedWidgetImage({
  encryptedBytes,
  rootKey,
  metadata,
  digestBytes
}: {
  encryptedBytes: Uint8Array;
  rootKey: string;
  metadata: EncryptedWidgetImageMetadata;
  digestBytes: DigestBytes;
}) {
  if (metadata.encryptionScheme !== 'aes-256-gcm') {
    throw new Error('Encrypted widget uses an unsupported encryption scheme.');
  }

  if (!metadata.nonce) {
    throw new Error('Encrypted widget is missing a nonce.');
  }

  if (!metadata.contentSha256) {
    throw new Error('Encrypted widget is missing a content hash.');
  }

  const actualDigest = await digestBytes(encryptedBytes);
  if (actualDigest.toLowerCase() !== metadata.contentSha256.toLowerCase()) {
    throw new Error('Encrypted widget content hash did not match.');
  }

  return gcm(decodeWidgetRootKey(rootKey), decodeEncryptedWidgetNonce(metadata.nonce)).decrypt(encryptedBytes);
}
