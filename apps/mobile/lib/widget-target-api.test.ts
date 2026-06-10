import { describe, expect, test } from 'bun:test';

import {
  archiveWidgetTarget,
  createWidgetTarget,
  deleteUserData,
  listWidgetTargets,
  updateWidgetTarget
} from './widget-target-api';
import { type WidgetTarget } from './widget-targets';

const widget: WidgetTarget = {
  publicUserId: 'user_123',
  widgetId: 'fitness',
  displayName: 'Fitness',
  family: 'medium',
  securityMode: 'public-readable',
  generationPreference: 'template',
  createdAt: 1,
  updatedAt: 1
};

function jsonResponse(value: unknown, status = 200) {
  return Response.json(value, { status });
}

describe('widget target API', () => {
  test('lists widget targets with bearer credentials', async () => {
    const requests: Array<{ url: string; auth: string | null }> = [];
    const widgets = await listWidgetTargets({
      serverUrl: 'https://postcore.test',
      publicUserId: 'user_123',
      authToken: 'secret',
      fetcher: async (url, init) => {
        const headers = new Headers(init?.headers);
        requests.push({ url: String(url), auth: headers.get('authorization') });
        return jsonResponse({ widgets: [widget] });
      }
    });

    expect(widgets).toEqual([widget]);
    expect(requests).toEqual([
      {
        url: 'https://postcore.test/v1/users/user_123/widgets',
        auth: 'Bearer secret'
      }
    ]);
  });

  test('creates a widget target with normalized display name defaults from caller', async () => {
    const requests: Array<{ method?: string; body: unknown }> = [];

    await createWidgetTarget({
      serverUrl: 'https://postcore.test',
      publicUserId: 'user_123',
      authToken: 'secret',
      input: {
        displayName: 'Fitness',
        widgetId: 'fitness',
        family: 'small',
        securityMode: 'public-readable',
        generationPreference: 'template'
      },
      fetcher: async (_url, init) => {
        requests.push({ method: init?.method, body: JSON.parse(String(init?.body)) });
        return jsonResponse({ widget });
      }
    });

    expect(requests).toEqual([
      {
        method: 'POST',
        body: {
          displayName: 'Fitness',
          widgetId: 'fitness',
          family: 'small',
          securityMode: 'public-readable',
          generationPreference: 'template'
        }
      }
    ]);
  });

  test('patches widget settings and archives targets through scoped endpoints', async () => {
    const requests: Array<{ url: string; method?: string; body?: unknown }> = [];

    await updateWidgetTarget({
      serverUrl: 'https://postcore.test',
      publicUserId: 'user_123',
      authToken: 'secret',
      widgetId: 'fitness',
      updates: { family: 'large', generationPreference: 'code-screenshot' },
      fetcher: async (url, init) => {
        requests.push({ url: String(url), method: init?.method, body: JSON.parse(String(init?.body)) });
        return jsonResponse({ widget: { ...widget, family: 'large' } });
      }
    });

    await archiveWidgetTarget({
      serverUrl: 'https://postcore.test',
      publicUserId: 'user_123',
      authToken: 'secret',
      widgetId: 'fitness',
      fetcher: async (url, init) => {
        requests.push({ url: String(url), method: init?.method });
        return jsonResponse({ ok: true });
      }
    });

    expect(requests).toEqual([
      {
        url: 'https://postcore.test/v1/users/user_123/widgets/fitness',
        method: 'PATCH',
        body: { family: 'large', generationPreference: 'code-screenshot' }
      },
      {
        url: 'https://postcore.test/v1/users/user_123/widgets/fitness',
        method: 'DELETE'
      }
    ]);
  });

  test('surfaces server error messages for failed widget operations', async () => {
    await expect(
      createWidgetTarget({
        serverUrl: 'https://postcore.test',
        publicUserId: 'user_123',
        authToken: 'secret',
        input: {
          displayName: 'Fitness',
          widgetId: 'fitness',
          family: 'small',
          securityMode: 'public-readable',
          generationPreference: 'template'
        },
        fetcher: async () => jsonResponse({ error: 'Widget limit reached.' }, 429)
      })
    ).rejects.toThrow('Widget limit reached.');
  });

  test('deletes account data through the authenticated user endpoint', async () => {
    const requests: Array<{ url: string; method?: string; auth: string | null }> = [];

    const result = await deleteUserData({
      serverUrl: 'https://postcore.test',
      publicUserId: 'user_123',
      authToken: 'secret',
      fetcher: async (url, init) => {
        const headers = new Headers(init?.headers);
        requests.push({
          url: String(url),
          method: init?.method,
          auth: headers.get('authorization')
        });
        return jsonResponse({
          ok: true,
          publicUserId: 'user_123',
          deletion: { deletedUsers: 1, deletedWidgets: 2, deletedImages: 3 }
        });
      }
    });

    expect(result.deletion).toEqual({ deletedUsers: 1, deletedWidgets: 2, deletedImages: 3 });
    expect(requests).toEqual([
      {
        url: 'https://postcore.test/v1/users/user_123',
        method: 'DELETE',
        auth: 'Bearer secret'
      }
    ]);
  });
});
