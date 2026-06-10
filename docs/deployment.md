# Deployment

PulseCore currently deploys as two Railway services from the same repo:

- API service: `bun apps/api/src/index.ts`
- MCP service: `MCP_SERVICE=1 bun apps/mcp/src/index.ts`

Both services use the same `Dockerfile`. The `MCP_SERVICE` environment variable selects the process.

Set service names locally before using the Railway helper scripts:

```sh
export RAILWAY_API_SERVICE=<api-service-name>
export RAILWAY_MCP_SERVICE=<mcp-service-name>
```

## API Service

Required variables:

```sh
CONVEX_URL=https://your-convex-deployment.convex.cloud
PUBLIC_APP_URL=https://your-api.example.com
PULSECORE_RELEASE=<release-or-commit-sha>
DEFAULT_RATE_LIMIT_PER_HOUR=24
MAX_ACTIVE_WIDGETS_PER_USER=12
MAX_WIDGET_IMAGE_BYTES=2097152
```

Health check:

```text
GET /ready
GET /health
```

`/ready` verifies the API process, service identity, and release metadata without touching Convex. `/health` verifies Convex connectivity. Railway should use `/health` as the healthcheck path.

## MCP Service

Required variables:

```sh
MCP_SERVICE=1
CONVEX_URL=https://your-convex-deployment.convex.cloud
PULSECORE_API_URL=https://your-api.example.com
PUBLIC_MCP_URL=https://your-mcp.example.com
PULSECORE_RELEASE=<same-release-or-commit-sha-as-api>
FETCH_MCP_TOKEN=<random secret>
WIDGET_MCP_TOKEN=<random secret>
ENABLE_HOSTED_IMAGE_GENERATION=0
HOSTED_IMAGE_GENERATION_MONTHLY_LIMIT=25
```

Cost and reliability variables:

```sh
REQUEST_TIMEOUT_MS=30000
MAX_FETCH_RESPONSE_CHARS=80000
FETCH_RATE_LIMIT_PER_MINUTE=30
WIDGET_RATE_LIMIT_PER_MINUTE=60
UPLOAD_TICKET_TTL_MS=600000
MAX_WIDGET_IMAGE_BYTES=2097152
```

Health check:

```text
GET /ready
GET /health
```

`/ready` verifies the MCP process, service identity, release metadata, configured API URL, and hosted-generation flag without calling the API. `/health` verifies the API service `/health` endpoint.

## Hosted Image Generation

Keep `ENABLE_HOSTED_IMAGE_GENERATION=0` for public TestFlight unless billing, durable quotas, and abuse monitoring are ready. If you temporarily enable it during beta, keep `HOSTED_IMAGE_GENERATION_MONTHLY_LIMIT` low; the MCP service reserves usage in Convex per public user ID for upload tools and in a shared `preview` bucket for preview-only generation. If `CONVEX_URL` is missing or quota reservation fails, hosted generation refuses to run.

When disabled, MCP generation tools return a coming-soon response and agents should use:

- `render_and_upload_template_widget`
- `upload_widget_image_from_url`
- `create_widget_upload`
- `upload_widget_image`

## Convex

Deploy Convex separately:

```sh
bunx convex deploy
```

The API service must point at the production `CONVEX_URL`.

If the deployment previously stored plaintext widget write tokens, set a random `PULSECORE_MAINTENANCE_TOKEN` in Convex environment variables, deploy Convex, then run:

```sh
PULSECORE_MAINTENANCE_TOKEN=<same-token-set-on-convex> CONVEX_PROD=1 bun run maintenance:clear-plaintext-tokens
```

Use `CONVEX_DRY_RUN=1` to print the command shape without running it.

## Railway Deploy

From the repo root, set production values in your shell or `.env.local`:

