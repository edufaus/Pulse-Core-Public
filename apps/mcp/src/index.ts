import cors from 'cors';
import { ConvexHttpClient } from 'convex/browser';
import { makeFunctionReference } from 'convex/server';
import { randomBytes } from 'node:crypto';
import express, {
  type Request as ExpressRequest,
  type Response as ExpressResponse,
  type NextFunction
} from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import sharp from 'sharp';
import { z } from 'zod';

import {
  buildWidgetGenerationPrompt,
  buildWidgetGenerationResult,
  type WidgetGenerationType
} from '@pulsecore/agent-skill/prompts';
import { runtimeRelease } from '@pulsecore/contracts/release';
import { normalizeWidgetId, widgetFamilies, widgetSizes, type WidgetFamily } from '@pulsecore/contracts/widgets';
import {
  hostedGenerationDisabledResult,
  hostedGenerationQuotaExceededResult,
  hostedGenerationQuotaUnavailableResult,
  isHostedImageGenerationEnabled
} from './hosted-generation';
import { checkRateLimit } from './rate-limit';
import { renderTemplateWidget, templateNames } from './template-renderer';
import { logError, logEvent } from './logger';
import {
  allowedImageTypes,
  allowedRawUploadTypes,
  allowedUploadTypesForTicket,
  encryptedUploadHeaders,
  validateWidgetUploadMetadata
} from './widget-upload-policy';

const port = Number(Bun.env.PORT ?? 8080);
const host = Bun.env.HOST ?? '0.0.0.0';
const pulseCoreUrl = (Bun.env.PULSECORE_API_URL ?? 'https://pulsecore-server-production.up.railway.app').replace(
  /\/$/,
  ''
);
const convexUrl = Bun.env.CONVEX_URL?.trim();
const convex = convexUrl ? new ConvexHttpClient(convexUrl) : null;
const convexFunctions = {
  reserveHostedGenerationQuota: makeFunctionReference<
    'mutation',
    { quotaKey: string; requested: number; limit: number; timestamp?: number },
    {
      ok: boolean;
      quotaKey: string;
      billingPeriod: string;
      limit: number;
      used: number;
      requested: number;
      remaining: number;
    }
  >('widgets:reserveHostedGenerationQuota')
};
const fetchMcpToken = Bun.env.FETCH_MCP_TOKEN;
const widgetMcpToken = Bun.env.WIDGET_MCP_TOKEN;
const openaiApiKey = Bun.env.OPENAI_API_KEY;
const hostedImageGenerationEnabled = isHostedImageGenerationEnabled(Bun.env.ENABLE_HOSTED_IMAGE_GENERATION);
const hostedImageGenerationMonthlyLimit = Number(Bun.env.HOSTED_IMAGE_GENERATION_MONTHLY_LIMIT ?? 25);
const release = runtimeRelease(Bun.env.PULSECORE_RELEASE ?? Bun.env.RAILWAY_GIT_COMMIT_SHA);
const openaiResponsesModel = Bun.env.OPENAI_RESPONSES_MODEL ?? 'gpt-5.5';
const openaiImageModel = Bun.env.OPENAI_IMAGE_MODEL ?? 'gpt-image-2';
const maxResponseChars = Number(Bun.env.MAX_FETCH_RESPONSE_CHARS ?? 80_000);
const requestTimeoutMs = Number(Bun.env.REQUEST_TIMEOUT_MS ?? 30_000);
const imageGenerationTimeoutMs = Number(Bun.env.IMAGE_GENERATION_TIMEOUT_MS ?? 240_000);
const fetchRateLimitPerMinute = Number(Bun.env.FETCH_RATE_LIMIT_PER_MINUTE ?? 30);
const widgetRateLimitPerMinute = Number(Bun.env.WIDGET_RATE_LIMIT_PER_MINUTE ?? 60);
const uploadTicketTtlMs = Number(Bun.env.UPLOAD_TICKET_TTL_MS ?? 10 * 60 * 1000);
const maxImageBytes = Number(Bun.env.MAX_WIDGET_IMAGE_BYTES ?? 2 * 1024 * 1024);

type WidgetSlot = 'greeting' | 'for-you';
type WidgetGenerationTarget = ReturnType<typeof widgetTarget>;
type GeneratedWidgetPng =
  | {
      ok: true;
      target: WidgetGenerationTarget;
      generatedSize: string;
      imageBase64: string;
      mimeType: 'image/png';
      model: {
        responses: string;
        image: string;
      };
      referenceImage: string;
      rawImage: {
        width?: number;
        height?: number;
      };
      finalImage: {
        width: number;
        height: number;
      };
    }
  | {
      ok: false;
      status: number;
      error: unknown;
      response?: unknown;
    };
type LegacyUploadTicket = {
  kind: 'legacy';
  publicUserId: string;
  writeToken: string;
  slot: WidgetSlot;
  family: WidgetFamily;
  expiresAt: number;
  used: boolean;
};
type WidgetIdUploadTicket = {
  kind: 'widget-id';
  publicUserId: string;
  writeToken: string;
  widgetId: string;
  encrypted: boolean;
  encryptionScheme?: string;
  keyId?: string;
  nonce?: string;
  contentSha256?: string;
  expiresAt: number;
  used: boolean;
};
type UploadTicket = LegacyUploadTicket | WidgetIdUploadTicket;
type UploadTicketInput =
  | Omit<LegacyUploadTicket, 'expiresAt' | 'used'>
  | Omit<WidgetIdUploadTicket, 'expiresAt' | 'used'>;

