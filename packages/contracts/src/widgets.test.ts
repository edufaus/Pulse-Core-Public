import { describe, expect, test } from 'bun:test';

import {
  defaultWidgetIdForLegacySlot,
  defaultMaxActiveWidgets,
  encryptionSchemes,
  isGenerationPreference,
  isEncryptionScheme,
  isSecurityMode,
  isWidgetFamily,
  normalizeWidgetId,
  parseWidgetId,
  retainedWidgetImageVersions,
  validateEncryptedUploadMetadata,
  widgetSizes
} from './widgets';

describe('widget contracts', () => {
  test('normalizes user widget IDs for agent targeting', () => {
    expect(normalizeWidgetId(' Fitness Goals ')).toBe('fitness-goals');
    expect(normalizeWidgetId('daily_brief')).toBe('daily-brief');
    expect(normalizeWidgetId('Sleep++Score')).toBe('sleep-score');
  });

  test('rejects widget IDs that are empty or too long after normalization', () => {
    expect(parseWidgetId('!!!').ok).toBe(false);
    expect(parseWidgetId('a'.repeat(41)).ok).toBe(false);
    expect(parseWidgetId('fitness').ok).toBe(true);
  });

  test('exposes exact iOS widget pixel sizes', () => {
    expect(widgetSizes.small).toEqual({ width: 510, height: 510 });
    expect(widgetSizes.medium).toEqual({ width: 1092, height: 510 });
    expect(widgetSizes.large).toEqual({ width: 1092, height: 1146 });
  });

  test('validates generation and security mode strings', () => {
    expect(isWidgetFamily('medium')).toBe(true);
    expect(isWidgetFamily('poster')).toBe(false);
    expect(isSecurityMode('encrypted')).toBe(true);
    expect(isSecurityMode('public-readable')).toBe(true);
    expect(isSecurityMode('private')).toBe(false);
    expect(isGenerationPreference('template')).toBe(true);
    expect(isGenerationPreference('hosted-image')).toBe(true);
    expect(isGenerationPreference('expensive')).toBe(false);
  });

  test('maps legacy default slots to stable default widget IDs', () => {
    expect(defaultWidgetIdForLegacySlot('greeting', 'medium')).toBe('glance');
    expect(defaultWidgetIdForLegacySlot('for-you', 'large')).toBe('briefing');
    expect(defaultWidgetIdForLegacySlot('greeting', 'small')).toBe('glance-small');
  });

  test('sets a conservative default active widget cap', () => {
    expect(defaultMaxActiveWidgets).toBe(12);
  });

  test('keeps only the latest image version per widget target', () => {
    expect(retainedWidgetImageVersions).toBe(1);
  });

  test('requires metadata for encrypted uploads', () => {
    expect(
      validateEncryptedUploadMetadata({
        encrypted: true,
        encryptionScheme: 'aes-256-gcm',
        keyId: 'key_1',
        nonce: 'nonce_1',
        contentSha256: 'a'.repeat(64)
      }).ok
    ).toBe(true);

    const missing = validateEncryptedUploadMetadata({
      encrypted: true,
      encryptionScheme: 'aes-256-gcm',
      keyId: 'key_1'
    });
    expect(missing.ok).toBe(false);
  });

  test('rejects malformed encrypted content hashes', () => {
    const result = validateEncryptedUploadMetadata({
      encrypted: true,
      encryptionScheme: 'aes-256-gcm',
      keyId: 'key_1',
      nonce: 'nonce_1',
      contentSha256: 'not-a-hash'
    });

    expect(result.ok).toBe(false);
  });

  test('defines supported encrypted upload schemes', () => {
    expect(encryptionSchemes).toContain('aes-256-gcm');
    expect(isEncryptionScheme('aes-256-gcm')).toBe(true);
    expect(isEncryptionScheme('rot13')).toBe(false);
  });
});
