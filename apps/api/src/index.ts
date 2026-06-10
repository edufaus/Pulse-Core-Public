import { randomBytes } from 'node:crypto';
import { createClerkClient, verifyToken } from '@clerk/backend';
import { ConvexHttpClient } from 'convex/browser';
import { makeFunctionReference } from 'convex/server';
import { Elysia, t } from 'elysia';
import {
  defaultMaxActiveWidgets,
  generationPreferences,
  parseWidgetId,
  securityModes,
  validateEncryptedUploadMetadata
} from '@pulsecore/contracts/widgets';
import { runtimeRelease } from '@pulsecore/contracts/release';
import {
  getEnv,
  maxRequestBodyBytes,
  maxUploadBytes,
  widgetFamilies,
  widgetSizes,
  widgetSlots,
  type WidgetFamily,
  type WidgetSlot
} from './config';
import {
  buildAgentPrompt,
  buildOneTimeAgentPrompt,
  buildSkillDownloadCommand
} from '@pulsecore/agent-skill/prompts';
import { checkRateLimit } from './rate-limit';
import { resolvePublicAppUrl, serverInfo } from './network';
import { preparePublicWidgetUpload } from './upload-image';
import { isLocalStorageUrl, shouldProxyWidgetImage, widgetImageHeaders } from './widget-image-response';
import { logError, logEvent } from './logger';

const port = Number(Bun.env.PORT ?? 3001);
const hostname = Bun.env.HOST ?? '0.0.0.0';
const rateLimitPerHour = Number(Bun.env.DEFAULT_RATE_LIMIT_PER_HOUR ?? 24);
const maxActiveWidgetsPerUser = Number(Bun.env.MAX_ACTIVE_WIDGETS_PER_USER ?? defaultMaxActiveWidgets);
const release = runtimeRelease(Bun.env.PULSECORE_RELEASE ?? Bun.env.RAILWAY_GIT_COMMIT_SHA);
const convex = new ConvexHttpClient(getEnv('CONVEX_URL'));

// Clerk identity verification. The API is the only thing that mints/owns user
// records, and it does so strictly from a cryptographically verified Clerk
// session — never from a client-supplied email or id.
const clerkSecretKey = Bun.env.CLERK_SECRET_KEY;
const clerkPublishableKey =
  Bun.env.CLERK_PUBLISHABLE_KEY ?? Bun.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY;
const clerkClient = clerkSecretKey
  ? createClerkClient({ secretKey: clerkSecretKey, publishableKey: clerkPublishableKey })
  : null;

async function verifyClerkUser(
  request: Request
): Promise<{ clerkUserId: string; email?: string } | { error: string }> {
  if (!clerkSecretKey) return { error: 'clerk-not-configured' };

  // Verify the Bearer session JWT directly. This is the correct networkless
  // path for native/mobile clients that send a token (not web cookies), and it
  // avoids the dev-browser handshake that authenticateRequest requires.
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) {
    return { error: 'no-token' };
  }

  try {
    const claims = await verifyToken(token, { secretKey: clerkSecretKey });
    const clerkUserId = typeof claims.sub === 'string' ? claims.sub : null;
    if (!clerkUserId) {
      return { error: 'missing-user-id' };
    }

    let email =
      typeof (claims as { email?: unknown }).email === 'string'
        ? ((claims as { email?: string }).email as string)
        : undefined;
    if (!email && clerkClient) {
      const user = await clerkClient.users.getUser(clerkUserId).catch(() => null);
      email = user?.emailAddresses.find((e) => e.id === user.primaryEmailAddressId)?.emailAddress;
    }

    return { clerkUserId, email };
  } catch (err) {
    logError('clerk_session_verify_failed', err);
    return { error: 'invalid-session-token' };
  }
}

