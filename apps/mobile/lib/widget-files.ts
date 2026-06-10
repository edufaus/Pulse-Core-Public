import * as Crypto from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import { decryptEncryptedWidgetImage } from './widget-crypto';
import { getOrCreateWidgetRootKey, widgetEncryptionKeyId } from './widget-keys';

type CacheableTarget = {
  publicUserId: string;
  widgetId: string;
  family: 'small' | 'medium' | 'large';
  imageUrl: string;
  securityMode: 'encrypted' | 'public-readable';
};

function sharedWidgetDirectory() {
  if (Platform.OS !== 'ios') {
    return null;
  }

  const containers = Paths.appleSharedContainers;
  const preferred = containers['group.com.pulsecore.widgetsample'];
  const base = preferred ?? Object.values(containers)[0];
  if (!base) {
    return null;
  }

  const directory = new Directory(base, 'widgets');
  directory.create({ intermediates: true, idempotent: true });
  return directory;
}

function targetFileName(target: CacheableTarget) {
  // One image per target, keyed by widget ID. The native widget loads
  // `<dir>/<widgetId>.png` based on the ID the user typed in "Edit Widget".
  return `${target.widgetId}.png`;
}

function bytesToHex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(bytes: Uint8Array) {
  const digestInput = new Uint8Array(bytes.length);
  digestInput.set(bytes);
  return bytesToHex(new Uint8Array(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, digestInput)));
}

async function cacheEncryptedWidgetImage(target: CacheableTarget, file: File) {
  const response = await fetch(target.imageUrl);
  if (!response.ok) {
    throw new Error(`Encrypted widget download failed with HTTP ${response.status}.`);
  }

  const encryptedBytes = new Uint8Array(await response.arrayBuffer());

  // If the agent encrypted with a key from a different/older account, the keyId
  // won't match this device's current key. Fail with a clear, actionable error
  // instead of an opaque GCM auth failure.
  const uploadedKeyId = response.headers.get('x-postcore-key-id') ?? undefined;
  const currentKeyId = await widgetEncryptionKeyId(target.publicUserId);
  if (uploadedKeyId && uploadedKeyId !== currentKeyId) {
    throw new Error(
      `Encrypted widget "${target.widgetId}" was encrypted with a different key ` +
        `(${uploadedKeyId} vs ${currentKeyId}). Re-copy this widget's prompt in the app ` +
        `and re-run your agent so it encrypts with the current device key.`
    );
  }

  const rootKey = await getOrCreateWidgetRootKey(target.publicUserId);
  const plaintextBytes = await decryptEncryptedWidgetImage({
    encryptedBytes,
    rootKey,
    metadata: {
      encryptionScheme: response.headers.get('x-postcore-encryption-scheme') ?? undefined,
      keyId: response.headers.get('x-postcore-key-id') ?? undefined,
      nonce: response.headers.get('x-postcore-nonce') ?? undefined,
      contentSha256: response.headers.get('x-postcore-content-sha256') ?? undefined
    },
    digestBytes: sha256Hex
  });

  file.create({ overwrite: true });
  file.write(plaintextBytes);
  return file.uri;
}

/**
 * Caches each widget target's current image into the shared App Group container
 * as `<widgetId>.png`, so the native configurable widget can load it by ID.
 * Returns the shared directory URI (with a trailing slash) the widget reads from,
 * or null when the shared container is unavailable (e.g. non-iOS).
 */
export async function cachePublicWidgetImagesToSharedContainer({
  targets
}: {
  targets: CacheableTarget[];
}): Promise<string | null> {
  const directory = sharedWidgetDirectory();
  if (!directory) {
    console.warn('[pulsecore][cache] NO shared container directory (non-iOS or App Group missing)');
    return null;
  }

  console.log(
    `[pulsecore][cache] dir=${directory.uri} targets=${targets
      .map((t) => `${t.widgetId}(${t.securityMode})`)
      .join(',')}`
  );

  for (const target of targets) {
    try {
      const file = new File(directory, targetFileName(target));
      console.log(
        `[pulsecore][cache] -> "${target.widgetId}" url=${target.imageUrl} path=${file.uri}`
      );
      if (target.securityMode === 'encrypted') {
        await cacheEncryptedWidgetImage(target, file);
      } else {
        // Fetch the bytes and write with overwrite (same as the encrypted path).
        // downloadFileAsync refuses to replace an existing file ("Destination
        // already exists"), which silently froze widgets on their first image.
        const response = await fetch(target.imageUrl);
        console.log(
          `[pulsecore][cache] "${target.widgetId}" http=${response.status} ` +
            `ctype=${response.headers.get('content-type')} clen=${response.headers.get('content-length')}`
        );
        if (!response.ok) {
          throw new Error(`Widget image download failed with HTTP ${response.status}.`);
        }
        const bytes = new Uint8Array(await response.arrayBuffer());
        file.create({ overwrite: true });
        file.write(bytes);
      }

      // Confirm what actually landed on disk at the exact path the widget reads.
      console.log(
        `[pulsecore][cache] WROTE "${target.widgetId}" exists=${file.exists} ` +
          `size=${file.exists ? file.size : 'n/a'} at ${file.uri}`
      );
    } catch (err) {
      // Leave any previously cached image in place if this refresh fails, but
      // surface the reason so encrypted-key mismatches aren't invisible.
      console.warn(
        `[pulsecore][cache] FAILED "${target.widgetId}": ${
          err instanceof Error ? err.message : String(err)
        }`
      );
    }
  }

  // List everything actually sitting in the shared container so we can see if
  // the widget's expected `<dir>/<id>.png` is really there.
  try {
    const present = directory.list().map((entry) => {
      const name = entry.uri.split('/').pop() ?? entry.uri;
      const size = entry instanceof File && entry.exists ? entry.size : '?';
      return `${name}(${size})`;
    });
    console.log(`[pulsecore][cache] container now holds: ${present.join(', ') || '(empty)'}`);
  } catch (err) {
    console.warn(`[pulsecore][cache] could not list container: ${String(err)}`);
  }

  const uri = directory.uri;
  return uri.endsWith('/') ? uri : `${uri}/`;
}
