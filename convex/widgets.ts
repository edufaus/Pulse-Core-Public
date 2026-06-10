import { mutation, query } from './_generated/server';
import { v } from 'convex/values';

export const getUserByEmail = query({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    return ctx.db
      .query('widgetUsers')
      .withIndex('by_email', (q) => q.eq('email', args.email))
      .first();
  }
});

export const getUserByPublicUserId = query({
  args: { publicUserId: v.string() },
  handler: async (ctx, args) => {
    return ctx.db
      .query('widgetUsers')
      .withIndex('by_public_user_id', (q) => q.eq('publicUserId', args.publicUserId))
      .first();
  }
});

export const getUserByClerkUserId = query({
  args: { clerkUserId: v.string() },
  handler: async (ctx, args) => {
    return ctx.db
      .query('widgetUsers')
      .withIndex('by_clerk_user_id', (q) => q.eq('clerkUserId', args.clerkUserId))
      .first();
  }
});

// Identity is the verified Clerk user id only. The publicUserId is server-minted
// and owned by that Clerk user; the client never supplies identity.
export const ensureUserForClerk = mutation({
  args: {
    clerkUserId: v.string(),
    email: v.optional(v.string()),
    publicUserId: v.string(),
    writeTokenHash: v.string(),
    rotateWriteToken: v.optional(v.boolean())
  },
  handler: async (ctx, args) => {
    const now = Date.now();

    const existing = await ctx.db
      .query('widgetUsers')
      .withIndex('by_clerk_user_id', (q) => q.eq('clerkUserId', args.clerkUserId))
      .first();

    if (existing) {
      // Only rotate the write token when explicitly requested or when the user
      // has none yet; never on every login.
      const patch: Record<string, unknown> = { updatedAt: now, email: args.email };
      if (args.rotateWriteToken || !existing.writeTokenHash) {
        patch.writeTokenHash = args.writeTokenHash;
      }
      await ctx.db.patch(existing._id, patch);
      return {
        publicUserId: existing.publicUserId,
        reused: true,
        rotated: Boolean(args.rotateWriteToken || !existing.writeTokenHash)
      };
    }

    await ctx.db.insert('widgetUsers', {
      clerkUserId: args.clerkUserId,
      email: args.email,
      publicUserId: args.publicUserId,
      writeTokenHash: args.writeTokenHash,
      createdAt: now,
      updatedAt: now
    });

    return { publicUserId: args.publicUserId, reused: false, rotated: true };
  }
});

export const clearLegacyPlaintextWriteTokens = mutation({
  args: { maintenanceToken: v.string() },
  handler: async (ctx, args) => {
    const expected = (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } })
      .process?.env?.PULSECORE_MAINTENANCE_TOKEN;
    if (!expected || args.maintenanceToken !== expected) {
      throw new Error('Invalid maintenance token.');
    }

    const users = await ctx.db.query('widgetUsers').collect();
    let cleared = 0;

    for (const user of users) {
      if ('writeToken' in user) {
        await ctx.db.patch(user._id, { writeToken: undefined } as Partial<typeof user>);
        cleared += 1;
      }
    }

    return { scannedUsers: users.length, clearedPlaintextWriteTokens: cleared };
  }
});

export const getWidgetUploadStatus = query({
  args: { publicUserId: v.string() },
  handler: async (ctx, args) => {
    const images = await ctx.db
      .query('widgetImages')
      .withIndex('by_widget', (q) => q.eq('publicUserId', args.publicUserId))
      .collect();

    const has = (slot: 'greeting' | 'for-you', family: 'small' | 'medium' | 'large') =>
      images.some((image) => !image.widgetId && image.slot === slot && image.family === family);

    return {
      glance: has('greeting', 'medium'),
      briefing: has('for-you', 'large')
    };
  }
});

const widgetFamilyValidator = v.union(v.literal('small'), v.literal('medium'), v.literal('large'));
const securityModeValidator = v.union(v.literal('encrypted'), v.literal('public-readable'));
const generationPreferenceValidator = v.union(
  v.literal('template'),
  v.literal('code-screenshot'),
  v.literal('direct-image'),
  v.literal('hosted-image')
);
const retainedWidgetImageVersions = 1;