function requestFromHeaders(headers: Record<string, string | undefined>) {
  const cleanHeaders = new Headers();
  for (const [key, value] of Object.entries(headers)) {
    if (value !== undefined) {
      cleanHeaders.set(key, value);
    }
  }
  return new Request('https://pulsecore.local', { headers: cleanHeaders });
}
const convexFunctions = {
  getUserByEmail: makeFunctionReference<
    'query',
    { email: string },
    { publicUserId: string } | null
  >('widgets:getUserByEmail'),
  getUserByPublicUserId: makeFunctionReference<
    'query',
    { publicUserId: string },
    { publicUserId: string } | null
  >('widgets:getUserByPublicUserId'),
  getUserByClerkUserId: makeFunctionReference<
    'query',
    { clerkUserId: string },
    { publicUserId: string } | null
  >('widgets:getUserByClerkUserId'),
  ensureUserForClerk: makeFunctionReference<
    'mutation',
    {
      clerkUserId: string;
      email?: string;
      publicUserId: string;
      writeTokenHash: string;
      rotateWriteToken?: boolean;
    },
    { publicUserId: string; reused: boolean; rotated: boolean }
  >('widgets:ensureUserForClerk'),
  getWidgetUploadStatus: makeFunctionReference<
    'query',
    { publicUserId: string },
    { glance: boolean; briefing: boolean }
  >('widgets:getWidgetUploadStatus'),
  listWidgets: makeFunctionReference<
    'query',
    { publicUserId: string; includeArchived?: boolean },
    Array<{
      publicUserId: string;
      widgetId: string;
      displayName: string;
      family: WidgetFamily;
      securityMode: 'encrypted' | 'public-readable';
      generationPreference: 'template' | 'code-screenshot' | 'direct-image' | 'hosted-image';
      createdAt: number;
      updatedAt: number;
      archivedAt?: number;
    }>
  >('widgets:listWidgets'),
  getWidgetById: makeFunctionReference<
    'query',
    { publicUserId: string; widgetId: string },
    | {
        publicUserId: string;
        widgetId: string;
        displayName: string;
        family: WidgetFamily;
        securityMode: 'encrypted' | 'public-readable';
        generationPreference: 'template' | 'code-screenshot' | 'direct-image' | 'hosted-image';
        createdAt: number;
        updatedAt: number;
        archivedAt?: number;
      }
    | null
  >('widgets:getWidgetById'),
  createWidget: makeFunctionReference<
    'mutation',
    {
      publicUserId: string;
      widgetId: string;
      displayName: string;
      family: WidgetFamily;
      securityMode: 'encrypted' | 'public-readable';
      generationPreference: 'template' | 'code-screenshot' | 'direct-image' | 'hosted-image';
    },
    { widgetId: string; reusedArchived: boolean }
  >('widgets:createWidget'),
  updateWidgetSettings: makeFunctionReference<
    'mutation',
    {
      publicUserId: string;
      widgetId: string;
      displayName?: string;
      family?: WidgetFamily;
      securityMode?: 'encrypted' | 'public-readable';
      generationPreference?: 'template' | 'code-screenshot' | 'direct-image' | 'hosted-image';
    },
    { widgetId: string }
  >('widgets:updateWidgetSettings'),
  archiveWidget: makeFunctionReference<
    'mutation',
    { publicUserId: string; widgetId: string },
    { widgetId: string; archived: boolean }
  >('widgets:archiveWidget'),
  deleteUserData: makeFunctionReference<
    'mutation',
    { publicUserId: string },
    { deletedUsers: number; deletedWidgets: number; deletedImages: number }
  >('widgets:deleteUserData'),
  verifyWriteToken: makeFunctionReference<
    'query',
    { publicUserId: string; writeTokenHash: string },
    boolean
  >('widgets:verifyWriteToken'),
  generateUploadUrl: makeFunctionReference<'mutation', Record<string, never>, string>(
    'widgets:generateUploadUrl'
  ),
  recordWidgetUpload: makeFunctionReference<
    'mutation',
    {
      publicUserId: string;
      slot: WidgetSlot;
      family: WidgetFamily;
      storageId: string;
      byteSize: number;
      mimeType: string;
    },
    void
  >('widgets:recordWidgetUpload'),
  recordWidgetUploadV2: makeFunctionReference<
    'mutation',
    {
      publicUserId: string;
      widgetId: string;
      family: WidgetFamily;
      storageId: string;
      byteSize: number;
      mimeType: string;
      encrypted: boolean;
      encryptionScheme?: string;
      keyId?: string;
      nonce?: string;
      contentSha256?: string;
    },
    void
  >('widgets:recordWidgetUploadV2'),
  getWidgetImageUrl: makeFunctionReference<
    'query',
    { publicUserId: string; slot: WidgetSlot; family: WidgetFamily },
    string | null
  >('widgets:getWidgetImageUrl'),
  getWidgetImageUrlV2: makeFunctionReference<
    'query',
    { publicUserId: string; widgetId: string },
    | {
        imageUrl: string | null;
        family: WidgetFamily;
        encrypted: boolean;
        encryptionScheme?: string;
        keyId?: string;
        nonce?: string;
        contentSha256?: string;
        byteSize: number;
        mimeType: string;
        version: number;
        createdAt: number;
      }
    | null
  >('widgets:getWidgetImageUrlV2')
};

function randomId(prefix: string) {
  return `${prefix}_${randomBytes(24).toString('base64url')}`;
}

async function hashToken(token: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Buffer.from(digest).toString('hex');
}

function isWidgetSlot(slot: string): slot is WidgetSlot {
  return widgetSlots.includes(slot as WidgetSlot);
}

function isWidgetFamily(family: string): family is WidgetFamily {
  return widgetFamilies.includes(family as WidgetFamily);
}

function isSecurityMode(mode: string): mode is 'encrypted' | 'public-readable' {
  return securityModes.includes(mode as 'encrypted' | 'public-readable');
}

function isGenerationPreference(
  preference: string
): preference is 'template' | 'code-screenshot' | 'direct-image' | 'hosted-image' {
  return generationPreferences.includes(
    preference as 'template' | 'code-screenshot' | 'direct-image' | 'hosted-image'
  );
}

