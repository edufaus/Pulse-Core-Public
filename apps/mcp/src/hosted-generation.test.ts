import { describe, expect, test } from 'bun:test';

import {
  createHostedGenerationQuota,
  hostedGenerationDisabledResult,
  hostedGenerationQuotaUnavailableResult,
  hostedGenerationQuotaExceededResult,
  isHostedImageGenerationEnabled
} from './hosted-generation';

describe('isHostedImageGenerationEnabled', () => {
  test('only enables hosted image generation with an explicit 1', () => {
    expect(isHostedImageGenerationEnabled('1')).toBe(true);
    expect(isHostedImageGenerationEnabled('true')).toBe(false);
    expect(isHostedImageGenerationEnabled('0')).toBe(false);
    expect(isHostedImageGenerationEnabled(undefined)).toBe(false);
  });
});

describe('hostedGenerationDisabledResult', () => {
  test('returns agent-safe fallback guidance', () => {
    expect(hostedGenerationDisabledResult()).toEqual({
      ok: false,
      error: 'Hosted image generation is coming soon.',
      reason:
        'This MCP server has ENABLE_HOSTED_IMAGE_GENERATION disabled to control cost and abuse. Use upload_widget_image, upload_widget_image_from_url, or create_widget_upload instead.',
      enabledBy: 'Set ENABLE_HOSTED_IMAGE_GENERATION=1 only after billing, quotas, and abuse controls are ready.'
    });
  });
});

describe('hosted generation quota', () => {
  test('reserves generation count per key and rejects requests above the monthly cap', () => {
    const quota = createHostedGenerationQuota(2, () => new Date('2026-06-09T12:00:00Z'));

    expect(quota.reserve('usr_123', 1)).toMatchObject({ ok: true, used: 1, remaining: 1 });
    expect(quota.reserve('usr_123', 2)).toEqual({
      ok: false,
      limit: 2,
      used: 1,
      requested: 2,
      resetMonth: '2026-06'
    });
    expect(quota.reserve('usr_456', 2)).toMatchObject({ ok: true, used: 2, remaining: 0 });
  });

  test('resets usage when the month changes', () => {
    let now = new Date('2026-06-30T12:00:00Z');
    const quota = createHostedGenerationQuota(1, () => now);

    expect(quota.reserve('usr_123', 1)).toMatchObject({ ok: true, resetMonth: '2026-06' });
    now = new Date('2026-07-01T00:00:00Z');
    expect(quota.reserve('usr_123', 1)).toMatchObject({ ok: true, used: 1, resetMonth: '2026-07' });
  });

  test('returns agent-safe quota exceeded guidance', () => {
    expect(hostedGenerationQuotaExceededResult(2, 1, 2)).toEqual({
      ok: false,
      error: 'Hosted image generation quota exceeded.',
      reason:
        'This MCP server has a hard hosted image generation cap to control cost and abuse. Use render_template_widget, upload_widget_image_from_url, or create_widget_upload instead.',
      limit: 2,
      used: 1,
      requested: 2
    });
  });

  test('returns agent-safe durable quota unavailable guidance', () => {
    expect(hostedGenerationQuotaUnavailableResult()).toEqual({
      ok: false,
      error: 'Hosted image generation quota is unavailable.',
      reason:
        'This MCP server requires CONVEX_URL and durable quota reservation before hosted image generation can run. Use render_template_widget, upload_widget_image_from_url, or create_widget_upload instead.'
    });
  });
});
