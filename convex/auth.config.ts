// Convex injects `process.env` at runtime; declare it for local typechecking
// since the Convex tsconfig intentionally omits Node globals.
declare const process: { env: Record<string, string | undefined> };

// Convex trusts Clerk-issued JWTs. Set CLERK_JWT_ISSUER_DOMAIN in the Convex
// deployment env (Convex dashboard → Settings → Environment Variables) to your
// Clerk "Frontend API URL", e.g. https://verb-noun-00.clerk.accounts.dev (dev)
// or https://clerk.your-domain.com (prod). The applicationID must match the
// Clerk JWT template named "convex".
export default {
  providers: [
    {
      domain: process.env.CLERK_JWT_ISSUER_DOMAIN,
      applicationID: 'convex'
    }
  ]
};
