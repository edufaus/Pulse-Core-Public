import { describe, expect, test } from 'bun:test';

import {
  loadSavedRegistrationFromStorage,
  normalizeServerUrl,
  parseSavedRegistration,
  refreshRegistration,
  refreshAndSaveRegistration,
  resumeSavedRegistrationFromStorage,
  registrationStoragePayload,
  registrationStorageKey,
  saveRegistrationToStorage,
  shouldUseHostedServer,
  tokenPreview
} from './registration-session';
import { defaultWidgetUrls } from './widget-targets';

const registration = {
  publicUserId: 'user_123',
  writeToken: 'token_1234567890',
  agentPrompt: 'prompt',
  urls: defaultWidgetUrls
};

describe('registration session helpers', () => {
  test('normalizes server URLs by trimming one trailing slash', () => {
    expect(normalizeServerUrl(' https://postcore.test/ ')).toBe('https://postcore.test');
    expect(normalizeServerUrl('https://postcore.test/api')).toBe('https://postcore.test/api');
  });

  test('uses hosted server for local, tunnel, missing, and invalid saved URLs', () => {
    expect(shouldUseHostedServer()).toBe(true);
    expect(shouldUseHostedServer('http://localhost:3001')).toBe(true);
    expect(shouldUseHostedServer('http://127.0.0.1:3001')).toBe(true);
    expect(shouldUseHostedServer('https://abc.loca.lt')).toBe(true);
    expect(shouldUseHostedServer('https://abc.trycloudflare.com')).toBe(true);
    expect(shouldUseHostedServer('https://abc.ngrok-free.app')).toBe(true);
    expect(shouldUseHostedServer('not a url')).toBe(true);
  });

  test('keeps stable production URLs from saved sessions', () => {
    expect(shouldUseHostedServer('https://api.postcore.app')).toBe(false);
  });

  test('builds a stable saved-registration payload', () => {
    expect(
      registrationStoragePayload(registration, {
        email: 'user@example.com',
        serverUrl: 'https://postcore.test/'
      })
    ).toMatchObject({
      publicUserId: 'user_123',
      writeToken: 'token_1234567890',
      email: 'user@example.com',
      serverUrl: 'https://postcore.test'
    });
  });

  test('parses valid saved registration JSON and rejects corrupted values', () => {
    expect(parseSavedRegistration(JSON.stringify(registration))?.publicUserId).toBe('user_123');
    expect(parseSavedRegistration(null)).toBeNull();
    expect(parseSavedRegistration('{broken')).toBeNull();
  });

  test('previews tokens without exposing full credential values', () => {
    expect(tokenPreview()).toBe('Not connected');
    expect(tokenPreview('token_1234567890')).toBe('token_12...567890');
  });

  test('loads saved registration from storage and deletes corrupted values', async () => {
    const deleted: string[] = [];
    const storage = {
      getItemAsync: async () => '{broken',
      setItemAsync: async () => undefined,
      deleteItemAsync: async (key: string) => {
        deleted.push(key);
      }
    };

    expect(await loadSavedRegistrationFromStorage(storage)).toBeNull();
    expect(deleted).toEqual([registrationStorageKey]);
  });

  test('resumes saved credentials without refreshing the server token', async () => {
    const storage = {
      getItemAsync: async () => JSON.stringify(registration),
      setItemAsync: async () => undefined,
      deleteItemAsync: async () => undefined
    };

    const saved = await resumeSavedRegistrationFromStorage(storage);

    expect(saved?.writeToken).toBe('token_1234567890');
  });

  test('saves normalized registration payloads to storage', async () => {
    const writes: Array<{ key: string; value: string }> = [];
    const storage = {
      getItemAsync: async () => null,
      setItemAsync: async (key: string, value: string) => {
        writes.push({ key, value });
      },
      deleteItemAsync: async () => undefined
    };

    await saveRegistrationToStorage(storage, registration, {
      email: 'user@example.com',
      serverUrl: 'https://postcore.test/'
    });

    expect(writes).toHaveLength(1);
    expect(writes[0]?.key).toBe(registrationStorageKey);
    expect(JSON.parse(writes[0]?.value ?? '{}')).toMatchObject({
      publicUserId: 'user_123',
      email: 'user@example.com',
      serverUrl: 'https://postcore.test'
    });
  });

  test('refreshes registration with a Clerk bearer and optional token rotation', async () => {
    const requests: Array<{ url: string; auth: string | null; body: unknown }> = [];
    const refreshed = {
      ...registration,
      publicUserId: 'user_456',
      writeToken: 'new_token'
    };

    const result = await refreshRegistration({
      baseUrl: 'https://postcore.test',
      clerkToken: 'clerk_session',
      current: { ...registration, email: 'old@example.com' },
      rotateWriteToken: true,
      fetcher: async (url, init) => {
        const headers = new Headers(init?.headers);
        requests.push({
          url: String(url),
          auth: headers.get('authorization'),
          body: JSON.parse(String(init?.body))
        });
        return Response.json(refreshed);
      }
    });

    expect(result).toEqual(refreshed);
    expect(requests).toEqual([
      {
        url: 'https://postcore.test/v1/users/register',
        auth: 'Bearer clerk_session',
        body: {
          rotateWriteToken: true
        }
      }
    ]);
  });

  test('sends no client identity and throws a stable error for failed registration refresh', async () => {
    const requests: Array<{ body: unknown }> = [];

    await expect(
      refreshRegistration({
        baseUrl: 'https://postcore.test',
        clerkToken: 'clerk_session',
        current: { ...registration, email: 'old@example.com' },
        rotateWriteToken: false,
        fetcher: async (_url, init) => {
          requests.push({ body: JSON.parse(String(init?.body)) });
          return new Response('nope', { status: 500 });
        }
      })
    ).rejects.toThrow('Could not connect this account.');

    expect(requests).toEqual([
      {
        body: {}
      }
    ]);
  });

  test('keeps the saved write token when the server reuses the Clerk user without rotation', async () => {
    const result = await refreshRegistration({
      baseUrl: 'https://postcore.test',
      clerkToken: 'clerk_session',
      current: registration,
      rotateWriteToken: false,
      fetcher: async () =>
        Response.json({
          publicUserId: registration.publicUserId,
          urls: defaultWidgetUrls,
          rotated: false
        })
    });

    expect(result.writeToken).toBe(registration.writeToken);
  });

  test('refreshes and saves registration with the Clerk email', async () => {
    const writes: Array<{ key: string; value: string }> = [];
    const storage = {
      getItemAsync: async () => null,
      setItemAsync: async (key: string, value: string) => {
        writes.push({ key, value });
      },
      deleteItemAsync: async () => undefined
    };

    const result = await refreshAndSaveRegistration({
      storage,
      baseUrl: 'https://postcore.test',
      clerkToken: 'clerk_session',
      email: ' User@Example.COM ',
      current: { ...registration, email: 'old@example.com' },
      rotateWriteToken: true,
      fetcher: async () => Response.json({ ...registration, writeToken: 'new_token' })
    });

    expect(result.registration.writeToken).toBe('new_token');
    expect(result.serverUrl).toBe('https://postcore.test');
    expect(JSON.parse(writes[0]?.value ?? '{}')).toMatchObject({
      email: 'user@example.com',
      serverUrl: 'https://postcore.test'
    });
  });
});