const uploadTickets = new Map<string, UploadTicket>();

if (!fetchMcpToken || !widgetMcpToken) {
  throw new Error('Missing required FETCH_MCP_TOKEN or WIDGET_MCP_TOKEN.');
}

function bearerToken(req: ExpressRequest) {
  return req.header('authorization')?.replace(/^Bearer\s+/i, '');
}

function auth(requiredToken: string, name: string) {
  return (req: ExpressRequest, res: ExpressResponse, next: NextFunction) => {
    if (bearerToken(req) !== requiredToken) {
      logEvent('warn', 'mcp_auth_failed', {
        mcp: name,
        path: req.path,
        ip: req.ip ?? req.socket.remoteAddress ?? 'unknown'
      });
      res.status(401).json({ error: `Unauthorized ${name} MCP request.` });
      return;
    }

    const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown';
    const limit = checkRateLimit(
      `${name}:${ip}`,
      name === 'fetch' ? fetchRateLimitPerMinute : widgetRateLimitPerMinute,
      60_000
    );
    res.setHeader('x-ratelimit-remaining', String(limit.remaining));
    res.setHeader('x-ratelimit-reset', new Date(limit.resetAt).toISOString());

    if (!limit.allowed) {
      logEvent('warn', 'mcp_rate_limited', {
        mcp: name,
        path: req.path,
        ip,
        resetAt: new Date(limit.resetAt).toISOString()
      });
      res.status(429).json({ error: 'MCP rate limit exceeded.' });
      return;
    }

    next();
  };
}

async function requestWithTimeout(url: string, init: RequestInit = {}, timeoutMs = requestTimeoutMs) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

async function responseSummary(response: Response) {
  const contentType = response.headers.get('content-type') ?? '';
  const location = response.headers.get('location') ?? undefined;
  const text = await response.text();
  const truncated = text.length > maxResponseChars;

  return {
    status: response.status,
    ok: response.ok,
    contentType,
    location,
    body: truncated ? text.slice(0, maxResponseChars) : text,
    truncated
  };
}

function textResult(value: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: typeof value === 'string' ? value : JSON.stringify(value, null, 2)
      }
    ]
  };
}

function imageResult(value: unknown, imageBase64: string) {
  return {
    content: [
      {
        type: 'text' as const,
        text: typeof value === 'string' ? value : JSON.stringify(value, null, 2)
      },
      {
        type: 'image' as const,
        data: imageBase64,
        mimeType: 'image/png'
      }
    ]
  };
}

function imagesResult(value: unknown, images: Array<{ data: string; mimeType: 'image/png' }>) {
  return {
    content: [
      {
        type: 'text' as const,
        text: typeof value === 'string' ? value : JSON.stringify(value, null, 2)
      },
      ...images.map((image) => ({
        type: 'image' as const,
        data: image.data,
        mimeType: image.mimeType
      }))
    ]
  };
}

function publicMcpUrl(req?: ExpressRequest) {
  const configured = Bun.env.PUBLIC_MCP_URL?.replace(/\/$/, '');
  if (configured) {
    return configured;
  }

  if (req) {
    const proto = req.header('x-forwarded-proto') ?? req.protocol;
    const hostHeader = req.header('x-forwarded-host') ?? req.header('host');
    if (hostHeader) {
      return `${proto}://${hostHeader}`.replace(/\/$/, '');
    }
  }

  return `http://localhost:${port}`;
}

function createUploadTicket(details: UploadTicketInput) {
  const ticket = randomBytes(32).toString('base64url');
  uploadTickets.set(ticket, {
    ...details,
    expiresAt: Date.now() + uploadTicketTtlMs,
    used: false
  });
  logEvent('info', 'upload_ticket_created', {
    kind: details.kind,
    publicUserId: details.publicUserId,
    widgetId: details.kind === 'widget-id' ? details.widgetId : undefined,
    slot: details.kind === 'legacy' ? details.slot : undefined,
    family: details.kind === 'legacy' ? details.family : undefined,
    encrypted: details.kind === 'widget-id' ? details.encrypted : false,
    expiresAt: new Date(Date.now() + uploadTicketTtlMs).toISOString()
  });
  return ticket;
}

function widgetTarget(widgetType: Exclude<WidgetGenerationType, 'both'>) {
  if (widgetType === 'glance') {
    return {
      widgetType,
      slot: 'greeting' as const,
      family: 'medium' as const,
      width: 1092,
      height: 510,
      generationSize: '1536x720'
    };
  }

  return {
    widgetType,
    slot: 'for-you' as const,
    family: 'large' as const,
    width: 1092,
    height: 1146,
    generationSize: '1152x1216'
  };
}

