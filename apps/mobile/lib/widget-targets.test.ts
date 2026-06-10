import { describe, expect, test } from 'bun:test';

import {
  buildWidgetScopedPrompt,
  defaultWidgetUrls,
  dynamicWidgetImageUrl,
  urlsFromWidgetTargets,
  type WidgetTarget
} from './widget-targets';

const registration = {
  publicUserId: 'user_123',
  writeToken: 'write_token',
  agentPrompt: 'prompt',
  urls: defaultWidgetUrls
};

function target(overrides: Partial<WidgetTarget>): WidgetTarget {
  return {
    publicUserId: 'user_123',
    widgetId: 'fitness',
    displayName: 'Fitness',
    family: 'medium',
    securityMode: 'public-readable',
    generationPreference: 'template',
    createdAt: 1,
    updatedAt: 1,
    ...overrides
  };
}

describe('widget target helpers', () => {
  test('maps the first public-readable target for each native family slot', () => {
    const urls = urlsFromWidgetTargets('https://postcore.test', registration, [
      target({ widgetId: 'private-small', family: 'small', securityMode: 'encrypted' }),
      target({ widgetId: 'fitness-small', family: 'small' }),
      target({ widgetId: 'fitness-medium', family: 'medium' }),
      target({ widgetId: 'briefing-large', family: 'large' })
    ]);

    expect(urls.greeting.small).toBe(
      dynamicWidgetImageUrl('https://postcore.test', 'user_123', 'fitness-small')
    );
    expect(urls.greeting.medium).toBe(
      dynamicWidgetImageUrl('https://postcore.test', 'user_123', 'fitness-medium')
    );
    expect(urls['for-you'].large).toBe(
      dynamicWidgetImageUrl('https://postcore.test', 'user_123', 'briefing-large')
    );
    expect(urls.greeting.medium).toBe(
      'https://postcore.test/v1/widget-targets/user_123/fitness-medium/image'
    );
  });

  test('keeps encrypted targets out of native widget URL mapping', () => {
    const urls = urlsFromWidgetTargets('https://postcore.test', registration, [
      target({ widgetId: 'encrypted-medium', family: 'medium', securityMode: 'encrypted' })
    ]);

    expect(urls.greeting.medium).toBe(defaultWidgetUrls.greeting.medium);
  });

  test('builds a fast-mode prompt with exact widget target instructions', () => {
    const prompt = buildWidgetScopedPrompt({
      serverUrl: 'https://postcore.test/',
      registration,
      widget: target({ widgetId: 'fitness', family: 'small' }),
      deviceKeyId: 'local-123'
    });

    expect(prompt).toContain('export PULSE_WIDGET_SERVER="https://postcore.test"');
    expect(prompt).toContain('- widgetId: fitness');
    expect(prompt).toContain('- exact pixels: 510x510');
    expect(prompt).toContain('upload a normal PNG/JPEG/WebP image');
    expect(prompt).toContain('create_widget_upload');
  });

  test('builds an encrypted-mode prompt with the device encryption contract', () => {
    const prompt = buildWidgetScopedPrompt({
      serverUrl: 'https://postcore.test',
      registration,
      widget: target({ widgetId: 'private-briefing', securityMode: 'encrypted' }),
      deviceKeyId: 'local-abc',
      deviceEncryptionKey: 'base64url-key'
    });

    expect(prompt).toContain('- safety mode: encrypted');
    expect(prompt).toContain('- device encryption key ID: local-abc');
    expect(prompt).toContain('- device encryption key: base64url-key');
    expect(prompt).toContain('Encrypt the exact-size PNG/JPEG/WebP bytes before upload with AES-256-GCM');
    expect(prompt).toContain('Do not send plaintext image bytes to the server for this target.');
  });
});
