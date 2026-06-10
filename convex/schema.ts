import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';

export default defineSchema({
  widgetUsers: defineTable({
    // Identity is the Clerk user id. Email is display-only metadata and must
    // never be used to look up or authorize a user.
    clerkUserId: v.optional(v.string()),
    email: v.optional(v.string()),
    publicUserId: v.string(),
    writeTokenHash: v.string(),
    createdAt: v.number(),
    updatedAt: v.number()
  })
    .index('by_public_user_id', ['publicUserId'])
    .index('by_clerk_user_id', ['clerkUserId'])
    .index('by_email', ['email']),

  widgets: defineTable({
    publicUserId: v.string(),
    widgetId: v.string(),
    displayName: v.string(),
    family: v.union(v.literal('small'), v.literal('medium'), v.literal('large')),
    securityMode: v.union(v.literal('encrypted'), v.literal('public-readable')),
    generationPreference: v.union(
      v.literal('template'),
      v.literal('code-screenshot'),
      v.literal('direct-image'),
      v.literal('hosted-image')
    ),
    createdAt: v.number(),
    updatedAt: v.number(),
    archivedAt: v.optional(v.number())
  })
    .index('by_user', ['publicUserId'])
    .index('by_user_widget', ['publicUserId', 'widgetId']),

  widgetImages: defineTable({
    publicUserId: v.string(),
    slot: v.union(v.literal('greeting'), v.literal('for-you')),
    family: v.union(v.literal('small'), v.literal('medium'), v.literal('large')),
    widgetId: v.optional(v.string()),
    version: v.optional(v.number()),
    encrypted: v.optional(v.boolean()),
    encryptionScheme: v.optional(v.string()),
    keyId: v.optional(v.string()),
    nonce: v.optional(v.string()),
    contentSha256: v.optional(v.string()),
    storageId: v.id('_storage'),
    byteSize: v.number(),
    mimeType: v.string(),
    createdAt: v.number()
  })
    .index('by_widget', ['publicUserId', 'slot', 'family'])
    .index('by_user_widget_id', ['publicUserId', 'widgetId']),

  hostedGenerationUsage: defineTable({
    quotaKey: v.string(),
    billingPeriod: v.string(),
    used: v.number(),
    limit: v.number(),
    createdAt: v.number(),
    updatedAt: v.number()
  }).index('by_quota_key_period', ['quotaKey', 'billingPeriod'])
});