async function reserveHostedGeneration(key: string, widgetType: WidgetGenerationType) {
  const requested = widgetType === 'both' ? 2 : 1;
  if (!convex) {
    logEvent('error', 'hosted_generation_quota_unavailable', {
      quotaKey: key,
      requested,
      reason: 'missing_convex_url'
    });
    return {
      ok: false as const,
      result: hostedGenerationQuotaUnavailableResult()
    };
  }

  let quota: {
    ok: boolean;
    limit: number;
    used: number;
    requested: number;
    remaining: number;
    billingPeriod?: string;
    resetMonth?: string;
  };
  try {
    quota = await convex.mutation(convexFunctions.reserveHostedGenerationQuota, {
      quotaKey: key,
      requested,
      limit: hostedImageGenerationMonthlyLimit
    });
  } catch (error) {
    logError('hosted_generation_quota_unavailable', error, { quotaKey: key, requested });
    return {
      ok: false as const,
      result: hostedGenerationQuotaUnavailableResult()
    };
  }

  if (!quota.ok) {
    logEvent('warn', 'hosted_generation_quota_exceeded', {
      quotaKey: key,
      requested: quota.requested,
      used: quota.used,
      limit: quota.limit,
      billingPeriod: quota.billingPeriod ?? quota.resetMonth
    });
    return {
      ok: false as const,
      result: hostedGenerationQuotaExceededResult(quota.limit, quota.used, quota.requested)
    };
  }

  logEvent('info', 'hosted_generation_reserved', {
    quotaKey: key,
    requested: quota.requested,
    used: quota.used,
    remaining: quota.remaining,
    limit: quota.limit,
    billingPeriod: quota.billingPeriod ?? quota.resetMonth
  });
  return { ok: true as const };
}

function extractGeneratedImageBase64(responseBody: unknown) {
  const response = responseBody as {
    output?: Array<{ type?: string; result?: string | null }>;
    error?: { message?: string };
  };
  return response.output?.find((item) => item.type === 'image_generation_call' && item.result)?.result ?? null;
}

async function generateWidgetPng(
  widgetType: Exclude<WidgetGenerationType, 'both'>,
  prompt: string
): Promise<GeneratedWidgetPng> {
  if (!openaiApiKey) {
    throw new Error('OPENAI_API_KEY is not set for the MCP server.');
  }

  const target = widgetTarget(widgetType);
  const generationPrompt = buildWidgetGenerationPrompt(pulseCoreUrl, widgetType, prompt);
  const reference = buildWidgetGenerationResult(pulseCoreUrl, widgetType, prompt).referenceImages.primary;
  const shapeInstruction =
    widgetType === 'glance'
      ? 'This is a WIDE LANDSCAPE medium widget. Use a horizontal composition with text on the left and atmosphere on the right.'
      : 'This is a LARGE TALL widget. Use the full width for stacked sections; do not create a narrow centered product card or branded dashboard.';
  const response = await requestWithTimeout(
    'https://api.openai.com/v1/responses',
    {
      method: 'POST',
      headers: {
        authorization: `Bearer ${openaiApiKey}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        model: openaiResponsesModel,
        input: [
          {
            role: 'user',
            content: [
              {
                type: 'input_text',
                text: `${generationPrompt}

Generate this as a single flat widget asset now on a ${target.generationSize} canvas. It will be normalized to ${target.width}×${target.height}. ${shapeInstruction}

Do not use any product mockup framing, beige/studio background, drop shadow, iPhone frame, logo, app label, app title, or nested rounded rectangle. The whole image is the widget. Use the user's requested content.`
              }
            ]
          }
        ],
        tools: [
          {
            type: 'image_generation',
            action: 'generate',
            model: openaiImageModel,
            size: target.generationSize,
            quality: 'high',
            output_format: 'png',
            background: 'opaque'
          }
        ]
      })
    },
    imageGenerationTimeoutMs
  );

  const responseBody = await response.json().catch(async () => ({ raw: await response.text() }));
  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      error: responseBody
    };
  }

  const generatedBase64 = extractGeneratedImageBase64(responseBody);
  if (!generatedBase64) {
    return {
      ok: false,
      status: response.status,
      error: 'OpenAI response did not include an image_generation_call result.',
      response: responseBody
    };
  }

  const rawImageBuffer = Buffer.from(generatedBase64, 'base64');
  const rawMetadata = await sharp(rawImageBuffer).metadata();
  const png = await sharp(rawImageBuffer)
    .resize(target.width, target.height, { fit: 'cover', position: 'center' })
    .png()
    .toBuffer();

  return {
    ok: true,
    target,
    generatedSize: target.generationSize,
    imageBase64: png.toString('base64'),
    mimeType: 'image/png' as const,
    model: {
      responses: openaiResponsesModel,
      image: openaiImageModel
    },
    referenceImage: reference,
    rawImage: {
      width: rawMetadata.width,
      height: rawMetadata.height
    },
    finalImage: {
      width: target.width,
      height: target.height
    }
  };
}

async function uploadGeneratedWidget(
  publicUserId: string,
  writeToken: string,
  widgetType: Exclude<WidgetGenerationType, 'both'>,
  prompt: string
) {
  const generated = await generateWidgetPng(widgetType, prompt);
  if (!generated.ok) {
    return {
      ok: false,
      widgetType,
      generation: generated
    };
  }

 const upload = await forwardImageUpload(
    {
      kind: 'legacy',
      publicUserId,
      writeToken,
      slot: generated.target.slot,
      family: generated.target.family
    },
    new Blob([Buffer.from(generated.imageBase64, 'base64')], { type: generated.mimeType }),
    `${widgetType}-${generated.target.family}.png`
  );

  return {
    ok: upload.ok,
    widgetType,
    target: generated.target,
    generatedSize: generated.generatedSize,
    rawImage: generated.rawImage,
    finalImage: generated.finalImage,
    mimeType: generated.mimeType,
    referenceImage: generated.referenceImage,
    upload
  };
}

