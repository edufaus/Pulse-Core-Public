# PulseCore

PulseCore is a Bun-only monorepo for authenticated, agent-written iPhone widgets.

- `apps/mobile`: Expo SDK 56 app and iOS widget extension.
- `apps/api`: Elysia API for Clerk-authenticated users and Convex-backed widget storage.
- `apps/mcp`: hosted MCP service for agent fetch, render, upload, and verification workflows.
- `convex`: schema and functions for users, widgets, images, token checks, and quotas.
- `packages/contracts`: shared widget IDs, sizes, security modes, and upload metadata.
- `packages/agent-skill`: markdown skill and prompt helpers for agents.

## Live API

The production API is deployed on Railway:

```text
https://pulsecore-server-production.up.railway.app
```

Health checks:

```sh
curl https://pulsecore-server-production.up.railway.app/ready
curl https://pulsecore-server-production.up.railway.app/health
```

The API requires Clerk authentication for user-owned app routes. Agent upload routes use owner-issued widget write tokens.

## Local Setup

Use Bun only:

```sh
bun install
```

Run the mobile app:

```sh
bun run dev:mobile
```

`dev:mobile` runs a native iOS build with `expo run:ios`; Expo Go is not enough because PulseCore uses iPhone widgets.

Run local API and MCP services:

```sh
bun run dev:all
```

For local server testing, paste your local or tunnel URL into the app under connection settings. The app uses the hosted Railway API by default.

## Verification

Run the full local gate before shipping code:

```sh
bun run verify
```

`verify` runs secret scanning, deploy helper checks, Docker context checks, TestFlight config checks, preflight, workspace typechecking, Convex typechecking, and the focused test suite.

Useful focused commands:

```sh
bun run smoke:local
bun run check
bun run test
bun run preflight
bun run release:status
```

For mobile widget behavior, static checks and unit tests are not enough. Validate on a physical iPhone or TestFlight build before treating widget behavior as shipped.

## Deployment

Deploy Convex separately:

```sh
bunx convex deploy
```

Deploy the linked Railway API service:

```sh
railway up --service pulsecore-server
```

Required API variables include:

```text
CLERK_SECRET_KEY
CONVEX_URL
PUBLIC_APP_URL
PULSECORE_RELEASE
DEFAULT_RATE_LIMIT_PER_HOUR
MAX_ACTIVE_WIDGETS_PER_USER
MAX_WIDGET_IMAGE_BYTES
```

This repo also includes helper scripts for a two-service API/MCP Railway deployment:

```sh
bun run deploy:railway:vars
bun run deploy:railway
```

See `docs/deployment.md` for the full Railway, Convex, MCP, and TestFlight deployment flow.

## Security And Privacy

- Clerk session identity is the source of truth for app users.
- Client-supplied email is display metadata only, never authorization.
- Widget write tokens are hashed server-side and used only for agent upload access.
- Fast mode stores server-readable widget images.
- Encrypted mode stores ciphertext and decrypts on device before widget rendering.
- Hosted AI image generation is disabled by default for cost control.

Docs:

- `SECURITY.md`
- `docs/security.md`
- `docs/privacy-policy.md`
- `docs/app-store-privacy-labels.md`
- `docs/testflight-checklist.md`

Do not commit `.env.local`, production secrets, MCP tokens, widget write tokens, App Store credentials, signing files, provisioning profiles, or generated native build artifacts.

## MCP

The MCP service is optional for local app/API work. When deployed, it exposes:

- `/fetch/mcp`
- `/widget/mcp`

Both endpoints require `Authorization: Bearer <token>`.

Agents should prefer cheap and reliable widget paths:

1. `render_and_upload_template_widget`
2. `upload_widget_image_from_url_v2`
3. `create_widget_upload_v2`
4. `upload_widget_image_v2`

Hosted image generation should stay disabled unless billing, quota, and abuse controls are intentionally enabled.
