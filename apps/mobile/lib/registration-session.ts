import type { RegisterResponse } from './widget-targets';

export const registrationStorageKey = 'pulsecore.registration.v1';

export type SavedRegistration = RegisterResponse & { email?: string; serverUrl?: string };

export type RegistrationStorage = {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
};

export function normalizeServerUrl(url: string) {
  return url.trim().replace(/\/$/, '');
}

export function shouldUseHostedServer(url?: string) {
  if (!url) {
    return true;
  }

  try {
    const hostname = new URL(url).hostname;
    return (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname.endsWith('.loca.lt') ||
      hostname.endsWith('.trycloudflare.com') ||
      hostname.includes('ngrok')
    );
  } catch {
    return true;
  }
}

export function parseSavedRegistration(saved: string | null): SavedRegistration | null {
  if (!saved) {
    return null;
  }

  try {
    return JSON.parse(saved) as SavedRegistration;
  } catch {
    return null;
  }
}

export function registrationStoragePayload(
  data: RegisterResponse,
  details: { email?: string; serverUrl: string }
): SavedRegistration {
  return {
    ...data,
    email: details.email,
    serverUrl: normalizeServerUrl(details.serverUrl)
  };
}

export async function loadSavedRegistrationFromStorage(storage: RegistrationStorage) {
  const saved = await storage.getItemAsync(registrationStorageKey);
  const parsed = parseSavedRegistration(saved);
  if (!parsed && saved) {
    await storage.deleteItemAsync(registrationStorageKey);
  }
  return parsed;
}

export async function resumeSavedRegistrationFromStorage(storage: RegistrationStorage) {
  return loadSavedRegistrationFromStorage(storage);
}

export async function saveRegistrationToStorage(
  storage: RegistrationStorage,
  data: RegisterResponse,
  details: { email?: string; serverUrl: string }
) {
  await storage.setItemAsync(
    registrationStorageKey,
    JSON.stringify(registrationStoragePayload(data, details))
  );
}

export async function refreshRegistration({
  baseUrl,
  clerkToken,
  current,
  rotateWriteToken,
  fetcher = fetch
}: {
  baseUrl: string;
  clerkToken: string;
  current: SavedRegistration | RegisterResponse | null;
  rotateWriteToken: boolean;
  fetcher?: typeof fetch;
}) {
  // Identity is the Clerk session only — the server derives the user from the
  // verified token, never from anything the client sends in the body.
  const response = await fetcher(`${baseUrl}/v1/users/register`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${clerkToken}`
    },
    body: JSON.stringify(rotateWriteToken ? { rotateWriteToken: true } : {})
  });

  if (!response.ok) {
    throw new Error('Could not connect this account. Check your connection and try again.');
  }

  const registration = (await response.json()) as RegisterResponse;
  // The server returns a write token only when it (re)issued one. On a normal
  // login keep the token we already had on this device so the agent keeps working.
  if (!registration.writeToken && current?.writeToken) {
    registration.writeToken = current.writeToken;
  }
  return registration;
}

export async function refreshAndSaveRegistration({
  storage,
  baseUrl,
  clerkToken,
  email,
  current,
  rotateWriteToken,
  fetcher = fetch
}: {
  storage: RegistrationStorage;
  baseUrl: string;
  clerkToken: string;
  email?: string;
  current: SavedRegistration | RegisterResponse | null;
  rotateWriteToken: boolean;
  fetcher?: typeof fetch;
}) {
  const registration = await refreshRegistration({
    baseUrl,
    clerkToken,
    current,
    rotateWriteToken,
    fetcher
  });

  await saveRegistrationToStorage(storage, registration, {
    email: email?.trim().toLowerCase(),
    serverUrl: baseUrl
  });

  return { registration, serverUrl: baseUrl };
}

export function tokenPreview(token?: string) {
  if (!token) {
    return 'Not connected';
  }

  return `${token.slice(0, 8)}...${token.slice(-6)}`;
}