function consumeUploadTicket(ticket: string) {
  const details = uploadTickets.get(ticket);
  if (!details || details.used || details.expiresAt <= Date.now()) {
    uploadTickets.delete(ticket);
    logEvent('warn', 'upload_ticket_rejected', {
      reason: !details ? 'missing' : details.used ? 'used' : 'expired'
    });
    return null;
  }

  details.used = true;
  uploadTickets.delete(ticket);
  logEvent('info', 'upload_ticket_consumed', {
    kind: details.kind,
    publicUserId: details.publicUserId,
    widgetId: details.kind === 'widget-id' ? details.widgetId : undefined,
    slot: details.kind === 'legacy' ? details.slot : undefined,
    family: details.kind === 'legacy' ? details.family : undefined,
    encrypted: details.kind === 'widget-id' ? details.encrypted : false
  });
  return details;
}

async function forwardImageUpload(
  details: Omit<LegacyUploadTicket, 'expiresAt' | 'used'>,
  blob: Blob,
  filename: string
) {
  if (!allowedImageTypes.includes(blob.type as (typeof allowedImageTypes)[number])) {
    return {
      status: 415,
      ok: false,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'Only PNG, JPEG, and WebP images are accepted.' }),
      truncated: false
    };
  }

  if (blob.size > maxImageBytes) {
    return {
      status: 413,
      ok: false,
      contentType: 'application/json',
      body: JSON.stringify({ error: `Image must be ${maxImageBytes} bytes or smaller.` }),
      truncated: false
    };
  }

  const form = new FormData();
  form.set('image', blob, filename);

  const response = await requestWithTimeout(
    `${pulseCoreUrl}/v1/widgets/${details.publicUserId}/${details.slot}/${details.family}`,
    {
      method: 'POST',
      headers: { authorization: `Bearer ${details.writeToken}` },
      body: form
    }
  );
  return responseSummary(response);
}

async function forwardWidgetIdUpload(
  details: Omit<WidgetIdUploadTicket, 'expiresAt' | 'used'>,
  blob: Blob,
  filename: string
) {
  if (!details.encrypted && !allowedImageTypes.includes(blob.type as (typeof allowedImageTypes)[number])) {
    return {
      status: 415,
      ok: false,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'Only PNG, JPEG, and WebP images are accepted for public-readable uploads.' }),
      truncated: false
    };
  }

  if (blob.size > maxImageBytes) {
    return {
      status: 413,
      ok: false,
      contentType: 'application/json',
      body: JSON.stringify({ error: `Image must be ${maxImageBytes} bytes or smaller.` }),
      truncated: false
    };
  }

  const encryptedMetadataResult = validateWidgetUploadMetadata(details);
  if (!encryptedMetadataResult.ok) {
    return {
      status: 400,
      ok: false,
      contentType: 'application/json',
      body: JSON.stringify({ error: encryptedMetadataResult.error }),
      truncated: false
    };
  }

  const form = new FormData();
  form.set('image', blob, filename);
  const headers: Record<string, string> = { authorization: `Bearer ${details.writeToken}` };

  Object.assign(headers, encryptedUploadHeaders(details));

  const response = await requestWithTimeout(
    `${pulseCoreUrl}/v1/widget-targets/${details.publicUserId}/${encodeURIComponent(details.widgetId)}/image`,
    {
      method: 'POST',
      headers,
      body: form
    }
  );
  return responseSummary(response);
}

function createFetchMcp() {
  const fetchMcp = new McpServer({
    name: 'PulseCore Generic Fetch MCP',
    version: '0.1.0'
  });

  fetchMcp.tool(
    'http_request',
    'Authenticated generic HTTP request proxy for agents that cannot call fetch directly.',
    {
      method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD']).default('GET'),
      url: z.string().url(),
      headers: z.record(z.string()).optional(),
      body: z.string().optional(),
      timeoutMs: z.number().int().min(1000).max(30000).optional()
    },
    async ({ method, url, headers, body, timeoutMs }) => {
      const response = await requestWithTimeout(
        url,
        {
          method,
          headers,
          body: method === 'GET' || method === 'HEAD' ? undefined : body
        },
        timeoutMs
      );
      return textResult(await responseSummary(response));
    }
  );

  return fetchMcp;
}

