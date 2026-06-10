export const widgetFamilies = ['small', 'medium', 'large'] as const;
export type WidgetFamily = (typeof widgetFamilies)[number];

export const widgetSizes: Record<WidgetFamily, { width: number; height: number }> = {
  small: { width: 510, height: 510 },
  medium: { width: 1092, height: 510 },
  large: { width: 1092, height: 1146 }
};

export const securityModes = ['encrypted', 'public-readable'] as const;
export type SecurityMode = (typeof securityModes)[number];

export const generationPreferences = [
  'template',
  'code-screenshot',
  'direct-image',
  'hosted-image'
] as const;
export type GenerationPreference = (typeof generationPreferences)[number];

export const legacyWidgetSlots = ['greeting', 'for-you'] as const;
export type LegacyWidgetSlot = (typeof legacyWidgetSlots)[number];

export const defaultMaxActiveWidgets = 12;
export const retainedWidgetImageVersions = 1;
export const encryptionSchemes = ['aes-256-gcm'] as const;
export type EncryptionScheme = (typeof encryptionSchemes)[number];

export type EncryptedUploadMetadata = {
  encrypted: boolean;
  encryptionScheme?: string;
  keyId?: string;
  nonce?: string;
  contentSha256?: string;
};

export type WidgetRecord = {
  publicUserId: string;
  widgetId: string;
  displayName: string;
  family: WidgetFamily;
  securityMode: SecurityMode;
  generationPreference: GenerationPreference;
  createdAt: number;
  updatedAt: number;
  archivedAt?: number;
};

export function isWidgetFamily(value: string): value is WidgetFamily {
  return widgetFamilies.includes(value as WidgetFamily);
}

export function isSecurityMode(value: string): value is SecurityMode {
  return securityModes.includes(value as SecurityMode);
}

export function isGenerationPreference(value: string): value is GenerationPreference {
  return generationPreferences.includes(value as GenerationPreference);
}

export function isEncryptionScheme(value: string): value is EncryptionScheme {
  return encryptionSchemes.includes(value as EncryptionScheme);
}

export function normalizeWidgetId(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
}

export function parseWidgetId(value: string):
  | { ok: true; widgetId: string }
  | { ok: false; error: string } {
  const widgetId = normalizeWidgetId(value);

  if (widgetId.length < 1) {
    return { ok: false, error: 'Widget ID must include at least one letter or number.' };
  }

  if (widgetId.length > 40) {
    return { ok: false, error: 'Widget ID must be 40 characters or fewer.' };
  }

  return { ok: true, widgetId };
}

export function defaultWidgetIdForLegacySlot(slot: LegacyWidgetSlot, family: WidgetFamily) {
  if (slot === 'for-you' && family === 'large') {
    return 'briefing';
  }

  if (slot === 'greeting' && family === 'small') {
    return 'glance-small';
  }

  return 'glance';
}

export function validateEncryptedUploadMetadata(metadata: EncryptedUploadMetadata):
  | { ok: true }
  | { ok: false; error: string } {
  if (!metadata.encrypted) {
    return { ok: true };
  }

  if (!metadata.encryptionScheme) {
    return { ok: false, error: 'Encrypted uploads must include x-postcore-encryption-scheme.' };
  }

  if (!isEncryptionScheme(metadata.encryptionScheme)) {
    return { ok: false, error: `Unsupported encryption scheme: ${metadata.encryptionScheme}.` };
  }

  if (!metadata.keyId) {
    return { ok: false, error: 'Encrypted uploads must include x-postcore-key-id.' };
  }

  if (!metadata.nonce) {
    return { ok: false, error: 'Encrypted uploads must include x-postcore-nonce.' };
  }

  if (!metadata.contentSha256) {
    return { ok: false, error: 'Encrypted uploads must include x-postcore-content-sha256.' };
  }

  if (!/^[a-f0-9]{64}$/i.test(metadata.contentSha256)) {
    return { ok: false, error: 'x-postcore-content-sha256 must be a 64-character hex SHA-256 digest.' };
  }

  return { ok: true };
}
