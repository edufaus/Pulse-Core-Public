import { describe, expect, test } from 'bun:test';

import {
  allowedImageTypes,
  allowedRawUploadTypes,
  allowedUploadTypesForTicket,
  encryptedUploadHeaders,
  validateWidgetUploadMetadata
} from './widget-upload-policy';

describe('widget upload policy', () => {
  test('allows raw octet-stream bytes only for encrypted widget-id upload tickets', () => {
    expect(allowedUploadTypesForTicket({ kind: 'legacy' })).toEqual(allowedImageTypes);
    expect(allowedUploadTypesForTicket({ kind: 'widget-id', encrypted: false })).toEqual(
      allowedImageTypes
    );
    expect(allowedUploadTypesForTicket({ kind: 'widget-id', encrypted: true })).toEqual(
      allowedRawUploadTypes
    );
  });

  test('builds encrypted metadata headers for forwarding to the API', () => {
    expect(
      encryptedUploadHeaders({
        encrypted: true,
        encryptionScheme: 'aes-256-gcm',
        keyId: 'local-abc',
        nonce: 'nonce-base64url',
        contentSha256: 'b'.repeat(64)
      })
    ).toEqual({
      'x-postcore-encrypted': '1',
      'x-postcore-encryption-scheme': 'aes-256-gcm',
      'x-postcore-key-id': 'local-abc',
      'x-postcore-nonce': 'nonce-base64url',
      'x-postcore-content-sha256': 'b'.repeat(64)
    });
  });

  test('rejects incomplete encrypted metadata before forwarding', () => {
    expect(validateWidgetUploadMetadata({ encrypted: true, encryptionScheme: 'aes-256-gcm' })).toEqual({
      ok: false,
      error: 'Encrypted uploads must include x-postcore-key-id.'
    });
  });
});