function stableImageUrl(
  publicBase: string,
  publicUserId: string,
  slot: WidgetSlot,
  family: WidgetFamily
) {
  return `${publicBase}/v1/widgets/${publicUserId}/${slot}/${family}/image`;
}

function urlsFor(publicBase: string, publicUserId: string) {
  return Object.fromEntries(
    widgetSlots.map((slot) => [
      slot,
      Object.fromEntries(
        widgetFamilies.map((family) => [
          family,
          stableImageUrl(publicBase, publicUserId, slot, family)
        ])
      )
    ])
  );
}

function stableWidgetImageUrl(publicBase: string, publicUserId: string, widgetId: string) {
  return `${publicBase}/v1/widget-targets/${publicUserId}/${widgetId}/image`;
}

async function serveWidgetImageV2({
  params,
  set,
  request
}: {
  params: { publicUserId: string; widgetId: string };
  set: {
    status?: number;
    headers: Record<string, string | number>;
  };
  request: Request;
}) {
  const parsed = parseWidgetId(params.widgetId);
  if (!parsed.ok || parsed.widgetId !== params.widgetId) {
    set.status = 404;
    return 'Unknown widget ID.';
  }

  const image = await convex.query(convexFunctions.getWidgetImageUrlV2, {
    publicUserId: params.publicUserId,
    widgetId: params.widgetId
  });

  if (!image?.imageUrl) {
    set.status = 404;
    return 'No widget image has been uploaded yet.';
  }

  Object.assign(set.headers, widgetImageHeaders({ widgetId: params.widgetId, image }));

  if (shouldProxyWidgetImage(image)) {
    const storageResponse = await fetch(image.imageUrl);
    if (!storageResponse.ok) {
      set.status = 502;
      return 'Widget image storage is unavailable.';
    }

    set.headers['content-type'] = image.encrypted
      ? 'application/octet-stream'
      : (storageResponse.headers.get('content-type') ?? image.mimeType);

    if (request.method === 'HEAD') {
      set.status = 200;
      return null;
    }

    return storageResponse.arrayBuffer();
  }

  set.status = 302;
  set.headers.location = image.imageUrl;

  if (request.method === 'HEAD') {
    return null;
  }

  return null;
}

async function serveWidgetImage({
  params,
  set,
  request
}: {
  params: { publicUserId: string; slot: string; family: string };
  set: {
    status?: number;
    headers: Record<string, string | number>;
  };
  request: Request;
}) {
  if (!isWidgetSlot(params.slot) || !isWidgetFamily(params.family)) {
    set.status = 404;
    return 'Unknown widget slot or family.';
  }

  const imageUrl = await convex.query(convexFunctions.getWidgetImageUrl, {
    publicUserId: params.publicUserId,
    slot: params.slot,
    family: params.family
  });

  if (!imageUrl) {
    set.status = 404;
    return 'No widget image has been uploaded yet.';
  }

  set.headers['cache-control'] = 'no-store';

  if (isLocalStorageUrl(imageUrl)) {
    const storageResponse = await fetch(imageUrl);
    if (!storageResponse.ok) {
      set.status = 502;
      return 'Widget image storage is unavailable.';
    }

    const contentType = storageResponse.headers.get('content-type') ?? 'image/png';
    set.headers['content-type'] = contentType;

    if (request.method === 'HEAD') {
      set.status = 200;
      return null;
    }

    return storageResponse.arrayBuffer();
  }

  set.status = 302;
  set.headers.location = imageUrl;

  if (request.method === 'HEAD') {
    return null;
  }

  return null;
}

async function requireWriteToken(publicUserId: string, writeToken: string | undefined) {
  if (!writeToken) {
    return false;
  }

  return convex.query(convexFunctions.verifyWriteToken, {
    publicUserId,
    writeTokenHash: await hashToken(writeToken)
  });
}

// Authorizes a request for a specific user's data. Accepts either:
//  - a verified Clerk session whose account owns this publicUserId (the app), or
//  - a valid write token bound to this publicUserId (the owner's agent).
// Either way, access is strictly scoped to the owner of the path's publicUserId.
async function requireRouteWriteToken({
  headers,
  params,
  set
}: {
  headers: Record<string, string | undefined>;
  params: { publicUserId: string };
  set: { status?: unknown };
}) {
  const identity = await verifyClerkUser(requestFromHeaders(headers));
  if (!('error' in identity)) {
    const user = await convex.query(convexFunctions.getUserByClerkUserId, {
      clerkUserId: identity.clerkUserId
    });
    if (user && user.publicUserId === params.publicUserId) {
      return true;
    }
    set.status = 403;
    return false;
  }

  const writeToken = headers.authorization?.replace(/^Bearer\s+/i, '');
  const authorized = await requireWriteToken(params.publicUserId, writeToken);
  if (!authorized) {
    set.status = 401;
    return false;
  }

  return true;
}