function billingPeriodFor(timestamp: number) {
  return new Date(timestamp).toISOString().slice(0, 7);
}

export const reserveHostedGenerationQuota = mutation({
  args: {
    quotaKey: v.string(),
    requested: v.number(),
    limit: v.number(),
    timestamp: v.optional(v.number())
  },
  handler: async (ctx, args) => {
    const now = args.timestamp ?? Date.now();
    const billingPeriod = billingPeriodFor(now);
    const requested = Math.max(1, Math.floor(args.requested));
    const limit = Math.max(0, Math.floor(args.limit));
    const existing = await ctx.db
      .query('hostedGenerationUsage')
      .withIndex('by_quota_key_period', (q) =>
        q.eq('quotaKey', args.quotaKey).eq('billingPeriod', billingPeriod)
      )
      .first();
    const used = existing?.used ?? 0;

    if (used + requested > limit) {
      return {
        ok: false,
        quotaKey: args.quotaKey,
        billingPeriod,
        limit,
        used,
        requested,
        remaining: Math.max(0, limit - used)
      };
    }

    const nextUsed = used + requested;
    if (existing) {
      await ctx.db.patch(existing._id, {
        used: nextUsed,
        limit,
        updatedAt: now
      });
    } else {
      await ctx.db.insert('hostedGenerationUsage', {
        quotaKey: args.quotaKey,
        billingPeriod,
        used: nextUsed,
        limit,
        createdAt: now,
        updatedAt: now
      });
    }

    return {
      ok: true,
      quotaKey: args.quotaKey,
      billingPeriod,
      limit,
      used: nextUsed,
      requested,
      remaining: Math.max(0, limit - nextUsed)
    };
  }
});

export const listWidgets = query({
  args: { publicUserId: v.string(), includeArchived: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const widgets = await ctx.db
      .query('widgets')
      .withIndex('by_user', (q) => q.eq('publicUserId', args.publicUserId))
      .collect();

    return widgets
      .filter((widget) => args.includeArchived || !widget.archivedAt)
      .sort((a, b) => a.createdAt - b.createdAt);
  }
});

export const getWidgetById = query({
  args: { publicUserId: v.string(), widgetId: v.string() },
  handler: async (ctx, args) => {
    return ctx.db
      .query('widgets')
      .withIndex('by_user_widget', (q) =>
        q.eq('publicUserId', args.publicUserId).eq('widgetId', args.widgetId)
      )
      .first();
  }
});

export const createWidget = mutation({
  args: {
    publicUserId: v.string(),
    widgetId: v.string(),
    displayName: v.string(),
    family: widgetFamilyValidator,
    securityMode: securityModeValidator,
    generationPreference: generationPreferenceValidator
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query('widgets')
      .withIndex('by_user_widget', (q) =>
        q.eq('publicUserId', args.publicUserId).eq('widgetId', args.widgetId)
      )
      .first();

    if (existing && !existing.archivedAt) {
      throw new Error(`Widget ID already exists: ${args.widgetId}`);
    }

    const now = Date.now();

    if (existing?.archivedAt) {
      await ctx.db.patch(existing._id, {
        displayName: args.displayName,
        family: args.family,
        securityMode: args.securityMode,
        generationPreference: args.generationPreference,
        archivedAt: undefined,
        updatedAt: now
      });
      return { widgetId: args.widgetId, reusedArchived: true };
    }

    await ctx.db.insert('widgets', {
      publicUserId: args.publicUserId,
      widgetId: args.widgetId,
      displayName: args.displayName,
      family: args.family,
      securityMode: args.securityMode,
      generationPreference: args.generationPreference,
      createdAt: now,
      updatedAt: now
    });

    return { widgetId: args.widgetId, reusedArchived: false };
  }
});

