import { describe, expect, test } from 'bun:test';

import { refreshNativeWidgetsFromTargets } from './widget-native-refresh';
import { defaultWidgetUrls, type RegisterResponse, type WidgetTarget } from './widget-targets';

const registration: RegisterResponse = {
  publicUserId: 'user_123',
  writeToken: 'token',
  agentPrompt: 'prompt',
  urls: defaultWidgetUrls
};

const mediumTarget: WidgetTarget = {
  publicUserId: 'user_123',
  widgetId: 'fitness',
  displayName: 'Fitness',
  family: 'medium',
  securityMode: 'public-readable',
  generationPreference: 'template',
  createdAt: 1,
  updatedAt: 1
};

describe('native widget refresh orchestration', () => {
  test('does not update native widgets when registration is missing', async () => {
    const scheduled: string[] = [];
    const refreshed: string[] = [];

    const dir = await refreshNativeWidgetsFromTargets({
      serverUrl: 'https://postcore.test',
      registration: null,
      targets: [mediumTarget],
      cachePublicImages: async () => 'file:///shared/widgets/',
      scheduleHourlyRefresh: (value) => scheduled.push(value),
      refreshNow: (value) => refreshed.push(value)
    });

    expect(dir).toBeNull();
    expect(scheduled).toEqual([]);
    expect(refreshed).toEqual([]);
  });

  test('caches public target images before updating native widgets', async () => {
    const scheduled: string[] = [];
    const refreshed: string[] = [];
    const cachedDir = 'file:///shared/widgets/';

    const dir = await refreshNativeWidgetsFromTargets({
      serverUrl: 'https://postcore.test',
      registration,
      targets: [mediumTarget],
      cachePublicImages: async ({ targets }) => {
        expect(targets).toEqual([
          {
            publicUserId: 'user_123',
            widgetId: 'fitness',
            family: 'medium',
            securityMode: 'public-readable',
            imageUrl: 'https://postcore.test/v1/widget-targets/user_123/fitness/image'
          }
        ]);
        return cachedDir;
      },
      scheduleHourlyRefresh: (value) => scheduled.push(value),
      refreshNow: (value) => refreshed.push(value)
    });

    expect(dir).toBe(cachedDir);
    expect(scheduled).toEqual([cachedDir]);
    expect(refreshed).toEqual([cachedDir]);
  });
});