const skillText = await Bun.file(new URL('../../../packages/agent-skill/SKILL.md', import.meta.url)).text();
const skillAssetDir = new URL('../../../packages/agent-skill/', import.meta.url);
const skillExampleAssets = {
  'example.png': new URL('example.png', skillAssetDir),
  'example-glance-medium.png': new URL('example-glance-medium.png', skillAssetDir),
  'example-briefing-large.png': new URL('example-briefing-large.png', skillAssetDir)
} as const;

const app = new Elysia({
  serve: {
    maxRequestBodySize: maxRequestBodyBytes
  }
})
  .get('/ready', () => ({
    ok: true,
    service: 'api',
    release,
    dependencies: {
      convex: 'not_checked'
    }
  }))
  .get('/health', async ({ set }) => {
    try {
      await convex.query(convexFunctions.getUserByPublicUserId, {
        publicUserId: '__healthcheck__'
      });
      return {
        ok: true,
        service: 'api',
        release,
        dependencies: {
          convex: true
        }
      };
    } catch (err) {
      set.status = 503;
      logError('health_check_failed', err);
      return {
        ok: false,
        service: 'api',
        release,
        dependencies: {
          convex: false
        },
        error: err instanceof Error ? err.message : 'Convex health check failed.'
      };
    }
  })
  .get('/v1/info', ({ request }) => serverInfo(port, request))
  .get('/v1/widget-sizes', () => ({ sizes: widgetSizes, slots: widgetSlots }))
  .get('/skills/pulse-widget-agent.md', ({ set }) => {
    set.headers['content-type'] = 'text/markdown; charset=utf-8';
    return skillText;
  })
  .head('/skills/pulse-widget-agent.md', ({ set }) => {
    set.headers['content-type'] = 'text/markdown; charset=utf-8';
    return null;
  })
  .get('/skills/example.png', ({ set }) => {
    set.headers['content-type'] = 'image/png';
    return Bun.file(skillExampleAssets['example.png']);
  })
  .head('/skills/example.png', ({ set }) => {
    set.headers['content-type'] = 'image/png';
    return null;
  })
  .get('/skills/example-glance-medium.png', ({ set }) => {
    set.headers['content-type'] = 'image/png';
    return Bun.file(skillExampleAssets['example-glance-medium.png']);
  })
  .head('/skills/example-glance-medium.png', ({ set }) => {
    set.headers['content-type'] = 'image/png';
    return null;
  })
  .get('/skills/example-briefing-large.png', ({ set }) => {
    set.headers['content-type'] = 'image/png';
    return Bun.file(skillExampleAssets['example-briefing-large.png']);
  })
  .head('/skills/example-briefing-large.png', ({ set }) => {
    set.headers['content-type'] = 'image/png';
    return null;
  })
  .post(
    '/v1/users/register',
    async ({ body, headers, request, set }) => {
      // Identity comes ONLY from a verified Clerk session. A client can never
      // claim another user's account by sending an email or id.
      const identity = await verifyClerkUser(request);
      if ('error' in identity) {
        set.status = 401;
        logEvent('warn', 'auth_failed', {
          route: 'register_user',
          reason: identity.error
        });
        return { error: 'Sign in required.' };
      }

      const ip = headers['x-forwarded-for'] ?? request.headers.get('x-real-ip') ?? 'local';
      const rate = checkRateLimit(`register:${identity.clerkUserId}:${ip}`, 30, 60 * 60 * 1000);
      if (!rate.allowed) {
        set.status = 429;
        return { error: 'Too many requests. Try again later.' };
      }

      const rotateWriteToken = body.rotateWriteToken ?? false;
      const writeToken = randomId('wgt');
      const writeTokenHash = await hashToken(writeToken);
      const publicBase = resolvePublicAppUrl(port, request);

      const existing = await convex.query(convexFunctions.getUserByClerkUserId, {
        clerkUserId: identity.clerkUserId
      });
      const publicUserId = existing?.publicUserId ?? randomId('usr');

      const registration = await convex.mutation(convexFunctions.ensureUserForClerk, {
        clerkUserId: identity.clerkUserId,
        email: identity.email,
        publicUserId,
        writeTokenHash,
        rotateWriteToken
      });
      logEvent('info', 'user_registered', {
        publicUserId: registration.publicUserId,
        reusedUser: registration.reused,
        rotatedCredential: registration.rotated
      });

      const agentPrompt = buildAgentPrompt(publicBase, registration.publicUserId, writeToken);
      const oneTimeAgentPrompt = buildOneTimeAgentPrompt(
        publicBase,
        registration.publicUserId,
        writeToken
      );
      const skillDownloadCommand = buildSkillDownloadCommand(publicBase);

      return {
        publicUserId: registration.publicUserId,
        // Only return a usable write token when we actually (re)issued one.
        writeToken: registration.rotated ? writeToken : undefined,
        rotated: registration.rotated,
        slots: widgetSlots,
        sizes: widgetSizes,
        urls: urlsFor(publicBase, registration.publicUserId),
        publicUrl: publicBase,
        agentPrompt: registration.rotated ? agentPrompt : undefined,
        oneTimeAgentPrompt: registration.rotated ? oneTimeAgentPrompt : undefined,
        skillDownloadCommand,
        command: registration.rotated ? agentPrompt : undefined
      };
    },
    {
      body: t.Object({
        rotateWriteToken: t.Optional(t.Boolean())
      })
    }
  )
  .get('/v1/users/:publicUserId', ({ params, request }) => {
    const publicBase = resolvePublicAppUrl(port, request);
    return {
      publicUserId: params.publicUserId,
      slots: widgetSlots,
      sizes: widgetSizes,
      urls: urlsFor(publicBase, params.publicUserId)
    };
  })
  .delete('/v1/users/:publicUserId', async ({ headers, params, set }) => {
    // Deleting an account is destructive and removes the Clerk login too, so it
    // requires a verified Clerk session that owns this account — not a write token.
    const identity = await verifyClerkUser(requestFromHeaders(headers));
    if ('error' in identity) {
      set.status = 401;
      logEvent('warn', 'auth_failed', {
        route: 'delete_user',
        publicUserId: params.publicUserId,
        reason: identity.error
      });
      return { error: 'Sign in required.' };
    }
    const owner = await convex.query(convexFunctions.getUserByClerkUserId, {
      clerkUserId: identity.clerkUserId
    });
    if (!owner || owner.publicUserId !== params.publicUserId) {
      set.status = 403;
      logEvent('warn', 'auth_forbidden', { route: 'delete_user', publicUserId: params.publicUserId });
      return { error: 'Not your account.' };
    }

    const deletion = await convex.mutation(convexFunctions.deleteUserData, {
      publicUserId: params.publicUserId
    });

    // Remove the Clerk user so deleting account data and the login are one action.
    let clerkDeleted = false;
    if (clerkClient) {
      try {
        await clerkClient.users.deleteUser(identity.clerkUserId);
        clerkDeleted = true;
      } catch (err) {
        logError('clerk_user_delete_failed', err, { publicUserId: params.publicUserId });
      }
    }

    logEvent('warn', 'user_data_deleted', {
      publicUserId: params.publicUserId,
      deletedUsers: deletion.deletedUsers,
      deletedWidgets: deletion.deletedWidgets,
      deletedImages: deletion.deletedImages,
      clerkDeleted
    });

    return {
      ok: true,
      publicUserId: params.publicUserId,
      clerkDeleted,
      deletion
    };
  })
  .get('/v1/users/:publicUserId/status', async ({ params }) => {
    const uploads = await convex.query(convexFunctions.getWidgetUploadStatus, {
      publicUserId: params.publicUserId
    });

    return {
      publicUserId: params.publicUserId,
      uploads
    };
  })
  .get('/v1/users/:publicUserId/widgets', async ({ headers, params, set }) => {
    const authorized = await requireRouteWriteToken({ headers, params, set });
    if (!authorized) {
      logEvent('warn', 'auth_failed', { route: 'list_widgets', publicUserId: params.publicUserId });
      return { error: 'Invalid widget write token.' };
    }

    const widgets = await convex.query(convexFunctions.listWidgets, {
      publicUserId: params.publicUserId
    });
    return { publicUserId: params.publicUserId, widgets };
  })
  .post(
    '/v1/users/:publicUserId/widgets',
    async ({ body, headers, params, request, set }) => {
      const authorized = await requireRouteWriteToken({ headers, params, set });
      if (!authorized) {
        logEvent('warn', 'auth_failed', { route: 'create_widget', publicUserId: params.publicUserId });
        return { error: 'Invalid widget write token.' };
      }

      const parsed = parseWidgetId(body.widgetId ?? body.displayName);
      if (!parsed.ok) {
        set.status = 400;
        return { error: parsed.error };
      }

      if (!isWidgetFamily(body.family)) {
        set.status = 400;
        return { error: 'Invalid widget family.' };
      }

      const securityMode = body.securityMode ?? 'encrypted';
      if (!isSecurityMode(securityMode)) {
        set.status = 400;
        return { error: 'Invalid widget security mode.' };
      }

      const generationPreference = body.generationPreference ?? 'template';
      if (!isGenerationPreference(generationPreference)) {
        set.status = 400;
        return { error: 'Invalid widget generation preference.' };
      }

      const ip = headers['x-forwarded-for'] ?? request.headers.get('x-real-ip') ?? 'local';
      const limit = checkRateLimit(
        `${params.publicUserId}:create-widget:${ip}`,
        Math.min(rateLimitPerHour, 12),
        60 * 60 * 1000
      );
      set.headers['x-ratelimit-remaining'] = String(limit.remaining);
      set.headers['x-ratelimit-reset'] = new Date(limit.resetAt).toISOString();
      if (!limit.allowed) {
        set.status = 429;
        logEvent('warn', 'rate_limited', {
          route: 'create_widget',
          publicUserId: params.publicUserId,
          resetAt: new Date(limit.resetAt).toISOString()
        });
        return { error: 'Rate limit exceeded for widget creation.' };
      }

      const activeWidgets = await convex.query(convexFunctions.listWidgets, {
        publicUserId: params.publicUserId
      });
      if (activeWidgets.length >= maxActiveWidgetsPerUser) {
        set.status = 409;
        return {
          error: `Widget limit reached. You can have up to ${maxActiveWidgetsPerUser} active widgets.`
        };
      }

      const result = await convex.mutation(convexFunctions.createWidget, {
        publicUserId: params.publicUserId,
        widgetId: parsed.widgetId,
        displayName: body.displayName.trim(),
        family: body.family,
        securityMode,
        generationPreference
      });
      logEvent('info', 'widget_created', {
        publicUserId: params.publicUserId,
        widgetId: parsed.widgetId,
        family: body.family,
        securityMode,
        generationPreference,
        reusedArchived: result.reusedArchived
      });

      const publicBase = resolvePublicAppUrl(port, request);
      return {
        ...result,
        publicUrl: stableWidgetImageUrl(publicBase, params.publicUserId, parsed.widgetId)
      };
    },
    {
      body: t.Object({
        displayName: t.String({ minLength: 1, maxLength: 80 }),
        widgetId: t.Optional(t.String({ maxLength: 80 })),
        family: t.String(),
        securityMode: t.Optional(t.String()),
        generationPreference: t.Optional(t.String())
      })
    }
  )
  .patch(
    '/v1/users/:publicUserId/widgets/:widgetId',
    async ({ body, headers, params, set }) => {
      const authorized = await requireRouteWriteToken({ headers, params, set });
      if (!authorized) {
        logEvent('warn', 'auth_failed', { route: 'update_widget', publicUserId: params.publicUserId, widgetId: params.widgetId });
        return { error: 'Invalid widget write token.' };
      }

      const parsed = parseWidgetId(params.widgetId);
      if (!parsed.ok || parsed.widgetId !== params.widgetId) {
        set.status = 404;
        return { error: 'Unknown widget ID.' };
      }

      let family: WidgetFamily | undefined;
      if (body.family) {
        if (!isWidgetFamily(body.family)) {
          set.status = 400;
          return { error: 'Invalid widget family.' };
        }
        family = body.family;
      }

      let securityMode: 'encrypted' | 'public-readable' | undefined;
      if (body.securityMode) {
        if (!isSecurityMode(body.securityMode)) {
          set.status = 400;
          return { error: 'Invalid widget security mode.' };
        }
        securityMode = body.securityMode;
      }

      let generationPreference:
        | 'template'
        | 'code-screenshot'
        | 'direct-image'
        | 'hosted-image'
        | undefined;
      if (body.generationPreference) {
        if (!isGenerationPreference(body.generationPreference)) {
          set.status = 400;
          return { error: 'Invalid widget generation preference.' };
        }
        generationPreference = body.generationPreference;
      }

      const update: {
        publicUserId: string;
        widgetId: string;
        displayName?: string;
        family?: WidgetFamily;
        securityMode?: 'encrypted' | 'public-readable';
        generationPreference?: 'template' | 'code-screenshot' | 'direct-image' | 'hosted-image';
      } = {
        publicUserId: params.publicUserId,
        widgetId: params.widgetId
      };

      if (body.displayName) {
        update.displayName = body.displayName.trim();
      }
      if (family) {
        update.family = family;
      }
      if (securityMode) {
        update.securityMode = securityMode;
      }
      if (generationPreference) {
        update.generationPreference = generationPreference;
      }

      const result = await convex.mutation(convexFunctions.updateWidgetSettings, update);
      logEvent('info', 'widget_updated', {
        publicUserId: params.publicUserId,
        widgetId: params.widgetId,
        changedDisplayName: Boolean(update.displayName),
        changedFamily: Boolean(update.family),
        changedSecurityMode: Boolean(update.securityMode),
        changedGenerationPreference: Boolean(update.generationPreference)
      });
      return result;
    },
    {
      body: t.Object({
        displayName: t.Optional(t.String({ minLength: 1, maxLength: 80 })),
        family: t.Optional(t.String()),
        securityMode: t.Optional(t.String()),
        generationPreference: t.Optional(t.String())
      })
    }
  )
  .delete('/v1/users/:publicUserId/widgets/:widgetId', async ({ headers, params, set }) => {
    const authorized = await requireRouteWriteToken({ headers, params, set });
    if (!authorized) {
      logEvent('warn', 'auth_failed', { route: 'delete_widget', publicUserId: params.publicUserId, widgetId: params.widgetId });
      return { error: 'Invalid widget write token.' };
    }

    const parsed = parseWidgetId(params.widgetId);
    if (!parsed.ok || parsed.widgetId !== params.widgetId) {
      set.status = 404;
      return { error: 'Unknown widget ID.' };
    }

    const result = await convex.mutation(convexFunctions.archiveWidget, {
      publicUserId: params.publicUserId,
      widgetId: params.widgetId
    });
    logEvent('info', 'widget_archived', {
      publicUserId: params.publicUserId,
      widgetId: params.widgetId,
      archived: result.archived
    });
    return result;
  })
  .get('/v1/widget-targets/:publicUserId/:widgetId/image', serveWidgetImageV2)
  .head('/v1/widget-targets/:publicUserId/:widgetId/image', serveWidgetImageV2)
  .post(
    '/v1/widget-targets/:publicUserId/:widgetId/image',
    async ({ body, headers, params, request, set }) => {
      const parsed = parseWidgetId(params.widgetId);
      if (!parsed.ok || parsed.widgetId !== params.widgetId) {
        set.status = 404;
        return { error: 'Unknown widget ID.' };
      }

      const writeToken = headers.authorization?.replace(/^Bearer\s+/i, '');
      const authorized = await requireWriteToken(params.publicUserId, writeToken);
      if (!authorized) {
        set.status = 401;
        logEvent('warn', 'auth_failed', { route: 'upload_widget_v2', publicUserId: params.publicUserId, widgetId: params.widgetId });
        return { error: 'Invalid widget write token.' };
      }

      const widget = await convex.query(convexFunctions.getWidgetById, {
        publicUserId: params.publicUserId,
        widgetId: params.widgetId
      });
      if (!widget || widget.archivedAt) {
        set.status = 404;
        return { error: 'Widget not found.' };
      }

      const ip = headers['x-forwarded-for'] ?? request.headers.get('x-real-ip') ?? 'local';
      const limit = checkRateLimit(
        `${params.publicUserId}:${params.widgetId}:${ip}`,
        rateLimitPerHour,
        60 * 60 * 1000
      );

      set.headers['x-ratelimit-remaining'] = String(limit.remaining);
      set.headers['x-ratelimit-reset'] = new Date(limit.resetAt).toISOString();

      if (!limit.allowed) {
        set.status = 429;
        logEvent('warn', 'rate_limited', {
          route: 'upload_widget_v2',
          publicUserId: params.publicUserId,
          widgetId: params.widgetId,
          resetAt: new Date(limit.resetAt).toISOString()
        });
        return { error: 'Rate limit exceeded for this widget.' };
      }

      if (body.image.size > maxUploadBytes) {
        set.status = 413;
        return { error: `Image must be ${maxUploadBytes} bytes or smaller.` };
      }

      const encrypted = headers['x-postcore-encrypted'] === '1';
      const encryptedMetadata = {
        encrypted,
        encryptionScheme: headers['x-postcore-encryption-scheme'],
        keyId: headers['x-postcore-key-id'],
        nonce: headers['x-postcore-nonce'],
        contentSha256: headers['x-postcore-content-sha256']
      };
      const encryptedMetadataResult = validateEncryptedUploadMetadata(encryptedMetadata);
      if (!encryptedMetadataResult.ok) {
        set.status = 400;
        return { error: encryptedMetadataResult.error };
      }

      const rawBytes = Buffer.from(await body.image.arrayBuffer());
      const prepared = encrypted
        ? {
            ok: true as const,
            bytes: rawBytes,
            mimeType: 'application/octet-stream' as const,
            fit: null
          }
        : await preparePublicWidgetUpload({
            bytes: rawBytes,
            mimeType: body.image.type,
            target: widgetSizes[widget.family]
          });
      if (!prepared.ok) {
        set.status = prepared.status;
        return { error: prepared.error };
      }
      const bytes = prepared.bytes;
      const mimeType = prepared.mimeType;

      const uploadUrl = await convex.mutation(convexFunctions.generateUploadUrl, {});
      const uploadResponse = await fetch(uploadUrl, {
        method: 'POST',
        headers: { 'content-type': mimeType },
        body: new Uint8Array(bytes)
      });

      if (!uploadResponse.ok) {
        set.status = 502;
        return { error: `Convex storage upload failed with ${uploadResponse.status}.` };
      }

      const { storageId } = (await uploadResponse.json()) as { storageId: string };

      await convex.mutation(convexFunctions.recordWidgetUploadV2, {
        publicUserId: params.publicUserId,
        widgetId: params.widgetId,
        family: widget.family,
        storageId,
        byteSize: bytes.byteLength,
        mimeType,
        encrypted,
        encryptionScheme: encryptedMetadata.encryptionScheme,
        keyId: encryptedMetadata.keyId,
        nonce: encryptedMetadata.nonce,
        contentSha256: encryptedMetadata.contentSha256
      });

      const publicBase = resolvePublicAppUrl(port, request);
      logEvent('info', 'widget_upload_recorded_v2', {
        publicUserId: params.publicUserId,
        widgetId: params.widgetId,
        family: widget.family,
        encrypted,
        mimeType,
        byteSize: bytes.byteLength
      });

      return {
        ok: true,
        publicUrl: stableWidgetImageUrl(publicBase, params.publicUserId, params.widgetId),
        storageId,
        widgetId: params.widgetId,
        family: widget.family,
        encrypted
      };
    },
    {
      body: t.Object({
        image: t.File()
      })
    }
  )
  .get('/v1/widgets/:publicUserId/:slot/:family/image', serveWidgetImage)
  .head('/v1/widgets/:publicUserId/:slot/:family/image', serveWidgetImage)
  .post(
    '/v1/widgets/:publicUserId/:slot/:family',
    async ({ body, headers, params, request, set }) => {
      if (!isWidgetSlot(params.slot) || !isWidgetFamily(params.family)) {
        set.status = 404;
        return { error: 'Unknown widget slot or family.' };
      }

      const writeToken = headers.authorization?.replace(/^Bearer\s+/i, '');
      const authorized = await requireWriteToken(params.publicUserId, writeToken);
      if (!authorized) {
        set.status = 401;
        logEvent('warn', 'auth_failed', {
          route: 'upload_widget_legacy',
          publicUserId: params.publicUserId,
          slot: params.slot,
          family: params.family
        });
        return { error: 'Invalid widget write token.' };
      }

      const ip = headers['x-forwarded-for'] ?? request.headers.get('x-real-ip') ?? 'local';
      const limit = checkRateLimit(
        `${params.publicUserId}:${params.slot}:${params.family}:${ip}`,
        rateLimitPerHour,
        60 * 60 * 1000
      );

      set.headers['x-ratelimit-remaining'] = String(limit.remaining);
      set.headers['x-ratelimit-reset'] = new Date(limit.resetAt).toISOString();

      if (!limit.allowed) {
        set.status = 429;
        logEvent('warn', 'rate_limited', {
          route: 'upload_widget_legacy',
          publicUserId: params.publicUserId,
          slot: params.slot,
          family: params.family,
          resetAt: new Date(limit.resetAt).toISOString()
        });
        return { error: 'Rate limit exceeded for this widget.' };
      }

      if (body.image.size > maxUploadBytes) {
        set.status = 413;
        return { error: `Image must be ${maxUploadBytes} bytes or smaller.` };
      }

      const rawBytes = Buffer.from(await body.image.arrayBuffer());
      const expected = widgetSizes[params.family];
      const prepared = await preparePublicWidgetUpload({
        bytes: rawBytes,
        mimeType: body.image.type,
        target: expected
      });
      if (!prepared.ok) {
        set.status = prepared.status;
        return { error: prepared.error };
      }
      const bytes = prepared.bytes;
      const mimeType = prepared.mimeType;
      const fitted = prepared.fit;

      if (fitted.fitted) {
        set.headers['x-pulsecore-image-fit'] = fitted.method;
      }

      const uploadUrl = await convex.mutation(convexFunctions.generateUploadUrl, {});
      const uploadResponse = await fetch(uploadUrl, {
        method: 'POST',
        headers: { 'content-type': mimeType },
        body: new Uint8Array(bytes)
      });

      if (!uploadResponse.ok) {
        set.status = 502;
        return { error: `Convex storage upload failed with ${uploadResponse.status}.` };
      }

      const { storageId } = (await uploadResponse.json()) as { storageId: string };

      await convex.mutation(convexFunctions.recordWidgetUpload, {
        publicUserId: params.publicUserId,
        slot: params.slot,
        family: params.family,
        storageId,
        byteSize: bytes.byteLength,
        mimeType
      });

      const publicBase = resolvePublicAppUrl(port, request);
      logEvent('info', 'widget_upload_recorded_legacy', {
        publicUserId: params.publicUserId,
        slot: params.slot,
        family: params.family,
        mimeType,
        byteSize: bytes.byteLength,
        fitted: fitted.fitted ? fitted.method : 'none'
      });

      return {
        ok: true,
        publicUrl: stableImageUrl(publicBase, params.publicUserId, params.slot, params.family),
        storageId,
        slot: params.slot,
        family: params.family,
        ...(fitted.fitted
          ? {
              fitted: true,
              fitMethod: fitted.method,
              received: fitted.received,
              dimensions: expected
            }
          : {})
      };
    },
    {
      body: t.Object({
        image: t.File({ type: 'image' })
      })
    }
  )
  .listen({ port, hostname });

const info = serverInfo(port);
const configuredPublicUrl = Bun.env.PUBLIC_APP_URL?.replace(/\/$/, '');
console.log(`PulseCore server listening on ${hostname}:${port}`);
console.log(`Public URL for agents and devices: ${info.publicUrl}`);
if (configuredPublicUrl) {
  console.log(`PUBLIC_APP_URL override: ${configuredPublicUrl}`);
}
console.log(`Local simulator URL: ${info.urls.localhost}`);
if (info.urls.network.length > 0) {
  console.log(`Network URLs: ${info.urls.network.join(', ')}`);
}