export const updateWidgetSettings = mutation({
  args: {
    publicUserId: v.string(),
    widgetId: v.string(),
    displayName: v.optional(v.string()),
    family: v.optional(widgetFamilyValidator),
    securityMode: v.optional(securityModeValidator),
    generationPreference: v.optional(generationPreferenceValidator)
  },
  handler: async (ctx, args) => {
    const widget = await ctx.db
      .query('widgets')
      .withIndex('by_user_widget', (q) =>
        q.eq('publicUserId', args.publicUserId).eq('widgetId', args.widgetId)
      )
      .first();

    if (!widget || widget.archivedAt) {
      throw new Error(`Widget not found: ${args.widgetId}`);
    }

    await ctx.db.patch(widget._id, {
      ...(args.displayName ? { displayName: args.displayName } : {}),
      ...(args.family ? { family: args.family } : {}),
      ...(args.securityMode ? { securityMode: args.securityMode } : {}),
      ...(args.generationPreference ? { generationPreference: args.generationPreference } : {}),
      updatedAt: Date.now()
    });

    return { widgetId: args.widgetId };
  }
});

export const archiveWidget = mutation({
  args: { publicUserId: v.string(), widgetId: v.string() },
  handler: async (ctx, args) => {
    const widget = await ctx.db
      .query('widgets')
      .withIndex('by_user_widget', (q) =>
        q.eq('publicUserId', args.publicUserId).eq('widgetId', args.widgetId)
      )
      .first();

    if (!widget || widget.archivedAt) {
      return { widgetId: args.widgetId, archived: false };
    }

    await ctx.db.patch(widget._id, {
      archivedAt: Date.now(),
      updatedAt: Date.now()
    });

    return { widgetId: args.widgetId, archived: true };
  }
});

export const deleteUserData = mutation({
  args: { publicUserId: v.string() },
  handler: async (ctx, args) => {
    const users = await ctx.db
      .query('widgetUsers')
      .withIndex('by_public_user_id', (q) => q.eq('publicUserId', args.publicUserId))
      .collect();
    const widgets = await ctx.db
      .query('widgets')
      .withIndex('by_user', (q) => q.eq('publicUserId', args.publicUserId))
      .collect();
    const images = await ctx.db
      .query('widgetImages')
      .withIndex('by_widget', (q) => q.eq('publicUserId', args.publicUserId))
      .collect();

    for (const image of images) {
      await ctx.storage.delete(image.storageId);
      await ctx.db.delete(image._id);
    }

    for (const widget of widgets) {
      await ctx.db.delete(widget._id);
    }

    for (const user of users) {
      await ctx.db.delete(user._id);
    }

    return {
      deletedUsers: users.length,
      deletedWidgets: widgets.length,
      deletedImages: images.length
    };
  }
});

export const copyWidgetImages = mutation({
  args: {
    fromPublicUserId: v.string(),
    toPublicUserId: v.string()
  },
  handler: async (ctx, args) => {
    const sourceImages = await ctx.db
      .query('widgetImages')
      .withIndex('by_widget', (q) => q.eq('publicUserId', args.fromPublicUserId))
      .collect();

    let copied = 0;

    for (const source of sourceImages) {
      const existingTarget = await ctx.db
        .query('widgetImages')
        .withIndex('by_widget', (q) =>
          q
            .eq('publicUserId', args.toPublicUserId)
            .eq('slot', source.slot)
            .eq('family', source.family)
        )
        .first();

      if (existingTarget) {
        await ctx.db.delete(existingTarget._id);
      }

      await ctx.db.insert('widgetImages', {
        publicUserId: args.toPublicUserId,
        slot: source.slot,
        family: source.family,
        storageId: source.storageId,
        byteSize: source.byteSize,
        mimeType: source.mimeType,
        createdAt: Date.now()
      });
      copied += 1;
    }

    return { copied };
  }
});

export const verifyWriteToken = query({
  args: {
    publicUserId: v.string(),
    writeTokenHash: v.string()
  },
  handler: async (ctx, args) => {
    const user = await ctx.db
      .query('widgetUsers')
      .withIndex('by_public_user_id', (q) => q.eq('publicUserId', args.publicUserId))
      .first();

    return user?.writeTokenHash === args.writeTokenHash;
  }
});

export const generateUploadUrl = mutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => ctx.storage.generateUploadUrl()
});