function createWidgetMcp() {
  const widgetMcp = new McpServer({
    name: 'PulseCore Widget MCP',
    version: '0.1.0'
  });

  widgetMcp.tool('get_widget_sizes', 'Return PulseCore widget slots and required image sizes.', {}, async () => {
    const response = await requestWithTimeout(`${pulseCoreUrl}/v1/widget-sizes`);
    return textResult(await responseSummary(response));
  });

  widgetMcp.tool(
    'list_widgets',
    'List dynamic PulseCore widget targets for a user. Call this before updating a widget unless the user already gave a widgetId.',
    {
      publicUserId: z.string(),
      writeToken: z.string()
    },
    async ({ publicUserId, writeToken }) => {
      const response = await requestWithTimeout(
        `${pulseCoreUrl}/v1/users/${encodeURIComponent(publicUserId)}/widgets`,
        { headers: { authorization: `Bearer ${writeToken}` } }
      );
      return textResult(await responseSummary(response));
    }
  );

  widgetMcp.tool(
    'get_widget',
    'Look up a single dynamic widget by id: whether it exists, the exact pixel ' +
      'dimensions its image must be, its family/safety mode, and whether an image is ' +
      'currently uploaded and reachable. Call this before generating or uploading so ' +
      'you size the image correctly.',
    {
      publicUserId: z.string(),
      writeToken: z.string(),
      widgetId: z.string()
    },
    async ({ publicUserId, writeToken, widgetId }) => {
      const wanted = normalizeWidgetId(widgetId);

      // The server has no single-widget GET, so list the user's targets and
      // match by normalized id. This is the read path agents use instead of HTTP.
      const listResponse = await requestWithTimeout(
        `${pulseCoreUrl}/v1/users/${encodeURIComponent(publicUserId)}/widgets`,
        { headers: { authorization: `Bearer ${writeToken}` } }
      );
      if (!listResponse.ok) {
        return textResult({
          ok: false,
          exists: false,
          status: listResponse.status,
          error: 'Could not list widgets (check publicUserId/writeToken).'
        });
      }

      const payload = (await listResponse.json()) as {
        widgets?: Array<{
          widgetId: string;
          displayName?: string;
          family?: WidgetFamily;
          securityMode?: string;
          generationPreference?: string;
          archivedAt?: number;
        }>;
      };
      const match = (payload.widgets ?? []).find(
        (widget) => normalizeWidgetId(widget.widgetId) === wanted
      );

      if (!match) {
        return textResult({
          ok: true,
          exists: false,
          widgetId: wanted,
          availableWidgetIds: (payload.widgets ?? []).map((widget) => widget.widgetId),
          hint: 'No widget with that id. Use list_widgets to see existing ids, or create_widget to make it.'
        });
      }

      const family = (match.family ?? 'medium') as WidgetFamily;
      const size = widgetSizes[family];

      // Check whether an image is actually uploaded/reachable for this target.
      const imageResponse = await requestWithTimeout(
        `${pulseCoreUrl}/v1/widget-targets/${encodeURIComponent(publicUserId)}/${encodeURIComponent(
          match.widgetId
        )}/image`,
        { redirect: 'follow' }
      ).catch(() => null);

      return textResult({
        ok: true,
        exists: true,
        widgetId: match.widgetId,
        displayName: match.displayName,
        family,
        requiredImageSize: size,
        requiredImageSizePx: `${size.width}x${size.height}`,
        securityMode: match.securityMode,
        generationPreference: match.generationPreference,
        archived: Boolean(match.archivedAt),
        imageUploaded: Boolean(imageResponse?.ok),
        imageStatus: imageResponse?.status ?? null,
        imageContentType: imageResponse?.headers.get('content-type') ?? null
      });
    }
  );

  widgetMcp.tool(
    'create_widget',
    'Create a named dynamic widget target such as fitness, calendar, sleep, or daily-brief.',
    {
      publicUserId: z.string(),
      writeToken: z.string(),
      displayName: z.string().min(1).max(80),
      widgetId: z.string().max(80).optional(),
      family: z.enum(widgetFamilies).default('medium'),
      securityMode: z.enum(['encrypted', 'public-readable']).default('encrypted'),
      generationPreference: z
        .enum(['template', 'code-screenshot', 'direct-image', 'hosted-image'])
        .default('template')
    },
    async ({ publicUserId, writeToken, ...body }) => {
      const response = await requestWithTimeout(
        `${pulseCoreUrl}/v1/users/${encodeURIComponent(publicUserId)}/widgets`,
        {
          method: 'POST',
          headers: {
            authorization: `Bearer ${writeToken}`,
            'content-type': 'application/json'
          },
          body: JSON.stringify(body)
        }
      );
      return textResult(await responseSummary(response));
    }
  );

  widgetMcp.tool(
    'update_widget_settings',
    'Update a dynamic widget target display name, family, safety mode, or generation preference.',
    {
      publicUserId: z.string(),
      writeToken: z.string(),
      widgetId: z.string(),
      displayName: z.string().min(1).max(80).optional(),
      family: z.enum(widgetFamilies).optional(),
      securityMode: z.enum(['encrypted', 'public-readable']).optional(),
      generationPreference: z.enum(['template', 'code-screenshot', 'direct-image', 'hosted-image']).optional()
    },
    async ({ publicUserId, writeToken, widgetId, ...body }) => {
      const response = await requestWithTimeout(
        `${pulseCoreUrl}/v1/users/${encodeURIComponent(publicUserId)}/widgets/${encodeURIComponent(widgetId)}`,
        {
          method: 'PATCH',
          headers: {
            authorization: `Bearer ${writeToken}`,
            'content-type': 'application/json'
          },
          body: JSON.stringify(body)
        }
      );
      return textResult(await responseSummary(response));
    }
  );

  widgetMcp.tool(
    'delete_widget',
    'Archive/delete a dynamic widget target so agents no longer update it.',
    {
      publicUserId: z.string(),
      writeToken: z.string(),
      widgetId: z.string()
    },
    async ({ publicUserId, writeToken, widgetId }) => {
      const response = await requestWithTimeout(
        `${pulseCoreUrl}/v1/users/${encodeURIComponent(publicUserId)}/widgets/${encodeURIComponent(widgetId)}`,
        {
          method: 'DELETE',
          headers: { authorization: `Bearer ${writeToken}` }
        }
      );
      return textResult(await responseSummary(response));
    }
  );

  widgetMcp.tool(
    'upload_widget_image',
    'Upload a PNG/JPEG/WebP or encrypted widget blob to a dynamic widgetId target. Prefer create_widget_upload for large files.',
    {
      publicUserId: z.string(),
      writeToken: z.string(),
      widgetId: z.string(),
      imageBase64: z.string(),
      mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp', 'application/octet-stream']).default('image/png'),
      filename: z.string().default('widget.png'),
      encrypted: z.boolean().default(false),
      encryptionScheme: z.string().optional(),
      keyId: z.string().optional(),
      nonce: z.string().optional(),
      contentSha256: z.string().optional()
    },
    async ({ publicUserId, writeToken, widgetId, imageBase64, mimeType, filename, ...metadata }) => {
      const bytes = Uint8Array.from(Buffer.from(imageBase64, 'base64'));
      const upload = await forwardWidgetIdUpload(
        { kind: 'widget-id', publicUserId, writeToken, widgetId, ...metadata },
        new Blob([bytes], { type: mimeType }),
        filename
      );
      return textResult(upload);
    }
  );

  widgetMcp.tool(
    'create_widget_upload',
    'Create a short-lived direct upload URL for raw bytes targeting a dynamic widgetId.',
    {
      publicUserId: z.string(),
      writeToken: z.string(),
      widgetId: z.string(),
      encrypted: z.boolean().default(false),
      encryptionScheme: z.string().optional(),
      keyId: z.string().optional(),
      nonce: z.string().optional(),
      contentSha256: z.string().optional()
    },
    async ({ publicUserId, writeToken, widgetId, ...metadata }) => {
      const ticket = createUploadTicket({ kind: 'widget-id', publicUserId, writeToken, widgetId, ...metadata });
      const base = publicMcpUrl();

      return textResult({
        uploadUrl: `${base}/widget/upload/${ticket}`,
        method: 'POST',
        body: 'raw image bytes or encrypted bytes',
        requiredHeader: metadata.encrypted
          ? 'Content-Type: application/octet-stream'
          : 'Content-Type: image/png, image/jpeg, or image/webp',
        acceptedMimeTypes: metadata.encrypted ? ['application/octet-stream'] : allowedImageTypes,
        maxBytes: maxImageBytes,
        expiresAt: new Date(Date.now() + uploadTicketTtlMs).toISOString(),
        verifyAfterUpload: `${pulseCoreUrl}/v1/widget-targets/${publicUserId}/${widgetId}/image`,
        curlExample: `curl -X POST "${base}/widget/upload/${ticket}" -H "Content-Type: ${
          metadata.encrypted ? 'application/octet-stream' : 'image/png'
        }" --data-binary "@widget.${metadata.encrypted ? 'bin' : 'png'}"`
      });
    }
  );

  widgetMcp.tool(
    'upload_widget_image_from_url',
    'Fetch an image URL server-side and upload it to a dynamic widgetId target.',
    {
      publicUserId: z.string(),
      writeToken: z.string(),
      widgetId: z.string(),
      imageUrl: z.string().url(),
      filename: z.string().default('widget.png')
    },
    async ({ publicUserId, writeToken, widgetId, imageUrl, filename }) => {
      const imageResponse = await requestWithTimeout(imageUrl);
      if (!imageResponse.ok) {
        return textResult({
          status: imageResponse.status,
          ok: false,
          error: 'Could not fetch imageUrl.'
        });
      }

      const contentType = imageResponse.headers.get('content-type') ?? 'application/octet-stream';
      const bytes = await imageResponse.arrayBuffer();
      const upload = await forwardWidgetIdUpload(
        { kind: 'widget-id', publicUserId, writeToken, widgetId, encrypted: false },
        new Blob([bytes], { type: contentType }),
        filename
      );
      return textResult(upload);
    }
  );

  widgetMcp.tool(
    'verify_widget_image',
    'Verify a dynamic widgetId image endpoint. A finalStatus of 200 means the image or encrypted blob is reachable.',
    {
      publicUserId: z.string(),
      widgetId: z.string()
    },
    async ({ publicUserId, widgetId }) => {
      const response = await requestWithTimeout(
        `${pulseCoreUrl}/v1/widget-targets/${encodeURIComponent(publicUserId)}/${encodeURIComponent(widgetId)}/image`,
        { redirect: 'follow' }
      );
      return textResult({
        finalStatus: response.status,
        ok: response.ok,
        contentType: response.headers.get('content-type'),
        encrypted: response.headers.get('x-postcore-encrypted') === '1',
        widgetId: response.headers.get('x-postcore-widget-id') ?? widgetId,
        family: response.headers.get('x-postcore-family'),
        finalUrl: response.url
      });
    }
  );

  widgetMcp.tool(
    'render_template_widget',
    'Render a fast, cheap, exact-size widget PNG from structured content. Use this before hosted image generation.',
    {
      family: z.enum(widgetFamilies).default('medium'),
      template: z.enum(templateNames).default('headline'),
      title: z.string().min(1).max(120),
      subtitle: z.string().max(180).optional(),
      accent: z.string().max(40).optional(),
      items: z.array(z.string().min(1).max(120)).max(6).optional(),
      metricValue: z.string().max(32).optional(),
      metricLabel: z.string().max(80).optional()
    },
    async (input) => {
      const png = await renderTemplateWidget(input);
      const imageBase64 = png.toString('base64');
      return imageResult(
        {
          ok: true,
          family: input.family,
          template: input.template,
          mimeType: 'image/png',
          byteSize: png.byteLength,
          imageBase64
        },
        imageBase64
      );
    }
  );

  widgetMcp.tool(
    'render_and_upload_template_widget',
    'Render a fast template widget and upload it to a dynamic widgetId target in one call.',
    {
      publicUserId: z.string(),
      writeToken: z.string(),
      widgetId: z.string(),
      family: z.enum(widgetFamilies).default('medium'),
      template: z.enum(templateNames).default('headline'),
      title: z.string().min(1).max(120),
      subtitle: z.string().max(180).optional(),
      accent: z.string().max(40).optional(),
      items: z.array(z.string().min(1).max(120)).max(6).optional(),
      metricValue: z.string().max(32).optional(),
      metricLabel: z.string().max(80).optional()
    },
    async ({ publicUserId, writeToken, widgetId, ...templateInput }) => {
      const png = await renderTemplateWidget(templateInput);
      const upload = await forwardWidgetIdUpload(
        {
          kind: 'widget-id',
          publicUserId,
          writeToken,
          widgetId,
          encrypted: false
        },
        new Blob([new Uint8Array(png)], { type: 'image/png' }),
        `${widgetId}-${templateInput.family}.png`
      );

      return textResult({
        ok: upload.ok,
        widgetId,
        family: templateInput.family,
        template: templateInput.template,
        byteSize: png.byteLength,
        upload
      });
    }
  );

  widgetMcp.tool(
  'generate_widget_image',
  'Generate PulseCore widget PNG image(s) from a user content/design request and widget type, using OpenAI plus the hosted reference image and skill guidelines.',
  {
    prompt: z
      .string()
      .min(1)
      .describe('The user request describing the data/content and slight design direction for the widget.'),
    widgetType: z
      .enum(['glance', 'briefing', 'both'])
      .default('both')
      .describe('Which widget image to generate: Glance medium, Briefing large, or both.')
  },
  async ({ prompt, widgetType }) => {
    if (!hostedImageGenerationEnabled) {
      return textResult(hostedGenerationDisabledResult());
    }
    const quota = await reserveHostedGeneration('preview', widgetType);
    if (!quota.ok) {
      return textResult(quota.result);
    }

    if (widgetType !== 'both') {
      const result = await generateWidgetPng(widgetType, prompt);
      if (!result.ok) {
        return textResult(result);
      }

      return imageResult(
        {
          ok: true,
          widgetType,
          target: result.target,
          generatedSize: result.generatedSize,
          mimeType: result.mimeType,
          model: result.model,
          referenceImage: result.referenceImage,
          rawImage: result.rawImage,
          finalImage: result.finalImage,
          imageBase64: result.imageBase64
        },
        result.imageBase64
      );
    }

    const [glance, briefing] = await Promise.all([
      generateWidgetPng('glance', prompt),
      generateWidgetPng('briefing', prompt)
    ]);

    const payload = {
      ok: glance.ok && briefing.ok,
      glance,
      briefing
    };

    const images: Array<{ data: string; mimeType: 'image/png' }> = [];
    if (glance.ok) {
      images.push({ data: glance.imageBase64, mimeType: glance.mimeType });
    }
    if (briefing.ok) {
      images.push({ data: briefing.imageBase64, mimeType: briefing.mimeType });
    }

    return images.length > 0 ? imagesResult(payload, images) : textResult(payload);
  }
  );

  widgetMcp.tool(
  'generate_and_upload_widget_image',
  'Generate PulseCore widget PNG image(s) and upload them to the correct PulseCore widget slot/family in one call.',
  {
    publicUserId: z.string(),
    writeToken: z.string(),
    prompt: z
      .string()
      .min(1)
      .describe('The user request describing the data/content and slight design direction for the widget.'),
    widgetType: z
      .enum(['glance', 'briefing', 'both'])
      .default('both')
      .describe('Which widget image to generate and upload: Glance medium, Briefing large, or both.')
  },
  async ({ publicUserId, writeToken, prompt, widgetType }) => {
    if (!hostedImageGenerationEnabled) {
      return textResult(hostedGenerationDisabledResult());
    }
    const quota = await reserveHostedGeneration(publicUserId, widgetType);
    if (!quota.ok) {
      return textResult(quota.result);
    }

    if (widgetType !== 'both') {
      return textResult(await uploadGeneratedWidget(publicUserId, writeToken, widgetType, prompt));
    }

    const [glance, briefing] = await Promise.all([
      uploadGeneratedWidget(publicUserId, writeToken, 'glance', prompt),
      uploadGeneratedWidget(publicUserId, writeToken, 'briefing', prompt)
    ]);

    return textResult({
      ok: glance.ok && briefing.ok,
      glance,
      briefing
    });
  }
  );


  return widgetMcp;
}

