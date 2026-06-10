export function isHostedImageGenerationEnabled(value: string | undefined) {
  return value === '1';
}

export function hostedGenerationDisabledResult() {
  return {
    ok: false,
    error: 'Hosted image generation is coming soon.',
    reason:
      'This MCP server has ENABLE_HOSTED_IMAGE_GENERATION disabled to control cost and abuse. Use upload_widget_image, upload_widget_image_from_url, or create_widget_upload instead.',
    enabledBy: 'Set ENABLE_HOSTED_IMAGE_GENERATION=1 only after billing, quotas, and abuse controls are ready.'
  };
}

type HostedGenerationBucket = {
  month: string;
  used: number;
};

export function hostedGenerationQuotaExceededResult(limit: number, used: number, requested: number) {
  return {
    ok: false,
    error: 'Hosted image generation quota exceeded.',
    reason:
      'This MCP server has a hard hosted image generation cap to control cost and abuse. Use render_template_widget, upload_widget_image_from_url, or create_widget_upload instead.',
    limit,
    used,
    requested
  };
}

export function hostedGenerationQuotaUnavailableResult() {
  return {
    ok: false,
    error: 'Hosted image generation quota is unavailable.',
    reason:
      'This MCP server requires CONVEX_URL and durable quota reservation before hosted image generation can run. Use render_template_widget, upload_widget_image_from_url, or create_widget_upload instead.'
  };
}

export function createHostedGenerationQuota(limit: number, now: () => Date = () => new Date()) {
  const buckets = new Map<string, HostedGenerationBucket>();
  const monthlyLimit = Math.max(0, Math.floor(limit));

  return {
    reserve(key: string, requested: number) {
      const month = now().toISOString().slice(0, 7);
      const bucket = buckets.get(key);
      const current = bucket?.month === month ? bucket : { month, used: 0 };
      const normalizedRequested = Math.max(1, Math.floor(requested));

      if (current.used + normalizedRequested > monthlyLimit) {
        buckets.set(key, current);
        return {
          ok: false as const,
          limit: monthlyLimit,
          used: current.used,
          requested: normalizedRequested,
          resetMonth: month
        };
      }

      current.used += normalizedRequested;
      buckets.set(key, current);
      return {
        ok: true as const,
        limit: monthlyLimit,
        used: current.used,
        remaining: monthlyLimit - current.used,
        requested: normalizedRequested,
        resetMonth: month
      };
    }
  };
}
