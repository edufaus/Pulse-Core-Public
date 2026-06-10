import { describe, expect, test } from 'bun:test';

import { isLocalStorageUrl, shouldProxyWidgetImage, widgetImageHeaders } from './widget-image-response';

describe('widget image response policy', () => {
  test('proxies encrypted images even when storage returns an external URL', () => {
    expect(
      shouldProxyWidgetImage({
        imageUrl: 'https://storage.convex.cloud/blob',
        family: 'medium',
        encrypted: true,
        mimeType: 'application/octet-stream'
      })
    ).toBe(true);
  });

  test('redirects public external images and proxies local storage URLs', () => {
    expect(
      shouldProxyWidgetImage({
        imageUrl: 'https://storage.convex.cloud/blob',
        family: 'medium',
        encrypted: false,
        mimeType: 'image/png'
      })
    ).toBe(false);
    expect(isLocalStorageUrl('http://localhost:3210/blob')).toBe(true);
    expect(isLocalStorageUrl('not-a-url')).toBe(true);
  });

  test('includes encrypted metadata headers needed by the mobile decrypt path', () => {
    expect(
      widgetImageHeaders({
        widgetId: 'fitness',
        image: {
          imageUrl: 'https://storage.convex.cloud/blob',
          family: 'medium',
          encrypted: true,
          encryptionScheme: 'aes-256-gcm',
          keyId: 'local-abc',
          nonce: 'nonce-base64url',
          contentSha256: 'a'.repeat(64),
          mimeType: 'application/octet-stream'
        }
      })
    ).toEqual({
      'cache-control': 'no-store',
      'x-postcore-widget-id': 'fitness',
      'x-postcore-family': 'medium',
      'x-postcore-encrypted': '1',
      'x-postcore-encryption-scheme': 'aes-256-gcm',
      'x-postcore-key-id': 'local-abc',
      'x-postcore-nonce': 'nonce-base64url',
      'x-postcore-content-sha256': 'a'.repeat(64)
    });
  });
});