export const recordWidgetUpload = mutation({
  args: {
    publicUserId: v.string(),
    slot: v.union(v.literal('greeting'), v.literal('for-you')),
    family: v.union(v.literal('small'), v.literal('medium'), v.literal('large')),
    storageId: v.id('_storage'),
    byteSize: v.number(),
    mimeType: v.string()
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query('widgetImages')
      .withIndex('by_widget', (q) =>
        q.eq('publicUserId', args.publicUserId).eq('slot', args.slot).eq('family', args.family)
      )
      .first();

    if (existing) {
      await ctx.storage.delete(existing.storageId);
      await ctx.db.delete(existing._id);
    }

    await ctx.db.insert('widgetImages', {
      publicUserId: args.publicUserId,
      slot: args.slot,
      family: args.family,
      storageId: args.storageId,
      byteSize: args.byteSize,
      mimeType: args.mimeType,
      createdAt: Date.now()
    });
  }
});

export const recordWidgetUploadV2 = mutation({
  args: {
    publicUserId: v.string(),
    widgetId: v.string(),
    family: widgetFamilyValidator,
    storageId: v.id('_storage'),
    byteSize: v.number(),
    mimeType: v.string(),
    encrypted: v.boolean(),
    encryptionScheme: v.optional(v.string()),
    keyId: v.optional(v.string()),
    nonce: v.optional(v.string()),
    contentSha256: v.optional(v.string())
  },
  handler: async (ctx, args) => {
    const widget = await ctx.db
      .query('widgets')
      .withIndex('by_user_widget', (q) =>
        q.eq('publicUserId', args.publicUserId).eq('widgetId', args.widgetId)
      )
      .first();

    if (!widget || widget.archivedAt) {
      throw new Error(`Widget not found: ${args.widgetId}`);
    }

    const existingImages = await ctx.db
      .query('widgetImages')
      .withIndex('by_user_widget_id', (q) =>
        q.eq('publicUserId', args.publicUserId).eq('widgetId', args.widgetId)
      )
      .collect();
    const latestVersion = existingImages.reduce((max, image) => Math.max(max, image.version ?? 0), 0);

    const imagesToDelete = existingImages
      .sort((a, b) => (b.version ?? 0) - (a.version ?? 0))
      .slice(retainedWidgetImageVersions - 1);

    for (const image of imagesToDelete) {
      await ctx.storage.delete(image.storageId);
      await ctx.db.delete(image._id);
    }

    await ctx.db.insert('widgetImages', {
      publicUserId: args.publicUserId,
      slot: args.widgetId === 'briefing' ? 'for-you' : 'greeting',
      family: args.family,
      widgetId: args.widgetId,
      version: latestVersion + 1,
      encrypted: args.encrypted,
      encryptionScheme: args.encryptionScheme,
      keyId: args.keyId,
      nonce: args.nonce,
      contentSha256: args.contentSha256,
      storageId: args.storageId,
      byteSize: args.byteSize,
      mimeType: args.mimeType,
      createdAt: Date.now()
    });
  }
});

export const getWidgetImageUrl = query({
  args: {
    publicUserId: v.string(),
    slot: v.union(v.literal('greeting'), v.literal('for-you')),
    family: v.union(v.literal('small'), v.literal('medium'), v.literal('large'))
  },
  handler: async (ctx, args) => {
    const images = await ctx.db
      .query('widgetImages')
      .withIndex('by_widget', (q) =>
        q.eq('publicUserId', args.publicUserId).eq('slot', args.slot).eq('family', args.family)
      )
      .collect();
    const image = images.find((candidate) => !candidate.widgetId);

    if (!image) {
      return null;
    }

    return ctx.storage.getUrl(image.storageId);
  }
});

export const getWidgetImageUrlV2 = query({
  args: {
    publicUserId: v.string(),
    widgetId: v.string()
  },
  handler: async (ctx, args) => {
    const image = await ctx.db
      .query('widgetImages')
      .withIndex('by_user_widget_id', (q) =>
        q.eq('publicUserId', args.publicUserId).eq('widgetId', args.widgetId)
      )
      .first();

    if (!image) {
      return null;
    }

    const imageUrl = await ctx.storage.getUrl(image.storageId);

    return {
      imageUrl,
      family: image.family,
      encrypted: image.encrypted ?? false,
      encryptionScheme: image.encryptionScheme,
      keyId: image.keyId,
      nonce: image.nonce,
      contentSha256: image.contentSha256,
      byteSize: image.byteSize,
      mimeType: image.mimeType,
      version: image.version ?? 1,
      createdAt: image.createdAt
    };
  }
});
