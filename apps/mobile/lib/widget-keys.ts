import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

const rootKeyStoragePrefix = 'pulsecore.widget-root-key.v1';

function bytesToBase64Url(bytes: Uint8Array) {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function widgetRootKeyStorageKey(publicUserId: string) {
  return `${rootKeyStoragePrefix}.${publicUserId}`;
}

export async function getOrCreateWidgetRootKey(publicUserId: string) {
  const storageKey = widgetRootKeyStorageKey(publicUserId);
  const existing = await SecureStore.getItemAsync(storageKey);
  if (existing) {
    return existing;
  }

  const key = bytesToBase64Url(Crypto.getRandomBytes(32));
  await SecureStore.setItemAsync(storageKey, key);
  return key;
}

export async function widgetEncryptionKeyId(publicUserId: string) {
  const digest = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    await getOrCreateWidgetRootKey(publicUserId)
  );
  return `local-${digest.slice(0, 16)}`;
}
