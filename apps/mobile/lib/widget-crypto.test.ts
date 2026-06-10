import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';

import { gcm } from '@noble/ciphers/aes.js';

import {
  decodeEncryptedWidgetNonce,
  decodeWidgetRootKey,
  decryptEncryptedWidgetImage
} from './widget-crypto';

function bytesToBase64Url(bytes: Uint8Array) {
  return Buffer.from(bytes).toString('base64url');
}

async function sha256Hex(bytes: Uint8Array) {
  return createHash('sha256').update(bytes).digest('hex');
}

describe('widget crypto', () => {
  test('decrypts AES-256-GCM widget bytes after validating the encrypted content hash', async () => {
    const key = Uint8Array.from({ length: 32 }, (_, index) => index + 1);
    const nonce = Uint8Array.from({ length: 12 }, (_, index) => index + 21);
    const plaintext = new TextEncoder().encode('png bytes');
    const encryptedBytes = gcm(key, nonce).encrypt(plaintext);

    await expect(
      decryptEncryptedWidgetImage({
        encryptedBytes,
        rootKey: bytesToBase64Url(key),
        metadata: {
          encryptionScheme: 'aes-256-gcm',
          nonce: bytesToBase64Url(nonce),
          contentSha256: await sha256Hex(encryptedBytes)
        },
        digestBytes: sha256Hex
      })
    ).resolves.toEqual(plaintext);
  });

  test('rejects malformed root keys and nonces', () => {
    expect(() => decodeWidgetRootKey(bytesToBase64Url(new Uint8Array(16)))).toThrow(
      'Encrypted widget key must decode to 32 bytes.'
    );
    expect(() => decodeEncryptedWidgetNonce(bytesToBase64Url(new Uint8Array(8)))).toThrow(
      'Encrypted widget nonce must decode to 12 bytes.'
    );
  });

  test('rejects encrypted bytes when the content hash does not match', async () => {
    await expect(
      decryptEncryptedWidgetImage({
        encryptedBytes: new Uint8Array([1, 2, 3]),
        rootKey: bytesToBase64Url(new Uint8Array(32)),
        metadata: {
          encryptionScheme: 'aes-256-gcm',
          nonce: bytesToBase64Url(new Uint8Array(12)),
          contentSha256: 'a'.repeat(64)
        },
        digestBytes: sha256Hex
      })
    ).rejects.toThrow('Encrypted widget content hash did not match.');
  });
});