async function handleMcp(createServer: () => McpServer, req: ExpressRequest, res: ExpressResponse) {
  const server = createServer();
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true
  });
  res.on('close', () => {
    transport.close();
    void server.close();
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    logError('mcp_request_failed', error, { path: req.path });
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: '2.0',
        id: req.body?.id ?? null,
        error: {
          code: -32603,
          message: error instanceof Error ? error.message : 'Internal MCP server error'
        }
      });
    }
  } finally {
    transport.close();
    await server.close();
  }
}

const app = express();
app.set('trust proxy', true);
app.use(cors({ origin: '*', exposedHeaders: ['Mcp-Session-Id', 'x-ratelimit-remaining', 'x-ratelimit-reset'] }));
app.use('/fetch/mcp', express.json({ limit: '25mb' }));
app.use('/widget/mcp', express.json({ limit: '25mb' }));
app.use('/widget/upload', express.raw({ type: [...allowedRawUploadTypes], limit: maxImageBytes }));
app.use('/widget/upload', express.urlencoded({ extended: false, limit: '1mb' }));

app.get('/ready', (_req, res) => {
  res.json({
    ok: true,
    service: 'mcp',
    release,
    pulseCoreUrl,
    dependencies: {
      api: 'not_checked'
    },
    hostedImageGenerationEnabled
  });
});