```sh
CONVEX_URL=https://your-convex-deployment.convex.cloud
PUBLIC_APP_URL=https://your-api.example.com
PUBLIC_MCP_URL=https://your-mcp.example.com
PULSECORE_RELEASE=<release-or-commit-sha>
FETCH_MCP_TOKEN=<random secret>
WIDGET_MCP_TOKEN=<random secret>
RAILWAY_API_SERVICE=<api-service-name>
RAILWAY_MCP_SERVICE=<mcp-service-name>
```

Then run:

```sh
bun run deploy:railway:vars
bun run deploy:railway
```

`deploy:railway:vars` uses `bunx railway variable set ... --skip-deploys` so API and MCP variables are updated before either service restarts. `deploy:railway` runs `bunx railway up --service <name>` for the API service first and MCP service second.

To verify command shape without touching Railway:

```sh
RAILWAY_DRY_RUN=1 bun run deploy:railway:vars
RAILWAY_DRY_RUN=1 bun run deploy:railway
bun run deploy:check
```

`deploy:check` uses placeholder values, runs both Railway helper scripts in dry-run mode, verifies API/MCP service targeting, checks that API deploys before MCP, and confirms secret values are redacted in dry-run output.

## TestFlight Builds

The Expo app has EAS profiles in `apps/mobile/eas.json`:

- `development`: internal dev-client build for a physical iPhone
- `testflight`: App Store distribution build for beta testing
- `production`: App Store distribution build for release

Run from the mobile app directory:

```sh
cd apps/mobile
bun run build:testflight
bun run submit:testflight
```

Keep App Store Connect credentials in EAS or your local keychain. Do not commit `credentials.json`, API keys, provisioning profiles, or certificates.

## Preflight

Before inviting TestFlight users:

```sh
bun install
bun run testflight:check
bun run preflight
bun run docker:context:check
bun run smoke:local
bun run verify
bun run release:ready:external
bun run release:status
```

Then verify:

- `bun run preflight` passes with production-safe app config, Bun-only lockfiles, expected widget IDs, and cost controls.
- `bun run testflight:check` passes with the expected EAS profiles, iOS bundle IDs, widget extension ID, App Group, native iOS entitlements/project files, runtime version policy, and privacy docs.
- `bun run docker:context:check` passes, proving local env files, native build trees, signing artifacts, and internal docs are excluded from the hosted Docker context.
- `bun run verify` includes Convex function typechecking before deployment.
- `bun run smoke:local` starts the renamed API and MCP services locally, checks readiness metadata, verifies public static contracts, and confirms oversized API bodies are rejected before route handling without requiring Convex.
- API `/ready` returns `ok: true`, `service: "api"`, and the expected release.
- MCP `/ready` returns `ok: true`, `service: "mcp"`, the expected release, `hostedImageGenerationEnabled: false`, and the configured API URL.
- API `/health` returns `ok: true` and `dependencies.convex: true`.
- MCP `/health` returns `ok: true` and `dependencies.api: true`.
- Hosted image generation is disabled unless intentionally enabled.
- Dynamic widget storage keeps only the latest image blob per widget target.
- Railway services have separate public URLs.
- MCP tokens are random and not reused across environments.
- `bun run release:ready:external` reports the local Railway/EAS/bunx CLI availability and required hosted deploy, hosted smoke, Convex, cleanup, and TestFlight inputs without printing secret values.
- `bun run release:status` reports missing external proof markers. Use `RELEASE_STATUS_STRICT=1 bun run release:status` before declaring the build production/TestFlight ready.

Automated smoke check:

```sh
PUBLIC_APP_URL=https://your-api.example.com \
PUBLIC_MCP_URL=https://your-mcp.example.com \
EXPECTED_PULSECORE_RELEASE=<release-or-commit-sha> \
bun run smoke:deploy
```

This checks API/MCP readiness, API health, widget sizes, MCP health, MCP-to-API wiring, exact release metadata, and that hosted image generation is disabled. `EXPECTED_PULSECORE_RELEASE` is required, and both API and MCP must report that exact release from `/ready` and `/health`.