app.get('/health', async (_req, res) => {
  try {
    const response = await requestWithTimeout(`${pulseCoreUrl}/health`, {}, 5000);
    if (!response.ok) {
      res.status(503).json({
        ok: false,
        service: 'mcp',
        release,
        pulseCoreUrl,
        dependencies: {
          api: false
        },
        apiStatus: response.status
      });
      return;
    }

    res.json({
      ok: true,
      service: 'mcp',
      release,
      pulseCoreUrl,
      dependencies: {
        api: true
      },
      hostedImageGenerationEnabled
    });
  } catch (error) {
    logError('health_check_failed', error, { pulseCoreUrl });
    res.status(503).json({
      ok: false,
      service: 'mcp',
      release,
      pulseCoreUrl,
      dependencies: {
        api: false
      },
      error: error instanceof Error ? error.message : 'API health check failed.'
    });
  }
});

app.post('/fetch/mcp', auth(fetchMcpToken, 'fetch'), (req, res) => {
  void handleMcp(createFetchMcp, req, res);
});

app.post('/widget/mcp', auth(widgetMcpToken, 'widget'), (req, res) => {
  void handleMcp(createWidgetMcp, req, res);
});

app.post('/widget/upload/:ticket', async (req, res) => {
  const ticket = consumeUploadTicket(req.params.ticket);
  if (!ticket) {
    res.status(404).json({ error: 'Upload ticket is invalid, expired, or already used.' });
    return;
  }

  const contentType = req.header('content-type') ?? '';
  const ticketAllowsOctetStream = ticket.kind === 'widget-id' && ticket.encrypted;
  const allowedTypes = allowedUploadTypesForTicket(ticket);

  if (!allowedTypes.some((mimeType) => contentType.startsWith(mimeType))) {
    logEvent('warn', 'direct_upload_rejected', {
      reason: 'unsupported_content_type',
      kind: ticket.kind,
      publicUserId: ticket.publicUserId,
      widgetId: ticket.kind === 'widget-id' ? ticket.widgetId : undefined,
      slot: ticket.kind === 'legacy' ? ticket.slot : undefined,
      family: ticket.kind === 'legacy' ? ticket.family : undefined,
      contentType
    });
    res.status(415).json({
      error: ticketAllowsOctetStream
        ? 'Direct encrypted upload expects application/octet-stream or image bytes.'
        : 'Direct upload expects raw PNG, JPEG, or WebP bytes.',
      hint: ticketAllowsOctetStream
        ? 'Send Content-Type: application/octet-stream with encrypted bytes, or an image MIME type for unencrypted bytes.'
        : 'Send Content-Type: image/png, image/jpeg, or image/webp with the image bytes as the request body.'
    });
    return;
  }

  const body = req.body;
  if (!Buffer.isBuffer(body) || body.length === 0) {
    logEvent('warn', 'direct_upload_rejected', {
      reason: 'empty_body',
      kind: ticket.kind,
      publicUserId: ticket.publicUserId,
      widgetId: ticket.kind === 'widget-id' ? ticket.widgetId : undefined,
      slot: ticket.kind === 'legacy' ? ticket.slot : undefined,
      family: ticket.kind === 'legacy' ? ticket.family : undefined
    });
    res.status(400).json({ error: 'Missing image bytes in request body.' });
    return;
  }

  const cleanContentType = contentType.split(';')[0] ?? 'application/octet-stream';
  const filename = `widget.${cleanContentType.includes('jpeg') ? 'jpg' : cleanContentType.split('/')[1] ?? 'png'}`;
  const blob = new Blob([new Uint8Array(body)], { type: cleanContentType });
  const upload =
    ticket.kind === 'legacy'
      ? await forwardImageUpload(ticket, blob, filename)
      : await forwardWidgetIdUpload(ticket, blob, filename);
  logEvent(upload.ok ? 'info' : 'warn', 'direct_upload_forwarded', {
    kind: ticket.kind,
    publicUserId: ticket.publicUserId,
    widgetId: ticket.kind === 'widget-id' ? ticket.widgetId : undefined,
    slot: ticket.kind === 'legacy' ? ticket.slot : undefined,
    family: ticket.kind === 'legacy' ? ticket.family : undefined,
    encrypted: ticket.kind === 'widget-id' ? ticket.encrypted : false,
    status: upload.status,
    ok: upload.ok,
    contentType: upload.contentType
  });
  res.status(upload.status).type(upload.contentType || 'application/json').send(upload.body);
});

app.listen(port, host, () => {
  console.log(`PulseCore MCP server listening on ${host}:${port}`);
  console.log(`Fetch MCP: /fetch/mcp`);
  console.log(`Widget MCP: /widget/mcp`);
  console.log(`PulseCore API: ${pulseCoreUrl}`);
});
